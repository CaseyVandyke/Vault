import { useState } from "react";
import { api } from "./api.js";

export default function Login({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      const fn = mode === "login" ? api.login : api.register;
      onLogin(await fn(username, password));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container">
      <h1>Vault</h1>
      <p className="muted">Self-hosted password manager.</p>
      <form onSubmit={submit} style={{ maxWidth: 400 }}>
        <label>Username</label>
        <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
        <label>Master password</label>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {mode === "register" && (
          <p className="muted" style={{ marginTop: "0.75rem" }}>
            ✳ Your master password encrypts everything. There is no reset —
            if you forget it, the vault cannot be recovered.
          </p>
        )}
        {error && <div className="error">✳ {error}</div>}
        <div className="row" style={{ marginTop: "1.5rem" }}>
          <button className="primary shrink" type="submit">
            {mode === "login" ? "Unlock" : "Create vault"}
          </button>
          <a
            className="muted shrink"
            onClick={() => setMode(mode === "login" ? "register" : "login")}
          >
            {mode === "login" ? "need a vault?" : "have a vault?"}
          </a>
        </div>
      </form>
    </div>
  );
}
