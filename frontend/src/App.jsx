import { useEffect, useMemo, useState } from "react";

const API_BASE_URL = "http://127.0.0.1:8000";
const STATUS_OPTIONS = ["Lead", "Prospect", "Customer", "Inactive"];

const initialForm = {
  name: "",
  company: "",
  email: "",
  status: "Lead",
};

async function parseApiError(response, fallbackMessage) {
  try {
    const payload = await response.json();

    if (typeof payload.detail === "string") {
      return payload.detail;
    }

    if (Array.isArray(payload.detail)) {
      return payload.detail.map((item) => item.msg).join(", ");
    }
  } catch {
    // Ignore JSON parsing errors and use the provided fallback.
  }

  return fallbackMessage;
}

function App() {
  const [contacts, setContacts] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingIds, setDeletingIds] = useState(new Set());
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadContacts() {
      setIsLoading(true);
      setError("");

      try {
        const response = await fetch(`${API_BASE_URL}/contacts`);

        if (!response.ok) {
          throw new Error(
            await parseApiError(response, "Could not load contacts."),
          );
        }

        const data = await response.json();
        setContacts(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setIsLoading(false);
      }
    }

    loadContacts();
  }, []);

  const filteredContacts = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    if (!normalizedSearch) {
      return contacts;
    }

    return contacts.filter((contact) =>
      contact.name.toLowerCase().includes(normalizedSearch),
    );
  }, [contacts, searchTerm]);

  function updateFormField(event) {
    const { name, value } = event.target;
    setForm((currentForm) => ({ ...currentForm, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const payload = {
      name: form.name.trim(),
      company: form.company.trim() || null,
      email: form.email.trim() || null,
      status: form.status,
    };

    if (!payload.name) {
      setError("Name is required.");
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch(`${API_BASE_URL}/contacts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(await parseApiError(response, "Could not add contact."));
      }

      const createdContact = await response.json();
      setContacts((currentContacts) => [createdContact, ...currentContacts]);
      setForm(initialForm);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete(contactId) {
    setError("");
    setDeletingIds((currentIds) => new Set(currentIds).add(contactId));

    try {
      const response = await fetch(`${API_BASE_URL}/contacts/${contactId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error(
          await parseApiError(response, "Could not delete contact."),
        );
      }

      setContacts((currentContacts) =>
        currentContacts.filter((contact) => contact.id !== contactId),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingIds((currentIds) => {
        const nextIds = new Set(currentIds);
        nextIds.delete(contactId);
        return nextIds;
      });
    }
  }

  return (
    <main className="app-shell">
      <section className="hero">
        <div>
          <p className="eyebrow">Mini AI CRM</p>
          <h1>Contacts</h1>
          <p className="hero-copy">
            Track leads and customers from your FastAPI backend.
          </p>
        </div>
        <div className="stat-card">
          <span className="stat-value">{contacts.length}</span>
          <span className="stat-label">total contacts</span>
        </div>
      </section>

      <section className="panel form-panel" aria-labelledby="add-contact-title">
        <div>
          <h2 id="add-contact-title">Add contact</h2>
          <p>Create a new CRM contact record.</p>
        </div>

        <form className="contact-form" onSubmit={handleSubmit}>
          <label>
            Name
            <input
              name="name"
              value={form.name}
              onChange={updateFormField}
              placeholder="Jane Doe"
              required
            />
          </label>

          <label>
            Company
            <input
              name="company"
              value={form.company}
              onChange={updateFormField}
              placeholder="Acme Inc."
            />
          </label>

          <label>
            Email
            <input
              name="email"
              type="email"
              value={form.email}
              onChange={updateFormField}
              placeholder="jane@example.com"
            />
          </label>

          <label>
            Status
            <select name="status" value={form.status} onChange={updateFormField}>
              {STATUS_OPTIONS.map((statusOption) => (
                <option key={statusOption} value={statusOption}>
                  {statusOption}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Adding..." : "Add contact"}
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="list-header">
          <div>
            <h2>Contact list</h2>
            <p>Name, company, email, and status from the backend.</p>
          </div>

          <label className="search-field">
            Search by name
            <input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search contacts..."
            />
          </label>
        </div>

        {error ? <div className="alert">{error}</div> : null}

        {isLoading ? (
          <div className="empty-state">Loading contacts...</div>
        ) : filteredContacts.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Company</th>
                  <th>Email</th>
                  <th>Status</th>
                  <th aria-label="Actions"></th>
                </tr>
              </thead>
              <tbody>
                {filteredContacts.map((contact) => (
                  <tr key={contact.id}>
                    <td>{contact.name}</td>
                    <td>{contact.company || "Not provided"}</td>
                    <td>{contact.email || "Not provided"}</td>
                    <td>
                      <span className="status-pill">{contact.status}</span>
                    </td>
                    <td>
                      <button
                        className="delete-button"
                        type="button"
                        disabled={deletingIds.has(contact.id)}
                        onClick={() => handleDelete(contact.id)}
                      >
                        {deletingIds.has(contact.id) ? "Deleting..." : "Delete"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            {contacts.length
              ? "No contacts match your search."
              : "No contacts yet. Add the first one above."}
          </div>
        )}
      </section>
    </main>
  );
}

export default App;
