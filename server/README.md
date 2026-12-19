# BillStream API: Node.js + Express + TypeScript

The BillStream backend, rebuilt from Spring Boot to **Node.js, Express 5 and TypeScript**.
Same URLs, same JSON responses and same database tables, so the React frontend works unchanged.

## Stack

| Concern | Tech |
|---|---|
| Runtime / framework | Node.js 22, Express 5, TypeScript |
| Database | PostgreSQL via `pg` with hand-written, parameterized SQL |
| Cache / rate limiting / idempotency | Redis via `ioredis` (atomic Lua token bucket) |
| Background jobs | BullMQ (scheduled monthly invoicing with retries + exponential backoff) |
| Auth | JWT (`jsonwebtoken`, HS256) for users, `X-API-KEY` for machines, BCrypt passwords |
| Validation | `zod` |
| Tests | Vitest + Supertest against **real** Postgres and Redis |

## Project structure

```
src/
  index.ts            starts the server, runs migrations, graceful shutdown
  app.ts              wires middleware + routes (order matters)
  config.ts           all env config in one place
  db/
    schema.sql        tables + indexes + seed roles (idempotent)
    migrate.ts        applies schema.sql
    pool.ts           Postgres pool + withTransaction() helper
  lib/                jwt, redis client, typed HTTP errors
  middleware/
    auth.ts           apiKeyAuth -> jwtAuth -> requireAuth / requireUser
    errorHandler.ts   one place that turns errors into JSON responses
  routes/             auth, apiKeys, usage (dashboard, analytics, request log, billing)
  services/           rateLimiter, apiKeyService, usageService (pricing, analytics, invoices)
  jobs/               monthlyInvoices (BullMQ queue, worker and monthly schedule)
tests/                39 integration tests
```

## API

| Method | Route | Who |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | public (login rate-limited: 10/min per username) |
| GET | `/api/auth/profile`, POST `/api/auth/logout` | logged-in user |
| GET/POST/DELETE | `/api/apikeys`, `/api/apikeys/:id` | logged-in user only (API keys get 403) |
| GET | `/api/dashboard`, `/api/analytics`, `/api/billing/invoices` | user **or** API key (read-only) |
| GET | `/api/usage?limit=20&cursor=<id>` | user **or** API key; returns `{ items, nextCursor }`, newest first |
| POST | `/api/billing/invoices/generate` | logged-in user only; optional `Idempotency-Key` header |
| GET | `/actuator/health` | public; checks DB + Redis |

Gateway traffic (requests with `X-API-KEY`) is rate-limited to 100/min per key and every request is
recorded in `usage_records` with its real final status code, including 429s.

## What improved over the Spring version

- **Atomic rate limiter.** The token bucket runs as one Redis Lua script, so simultaneous requests
  can't both spend the last token. A test fires 120 concurrent requests and checks that exactly 100 pass.
- **Idempotent invoice generation.** Retrying with the same `Idempotency-Key` returns the original
  invoice instead of billing twice (Redis `SET NX`, 24h TTL).
- **Transactional registration.** Tenant, user, role and first API key are created in one
  transaction: all or nothing.
- **Explicit schema + indexes.** `schema.sql` replaces Hibernate `ddl-auto=update` and adds composite
  indexes led by `tenant_id`.
- **Money maths in whole cents**, so floating-point rounding can't drift totals.
- **Cursor (keyset) pagination** for the request log: `WHERE id < cursor ORDER BY id DESC`, served by
  a `(tenant_id, id DESC)` index, so deep pages stay fast and new rows can't shift results.
- **Scheduled monthly invoicing** with BullMQ: the schedule lives in Redis (fires once even with
  several servers), failed runs retry with exponential backoff, and the idempotency key
  `monthly-YYYY-MM` means a retry never bills a tenant twice. Enable with `ENABLE_JOBS=true`.

## Run locally

```bash
cd server
cp .env.example .env        # fill in DATABASE_URL, REDIS_URL, JWT_SECRET
npm install
npm run dev                 # http://localhost:8080
```

Or run everything (Postgres, Redis, API, frontend) from the repo root with `docker compose up --build`.

## Tests

Needs a running Postgres and Redis (`docker compose up postgres redis`), then:

```bash
npm test
```

Defaults: `postgres://postgres@localhost:5432/billstream_test` and `redis://localhost:6379/15`.
Override with `TEST_DATABASE_URL` and `TEST_REDIS_URL`.

## Compatibility with the original Spring Boot backend

This server replaced a Spring Boot backend without any data migration:

- It runs on the same tables Hibernate created (tested against an identical Hibernate-style schema).
- It verifies the existing BCrypt (`$2a$`) password hashes.
- With the same `JWT_SECRET`, it accepts tokens the Spring backend issued, so nobody is logged out.
- It understands the Spring-era environment variables (`DB_URL`, `DB_USERNAME`, `DB_PASSWORD`,
  `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_SSL`), so the Render settings didn't need to change.

Deployment steps are in [`../DEPLOYMENT.md`](../DEPLOYMENT.md).
