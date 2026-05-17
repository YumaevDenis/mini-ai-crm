from datetime import datetime

from pydantic import BaseModel, EmailStr


class ContactCreate(BaseModel):
    name: str
    company: str | None = None
    email: EmailStr | None = None
    phone: str | None = None
    status: str = "Lead"


class ContactResponse(BaseModel):
    id: int
    name: str
    company: str | None
    email: EmailStr | None
    phone: str | None
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class InteractionCreate(BaseModel):
    note: str


class InteractionResponse(BaseModel):
    id: int
    contact_id: int
    note: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ContactSummaryResponse(BaseModel):
    contact_id: int
    summary: str
    suggested_next_action: str
