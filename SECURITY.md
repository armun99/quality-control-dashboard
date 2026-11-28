# Security notes

## What must never be public

Keep these **out of git** (they are gitignored):

| Item | Why |
|------|-----|
| `.env`, `backend/.env`, `backend/.env.local` | DB passwords, JWT secret, API keys, SMTP |
| `backend/local-dev.json` | Local login passwords |
| Production DB dumps (`*.sql`) | Real evaluations / user data |
| `datakeys.xlsx` / export spreadsheets | May contain operational data |
| Uploaded avatars / instruction media | User content |

Use the `*.example` files as templates only.

## Safe defaults in this repo

- Auth uses **JWT in an httpOnly cookie** (not localStorage).
- Passwords are hashed with **bcrypt**.
- Agent import routes require **`X-Agent-Api-Key`** (separate from user login).
- Production Docker Compose binds MySQL to **`127.0.0.1`** only.
- Do **not** expose phpMyAdmin to the open internet without a firewall / VPN.

## Before you fork or go public

1. Confirm `.env` is not tracked: `git check-ignore -v .env`
2. Search the tree for real domains, keys, and tokens
3. Rotate any secret that was ever committed or shared in chat
4. Prefer publishing a **fresh commit without private git history** if the private repo ever contained production config

## Reporting issues

If you find a vulnerability in this open-source copy, open a GitHub issue without including real credentials or production URLs.
