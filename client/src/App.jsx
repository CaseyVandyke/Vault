import { useEffect, useState } from "react";
import { api } from "./api.js";
import Login from "./Login.jsx";
import Entries from "./Entries.jsx";

const AUTO_LOCK_MS = 5 * 60 * 1000;

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState(() => localStorage.getItem("vault.theme") || "dark");

  useEffect(() => {
    api.me().then(setUser).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    document.body.classList.toggle("light", theme === "light");
    localStorage.setItem("vault.theme", theme);
  }, [theme]);

  function lockNow() {
    api.lock().catch(() => {});
    setUser(null);
  }

  // Auto-lock: any activity rearms the timer; 5 idle minutes locks the vault
  useEffect(() => {
    if (!user) return;
    let t;
    const arm = () => {
      clearTimeout(t);
      t = setTimeout(lockNow, AUTO_LOCK_MS);
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"];
    for (const e of events) window.addEventListener(e, arm, { passive: true });
    arm();
    return () => {
      clearTimeout(t);
      for (const e of events) window.removeEventListener(e, arm);
    };
  }, [user]);

  if (loading) return null;
  if (!user) return <Login onLogin={setUser} />;

  return (
    <>
      <nav>
        <span className="brand">Vault</span>
        <span className="spacer" />
        <span className="user">{user.username}</span>
        <a
          className="mode-toggle"
          title="light / dark"
          onClick={() => setTheme(theme === "light" ? "dark" : "light")}
        >
          {theme === "light" ? "☾" : "☀︎"}
        </a>
        <a onClick={lockNow}>Lock</a>
      </nav>
      <Entries onLock={lockNow} />
    </>
  );
}
