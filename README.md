# Vault

Self-hosted password manager. Sibling app of [Core](https://github.com/CaseyVandyke/core) —
same stack (Node/Express + SQLite + plain-JS React), same mini PC, different port.

## How the security works

- Your **master password** does two jobs: a bcrypt hash of it proves who you
  are, and an scrypt-derived AES-256 key from it encrypts every saved
  password (and notes). Site and username are stored in plain text so the
  list and search work.
- The key lives only in server memory while you're logged in. It is never
  written to disk, so the `vault.db` file is unreadable ciphertext on its own.
- **There is no password reset.** Forget the master password and the vault
  is gone — that's the design, not a bug.
- The vault locks itself after 5 idle minutes, on the Lock button, and on
  any server restart.

## Run locally

```sh
npm install && npm --prefix client install
npm run build
npm start            # http://localhost:3001
```

## Deploy (mini PC)

Same loop as Core, port 3001:

```sh
npm run build
rsync -av --exclude vault.db --exclude 'vault.db-*' --exclude .session-secret \
  --exclude node_modules --exclude .git ./ casey@10.0.0.170:/home/casey/vault/
ssh casey@10.0.0.170 "cd vault && npm install --omit=dev"
```

Server-code changes need a restart: `sudo systemctl restart vault` on the box.
Client-only changes are live as soon as they're rsynced.

systemd unit: `vault` (see `deploy/vault.service`). HTTPS via Tailscale
Serve on port 8443: `tailscale serve --bg --https=8443 http://localhost:3001`
→ https://casey-um580series.tailf57a9c.ts.net:8443

The only irreplaceable file is `/home/casey/vault/vault.db` on the mini PC —
never overwrite it, and back it up.
