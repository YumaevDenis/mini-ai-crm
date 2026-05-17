import json
import os
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from anthropic import Anthropic
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

import models
import schemas
from database import engine, get_db


load_dotenv()


def ensure_contact_status_column() -> None:
    inspector = inspect(engine)

    if "contacts" not in inspector.get_table_names():
        return

    column_names = {column["name"] for column in inspector.get_columns("contacts")}

    if "status" in column_names:
        return

    with engine.begin() as connection:
        connection.execute(
            text("ALTER TABLE contacts ADD COLUMN status VARCHAR(50) NOT NULL DEFAULT 'Lead'")
        )


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    models.Base.metadata.create_all(bind=engine)
    ensure_contact_status_column()
    yield


app = FastAPI(title="Mini AI CRM", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

anthropic_api_key = os.getenv("ANTHROPIC_API_KEY")

if not anthropic_api_key:
    raise RuntimeError("ANTHROPIC_API_KEY is not set")

anthropic_client = Anthropic(api_key=anthropic_api_key)


def get_contact_or_404(contact_id: int, db: Session) -> models.Contact:
    contact = db.query(models.Contact).filter(models.Contact.id == contact_id).first()

    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    return contact


def extract_text_from_anthropic_response(message) -> str:
    return "\n".join(
        block.text for block in message.content if getattr(block, "type", None) == "text"
    ).strip()


@app.post("/contacts", response_model=schemas.ContactResponse)
def create_contact(
    contact: schemas.ContactCreate,
    db: Session = Depends(get_db),
):
    db_contact = models.Contact(**contact.model_dump())

    db.add(db_contact)
    db.commit()
    db.refresh(db_contact)

    return db_contact


@app.get("/contacts", response_model=list[schemas.ContactResponse])
def get_contacts(db: Session = Depends(get_db)):
    return db.query(models.Contact).order_by(models.Contact.created_at.desc()).all()


@app.get("/contacts/{contact_id}", response_model=schemas.ContactResponse)
def get_contact(
    contact_id: int,
    db: Session = Depends(get_db),
):
    return get_contact_or_404(contact_id, db)


@app.delete("/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_contact(
    contact_id: int,
    db: Session = Depends(get_db),
):
    contact = get_contact_or_404(contact_id, db)

    db.delete(contact)
    db.commit()

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post(
    "/contacts/{contact_id}/interactions",
    response_model=schemas.InteractionResponse,
)
def create_interaction(
    contact_id: int,
    interaction: schemas.InteractionCreate,
    db: Session = Depends(get_db),
):
    get_contact_or_404(contact_id, db)

    db_interaction = models.Interaction(
        contact_id=contact_id,
        note=interaction.note,
    )

    db.add(db_interaction)
    db.commit()
    db.refresh(db_interaction)

    return db_interaction


@app.get(
    "/contacts/{contact_id}/summary",
    response_model=schemas.ContactSummaryResponse,
)
def summarize_contact(
    contact_id: int,
    db: Session = Depends(get_db),
):
    contact = get_contact_or_404(contact_id, db)

    interactions = (
        db.query(models.Interaction)
        .filter(models.Interaction.contact_id == contact_id)
        .order_by(models.Interaction.created_at.asc())
        .all()
    )

    interaction_history = "\n".join(
        f"- {interaction.created_at.isoformat()}: {interaction.note}"
        for interaction in interactions
    )

    if not interaction_history:
        interaction_history = "No interactions yet."

    prompt = f"""
You are an AI sales assistant helping summarize CRM contact history.

Contact:
- Name: {contact.name}
- Company: {contact.company or "Unknown"}
- Email: {contact.email or "Unknown"}
- Phone: {contact.phone or "Unknown"}

Full interaction history:
{interaction_history}

Return only valid JSON with these exact keys:
{{
  "summary": "A concise summary of the relationship and important context.",
  "suggested_next_action": "One practical next step for the salesperson."
}}
"""

    message = anthropic_client.messages.create(
        model="claude-3-5-sonnet-latest",
        max_tokens=500,
        messages=[{"role": "user", "content": prompt}],
    )

    ai_text = extract_text_from_anthropic_response(message)

    try:
        ai_payload = json.loads(ai_text)
        summary = str(ai_payload.get("summary", "")).strip()
        suggested_next_action = str(ai_payload.get("suggested_next_action", "")).strip()
    except json.JSONDecodeError:
        summary = ai_text
        suggested_next_action = ""

    return schemas.ContactSummaryResponse(
        contact_id=contact.id,
        summary=summary,
        suggested_next_action=suggested_next_action,
    )
