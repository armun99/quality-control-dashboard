# QC Dashboard

**Quality-control operations panel for support teams** — evaluate conversations, track agent performance, handle score objections, and run QC workflows in a full RTL (Persian) UI.

Built as a production-style full-stack app: **TanStack Start (React SSR)** + **Express API** + **MySQL 8**, deployable with Docker Compose + Nginx.

> This public repository is a **safe portfolio / open-source copy**: no production secrets, no customer data, and example domains only. See [SECURITY.md](./SECURITY.md).

---

## Highlights

| Area | What you get |
|------|----------------|
| **Roles** | `manager`, `qc_expert`, `support_agent` — first registered user becomes manager |
| **Evaluations** | Score conversations (tone, empathy, process, …), critical/excellent flags |
| **Objections** | Agents contest scores; QC/managers review and resolve |
| **Dashboards** | Performance, leaderboard, analytics, QC performance, agent reports |
| **Ops content** | Instruction articles + “best conversations” library with media uploads |
| **Auth** | JWT in **httpOnly** cookie, bcrypt passwords, optional SMTP reset |
| **Agent API** | API-key import of evaluations + objection review for automation |
| **i18n UX** | Persian copy, Jalali dates, Vazirmatn typography, dark/light theme |

---

## Screens / modules

- **Dashboard** — period filters, KPIs, charts  
- **Conversations / Evaluations** — review queue, scoring, deep links to external ticket/chat tools  
- **My evaluations / My reviews** — agent & QC personal views  
- **Objections** + **Objections review** — submit and adjudicate score disputes (server-side chat / `EV-` search)  
- **Leaderboard & performance** — ranking and trends  
- **Users & settings** — role administration  
- **Instructions & best conversations** — knowledge base for the team  

---

## Tech stack

| Layer | Stack |
|-------|--------|
| Frontend | React 19, TanStack Start / Router / Query, Tailwind CSS 4, Radix UI, Recharts, Framer Motion |
| Backend | Node.js, Express 5, MySQL 2, JWT, bcrypt, Multer, Nodemailer, rate limiting, Helmet |
| Data | MySQL 8 schema + SQL migrations under `backend/migrations/` |
| Deploy | Docker Compose (MySQL, API, SSR frontend, Nginx, optional phpMyAdmin) |

---

## Repository layout

```text
├── src/                     # TanStack Start app (SSR UI)
├── backend/                 # Express REST API
│   ├── schema.sql           # Base DDL
│   ├── migrations/          # Incremental SQL
│   └── .env.example         # API env template
├── nginx/                   # Reverse proxy
│   └── default.conf.example # Safe public template
├── docker-compose.yml       # Production-style stack
├── docker-compose.mysql.yml # MySQL (+ phpMyAdmin) for local DB
├── .env.example             # Compose / root secrets template
└── docs/                    # API notes (example URLs only)
```

---

## Quick start (local)

### 1. Database

```bash
docker compose -f docker-compose.mysql.yml up -d
mysql -h127.0.0.1 -P3306 -uqcapp -p qc_dashboard < backend/schema.sql
# Apply any extra files in backend/migrations/ as needed
```

### 2. Backend

```bash
cd backend
cp .env.example .env
# Edit DB_* and JWT_SECRET (32+ random chars)
npm install
npm run dev
```

Optional **local mock login** (no MySQL required for UI exploration):

```bash
cp .env.local.example .env.local
cp local-dev.json.example local-dev.json
# LOCAL_DEV_ACCOUNTS=true → demo users from local-dev.json
npm run dev
```

### 3. Frontend

```bash
# from repo root
cp .env.example .env   # only if using Compose; not required for vite-only
npm install
npm run dev
```

Vite proxies `/api` to the backend. Open the printed local URL, **sign up** (first user = manager), or use local-dev accounts.

### 4. Seed (optional)

```bash
cd backend && npm run seed
```

---

## Docker Compose (full stack)

```bash
cp .env.example .env
# set MYSQL_ROOT_PASSWORD, DB_USER, DB_PASSWORD, JWT_SECRET, PUBLIC_APP_URL

cp nginx/default.conf.example nginx/default.conf
# set server_name to your domain

docker compose up -d --build
```

Services: MySQL · backend (:4000 internal) · frontend SSR (:3000 internal) · Nginx (:80) · phpMyAdmin (:8080 — **lock down** in real deployments).

Health:

- Frontend: `GET /health`
- API: `GET /health` on the backend port

---

## Production notes (Nginx without Compose)

Run API (`backend`, port **4000**) and SSR (`npm run build && npm run start`, port **3000**). Proxy both on one host so the session cookie stays first-party:

```nginx
location /api/ { proxy_pass http://127.0.0.1:4000/api/; … }
location /     { proxy_pass http://127.0.0.1:3000; … }
```

Set in `backend/.env`:

- `CORS_ORIGIN=https://your-domain.example`
- `COOKIE_SECURE=true`
- `PUBLIC_APP_URL=https://your-domain.example`

---

## Agent import API

Machine-to-machine CSV/JSON evaluation import and objection handling via `X-Agent-Api-Key`.

See [docs/agent-import-api.md](./docs/agent-import-api.md) (uses **example** base URLs only).

Configure:

```env
AGENT_API_KEY=<64 hex chars>
AGENT_EVALUATOR_ID=<uuid of a qc_expert or manager>
```

---

## Environment variables (summary)

| Variable | Where | Purpose |
|----------|--------|---------|
| `DB_*` | backend | MySQL connection |
| `JWT_SECRET` | backend / Compose | Session signing |
| `CORS_ORIGIN` / `PUBLIC_APP_URL` | backend | Cookie + CORS |
| `COOKIE_SECURE` | backend | `true` behind HTTPS |
| `SMTP_*` | backend | Password-reset email |
| `AGENT_API_KEY` | backend | Import / agent routes |
| `DANA_TICKET_BASE` / `GAPIFY_CONVERSATIONS_BASE` | backend | Optional external links |

Templates: [`.env.example`](./.env.example), [`backend/.env.example`](./backend/.env.example).

---

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Frontend Vite/SSR dev |
| `npm run build` / `npm run start` | Production SSR |
| `cd backend && npm run dev` | API with reload |
| `cd backend && npm run seed` | Sample data |

---

## Privacy & portfolio scope

- **Not included:** production `.env`, live databases, customer spreadsheets, real API keys  
- **Branding** in the UI may still use the original product name (تراز) as shipped in this codebase  
- **Do not** point this public clone at a production database  

If you maintain a private deployment repo, keep it separate and never force-push production history into a public remote.

---

## License

Source is published for portfolio and learning use. If you need an explicit license file (MIT/Apache-2.0), open an issue or add one before commercial reuse.

---

## Author

Built by [armun99](https://github.com/armun99) — full-stack QC operations dashboard (RTL, Docker, role-based access).
