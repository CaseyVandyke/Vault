import express from "express";
import session from "express-session";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./db.js";
import { newSalt, deriveKey, encrypt, decrypt } from "./crypto.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3001;

const secretPath = path.join(__dirname, "..", ".session-secret");
if (!fs.existsSync(secretPath)) {
  fs.writeFileSync(secretPath, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
}

const app = express();
app.use(express.json());
app.use(session({
  // Core shares this hostname on another port and cookies ignore ports —
  // a distinct cookie name keeps the two apps' logins from clobbering
  name: "vault.sid",
  secret: fs.readFileSync(secretPath, "utf8"),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 12 },
}));

// Decryption keys live only in this map (session id -> key buffer), never
// on disk. A server restart empties it, which locks every vault.
const vaultKeys = new Map();

const requireUnlocked = (req, res, next) => {
  if (!req.session.userId || !vaultKeys.has(req.session.id)) {
    return res.status(401).json({ error: "vault is locked — log in" });
  }
  next();
};
const keyOf = (req) => vaultKeys.get(req.session.id);

function lock(req, res) {
  vaultKeys.delete(req.session.id);
  req.session.destroy(() => res.json({ ok: true }));
}

// ---- Auth ----
// The master password does two jobs: bcrypt hash proves who you are,
// scrypt-derived key decrypts your entries. There is no reset flow —
// the data is unreadable without it, by design.

app.post("/api/register", (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: "username and password required" });
  if (password.length < 10) return res.status(400).json({ error: "master password must be at least 10 characters" });
  try {
    const salt = newSalt();
    const info = db.prepare(
      "INSERT INTO users (username, password_hash, kdf_salt) VALUES (?, ?, ?)"
    ).run(username.trim(), bcrypt.hashSync(password, 12), salt);
    req.session.userId = info.lastInsertRowid;
    vaultKeys.set(req.session.id, deriveKey(password, salt));
    res.json({ id: info.lastInsertRowid, username: username.trim() });
  } catch (e) {
    if (String(e).includes("UNIQUE")) return res.status(409).json({ error: "username already taken" });
    throw e;
  }
});

app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};
  const user = db.prepare("SELECT * FROM users WHERE username = ?").get((username || "").trim());
  if (!user || !bcrypt.compareSync(password || "", user.password_hash)) {
    return res.status(401).json({ error: "invalid username or password" });
  }
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: "session error" });
    req.session.userId = user.id;
    vaultKeys.set(req.session.id, deriveKey(password, user.kdf_salt));
    res.json({ id: user.id, username: user.username });
  });
});

app.post("/api/logout", lock);
app.post("/api/lock", lock); // same effect; separate route so the client's intent reads clearly

app.get("/api/me", (req, res) => {
  // logged-in but keyless (server restarted) counts as locked: without the
  // key nothing can be decrypted, so the client must ask for the password
  if (!req.session.userId || !vaultKeys.has(req.session.id)) return res.json(null);
  const user = db.prepare("SELECT id, username FROM users WHERE id = ?").get(req.session.userId);
  res.json(user || null);
});

// ---- Entries ----
// Listing never includes passwords; each one is decrypted on demand via
// its own reveal route, so a password leaves the server only when asked for.

app.get("/api/entries", requireUnlocked, (req, res) => {
  const rows = db.prepare(
    "SELECT id, site, username, notes_enc, updated_at FROM entries WHERE user_id = ? ORDER BY site COLLATE NOCASE"
  ).all(req.session.userId);
  const key = keyOf(req);
  res.json(rows.map(({ notes_enc, ...r }) => ({
    ...r,
    notes: notes_enc ? decrypt(key, notes_enc) : "",
  })));
});

app.get("/api/entries/:id/password", requireUnlocked, (req, res) => {
  const row = db.prepare("SELECT password_enc FROM entries WHERE id = ? AND user_id = ?")
    .get(req.params.id, req.session.userId);
  if (!row) return res.status(404).json({ error: "not found" });
  res.json({ password: decrypt(keyOf(req), row.password_enc) });
});

app.post("/api/entries", requireUnlocked, (req, res) => {
  const { site, username = "", password, notes = "" } = req.body || {};
  if (!site?.trim() || !password) return res.status(400).json({ error: "site and password required" });
  const key = keyOf(req);
  const info = db.prepare(
    "INSERT INTO entries (user_id, site, username, password_enc, notes_enc) VALUES (?, ?, ?, ?, ?)"
  ).run(req.session.userId, site.trim(), username.trim(), encrypt(key, password), notes ? encrypt(key, notes) : "");
  res.json({ id: info.lastInsertRowid });
});

app.put("/api/entries/:id", requireUnlocked, (req, res) => {
  const { site, username = "", password, notes = "" } = req.body || {};
  if (!site?.trim() || !password) return res.status(400).json({ error: "site and password required" });
  const key = keyOf(req);
  const info = db.prepare(`
    UPDATE entries SET site = ?, username = ?, password_enc = ?, notes_enc = ?,
      updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(site.trim(), username.trim(), encrypt(key, password), notes ? encrypt(key, notes) : "",
    req.params.id, req.session.userId);
  if (info.changes === 0) return res.status(404).json({ error: "not found" });
  res.json({ ok: true });
});

app.delete("/api/entries/:id", requireUnlocked, (req, res) => {
  const info = db.prepare("DELETE FROM entries WHERE id = ? AND user_id = ?")
    .run(req.params.id, req.session.userId);
  if (info.changes === 0) return res.status(404).json({ error: "not found" });
  res.json({ ok: true });
});

// ---- Static frontend (built React app) ----

const clientDist = path.join(__dirname, "..", "client", "dist");
app.use(express.static(clientDist));
app.get(/^\/(?!api\/).*/, (req, res) => {
  res.sendFile(path.join(clientDist, "index.html"));
});

app.listen(PORT, () => {
  console.log(`Vault running at http://localhost:${PORT}`);
});
