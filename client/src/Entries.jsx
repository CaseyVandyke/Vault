import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import Modal from "./Modal.jsx";

const REVEAL_MS = 20 * 1000;

// navigator.clipboard needs a secure context; the textarea trick covers
// plain-http LAN access
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export default function Entries({ onLock }) {
  const [entries, setEntries] = useState([]);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null); // null | {} (new) | entry
  const [revealed, setRevealed] = useState({}); // id -> plaintext
  const [copied, setCopied] = useState(null); // "<id>-user" | "<id>-pass"
  const timers = useRef({});

  const load = () =>
    api.entries().then(setEntries).catch((err) => {
      // a 401 means the vault locked itself (server restart / session expiry)
      if (err.message.includes("locked")) onLock();
    });
  useEffect(() => { load(); }, []);
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  const q = search.trim().toLowerCase();
  const filtered = q
    ? entries.filter((e) =>
        [e.site, e.username, e.notes].some((f) => f.toLowerCase().includes(q)))
    : entries;

  async function reveal(id) {
    if (revealed[id]) {
      clearTimeout(timers.current[id]);
      setRevealed((r) => ({ ...r, [id]: undefined }));
      return;
    }
    const { password } = await api.revealPassword(id);
    setRevealed((r) => ({ ...r, [id]: password }));
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(
      () => setRevealed((r) => ({ ...r, [id]: undefined })),
      REVEAL_MS
    );
  }

  async function copy(id, which) {
    const text = which === "pass"
      ? revealed[id] ?? (await api.revealPassword(id)).password
      : entries.find((e) => e.id === id).username;
    if (await copyText(text)) {
      setCopied(`${id}-${which}`);
      setTimeout(() => setCopied(null), 1500);
    }
  }

  async function edit(entry) {
    const { password } = await api.revealPassword(entry.id);
    setEditing({ ...entry, password });
  }

  async function remove(entry) {
    if (!confirm(`Delete the entry for ${entry.site}?`)) return;
    await api.deleteEntry(entry.id);
    load();
  }

  return (
    <div className="container">
      <h1>Vault</h1>
      <div className="row">
        <input
          placeholder="Search…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button className="alt shrink" onClick={() => setEditing({})}>
          ✳ Add entry
        </button>
      </div>

      {entries.length === 0 && (
        <p className="muted" style={{ marginTop: "1.5rem" }}>
          Nothing here yet — add your first password.
        </p>
      )}
      {entries.length > 0 && filtered.length === 0 && (
        <p className="muted" style={{ marginTop: "1.5rem" }}>No matches for “{search}”.</p>
      )}

      <ul className="entries">
        {filtered.map((e) => (
          <li className="entry" key={e.id}>
            <div className="entry-line">
              <span className="site">{e.site}</span>
              <span className="actions">
                <button className="ghost" onClick={() => edit(e)}>edit</button>
                <button className="ghost" onClick={() => remove(e)}>delete</button>
              </span>
            </div>
            {e.username && (
              <div className="entry-line">
                <span className="muted">{e.username}</span>
                <span className="actions">
                  <button className="ghost" onClick={() => copy(e.id, "user")}>
                    {copied === `${e.id}-user` ? "copied ✓" : "copy"}
                  </button>
                </span>
              </div>
            )}
            <div className="entry-line">
              <span className={revealed[e.id] ? "pw" : "pw dots"}>
                {revealed[e.id] || "••••••••••"}
              </span>
              <span className="actions">
                <button className="ghost" onClick={() => reveal(e.id)}>
                  {revealed[e.id] ? "hide" : "show"}
                </button>
                <button className="ghost" onClick={() => copy(e.id, "pass")}>
                  {copied === `${e.id}-pass` ? "copied ✓" : "copy"}
                </button>
              </span>
            </div>
            {e.notes && <div className="muted entry-notes">{e.notes}</div>}
          </li>
        ))}
      </ul>

      {editing && (
        <EntryForm
          entry={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
    </div>
  );
}

// Strong random password from the browser's CSPRNG — never Math.random
function generatePassword(length = 20) {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*-_=+?";
  const bytes = crypto.getRandomValues(new Uint32Array(length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function EntryForm({ entry, onClose, onSaved }) {
  const isNew = !entry.id;
  const [site, setSite] = useState(entry.site || "");
  const [username, setUsername] = useState(entry.username || "");
  const [password, setPassword] = useState(entry.password || "");
  const [notes, setNotes] = useState(entry.notes || "");
  const [error, setError] = useState("");

  async function save(e) {
    e.preventDefault();
    setError("");
    try {
      const data = { site, username, password, notes };
      if (isNew) await api.addEntry(data);
      else await api.updateEntry(entry.id, data);
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal onClose={onClose}>
      <h3><span className="star">✳︎</span> {isNew ? "New entry" : `Edit ${entry.site}`}</h3>
      <form onSubmit={save}>
        <label>Site / app</label>
        <input value={site} onChange={(e) => setSite(e.target.value)} autoFocus={isNew} placeholder="netflix.com" />
        <label>Username / email</label>
        <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
        <label>Password</label>
        <div className="row">
          <input value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
          <button type="button" className="shrink" onClick={() => setPassword(generatePassword())}>
            Generate
          </button>
        </div>
        <label>Notes</label>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        {error && <div className="error">✳ {error}</div>}
        <div className="row" style={{ marginTop: "1.25rem" }}>
          <button className="primary shrink" type="submit">Save</button>
          <button type="button" className="shrink" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
