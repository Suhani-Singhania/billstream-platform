# BillStream

**Multi-tenant API billing and rate-limiting platform.** Companies (tenants) get API keys. Every request
made with a key is rate-limited, logged and billed, and each tenant gets a dashboard with usage
analytics, invoices and key management.

**Live:** [billstream-platform.vercel.app](https://billstream-platform.vercel.app) · API health:
[billstream-backend.onrender.com/actuator/health](https://billstream-backend.onrender.com/actuator/health)
(free tier: the first request after 15 idle minutes takes 30–60s while the server wakes up)

## Stack

| Layer | Tech |
|---|---|
| Backend | Node.js 22, **Express 5**, **TypeScript**, `pg` (hand-written SQL), `ioredis`, BullMQ, `zod`, JWT, BCrypt |
| Frontend | React 19, TypeScript, Vite, **TanStack React Query**, React Router, Tailwind CSS, Recharts, axios |
| Data | PostgreSQL (Supabase), Redis (Upstash) |
| Testing | Vitest + Supertest on **real** Postgres and Redis (39 backend tests); Vitest + React Testing Library (28 frontend tests) |
| Infra | Docker + Docker Compose, GitHub Actions CI, Render (API), Vercel (frontend) |

The backend was originally written in Spring Boot and has been rebuilt in Node.js/Express with the
same API, the same database tables and compatible login tokens.

## Features

- **Two kinds of authentication.** People log in with a JWT and get full access. Programs call the API
  with an `X-API-KEY` header and get read-only access: they are refused (403) on key management and
  invoice generation.
- **Tenant isolation.** Every query filters by the tenant id taken from the authenticated caller,
  never from the request, and tests confirm one tenant can't read or change another's data.
- **Rate limiting.** A Redis token bucket allows 100 requests/min per API key and 10 login attempts/min per
  username. It runs as a single Lua script, so simultaneous requests can't both take the last token.
- **Usage metering.** Every API-key request is recorded with its real final status code, including 429s.
- **Billing.** The first 1,000 requests are free, then $0.001 each, calculated in whole cents. Invoice
  generation accepts an `Idempotency-Key`, so a retry or double click never bills twice.
- **Scheduled invoicing.** A BullMQ job bills every tenant on the 1st of each month, retrying with
  exponential backoff. It reuses the idempotency key `monthly-YYYY-MM`, so a retry never double-bills.
- **Analytics.** Daily request timeline, per-endpoint traffic, success/failure split, and a request log
  with cursor-based pagination ("Load more").
- **API key management.** Create (shown once), mask, reveal, copy, revoke.

## Repository layout

```
server/      Express + TypeScript API          (see server/README.md)
frontend/    React + Vite single-page app
docker-compose.yml   Postgres + Redis + API + frontend
DEPLOYMENT.md        how the live deployment is set up
```

## Run with Docker (recommended)

```bash
cp .env.example .env
# edit .env: set DB_PASSWORD and JWT_SECRET (e.g. JWT_SECRET=$(openssl rand -base64 32))
docker compose up --build
```

- Frontend: http://localhost:3000
- API: http://localhost:8080 (health check at `/actuator/health`)

There's no sign-up page yet, so create a tenant through the API, then log in at `/login`:

```bash
curl -X POST http://localhost:8080/api/auth/register -H "Content-Type: application/json" \
  -d '{"companyName":"Acme","username":"admin","email":"admin@example.com","password":"secret123"}'
```

`docker compose down` stops everything; `docker compose down -v` also wipes the database.

## Run without Docker

**Prerequisites:** Node 22+, PostgreSQL, Redis.

```bash
# API
cd server
cp .env.example .env        # set DATABASE_URL, REDIS_URL, JWT_SECRET
npm install
npm run dev                 # http://localhost:8080 (creates tables on first start)

# Frontend (new terminal)
cd frontend
cp .env.example .env        # VITE_API_BASE_URL=http://localhost:8080
npm install
npm run dev                 # http://localhost:5173
```

## Tests

```bash
docker compose up -d postgres redis
cd server && npm test        # 39 tests against real Postgres + Redis
cd frontend && npm test      # 28 component and hook tests
```

CI (GitHub Actions) runs both suites, plus typecheck, lint and build, on every push and pull request.
