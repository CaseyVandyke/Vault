// Thin fetch wrapper: same-origin API, JSON in/out, errors thrown as Error
async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `request failed (${res.status})`);
  return data;
}

export const api = {
  me: () => request("GET", "/api/me"),
  register: (username, password) => request("POST", "/api/register", { username, password }),
  login: (username, password) => request("POST", "/api/login", { username, password }),
  lock: () => request("POST", "/api/lock"),
  entries: () => request("GET", "/api/entries"),
  addEntry: (entry) => request("POST", "/api/entries", entry),
  updateEntry: (id, entry) => request("PUT", `/api/entries/${id}`, entry),
  deleteEntry: (id) => request("DELETE", `/api/entries/${id}`),
  revealPassword: (id) => request("GET", `/api/entries/${id}/password`),
};
