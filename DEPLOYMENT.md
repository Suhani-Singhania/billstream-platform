# Deploying BillStream

This is the step-by-step for when you're ready to deploy — frontend on Vercel,
backend on Railway or Render, managed Postgres + Redis. Nothing here has been
run against real accounts yet (none existed at time of writing), so treat the
exact dashboard field names as "close, verify against what you actually see."

## Order of operations

Deploy in this order — later steps need URLs/values produced by earlier ones:

1. Provision managed Postgres + Redis
2. Deploy the backend (needs DB/Redis connection info + a real `JWT_SECRET`)
3. Deploy the frontend (needs the backend's public URL, baked in at build time)
4. Update the backend's `CORS_ALLOWED_ORIGINS` to include the frontend's real
   URL, then redeploy the backend
5. Smoke-test: register a tenant, log in, hit every page

## 1. Managed Postgres + Redis

Both Railway and Render can provision Postgres and Redis directly inside the
same project as the backend, which is the simplest option — one dashboard,
one bill, no cross-provider networking to configure. Add both before deploying
the backend so its env vars are ready to reference them.

Whichever platform gives you: a host, port, database name, username, and
password (sometimes as a single connection string you'll need to break apart,
sometimes as separate fields) — you need those to build:

```
DB_URL=jdbc:postgresql://<host>:<port>/<database>
DB_USERNAME=<username>
DB_PASSWORD=<password>
```

Note the `jdbc:postgresql://` prefix — that's Spring's format, not the
`postgres://` URI format these platforms often show you by default. If you
only get a combined `DATABASE_URL`, you'll need to pull the pieces out and
reassemble in the `jdbc:` form above.

For Redis, you need:
```
REDIS_HOST=<host>
REDIS_PORT=<port>
REDIS_PASSWORD=<password>       # if the provider requires auth (most managed Redis does)
REDIS_SSL=true                  # if the provider requires TLS (also common - check their docs)
```

## 2. Backend (Railway or Render)

Both support "deploy from a Dockerfile" directly — point it at `billstream/`
as the root/source directory, and it should pick up `billstream/Dockerfile`
automatically.

Environment variables to set:

| Variable | Value |
|---|---|
| `DB_URL` | from step 1 |
| `DB_USERNAME` | from step 1 |
| `DB_PASSWORD` | from step 1 |
| `REDIS_HOST` | from step 1 |
| `REDIS_PORT` | from step 1 |
| `REDIS_PASSWORD` | from step 1, if required |
| `REDIS_SSL` | `true`, if required |
| `JWT_SECRET` | `openssl rand -base64 32` — generate a real one, don't reuse a dev value |
| `CORS_ALLOWED_ORIGINS` | placeholder for now (e.g. `http://localhost:5173`) — you'll update this in step 4 |
| `DDL_AUTO` | `update` (see note below) |

**Note on `DDL_AUTO`:** this project uses Hibernate's `ddl-auto` to manage
schema, which is fine for getting a first deploy running but is a known
production anti-pattern (no migration history, no rollback). If this goes
beyond a demo/portfolio deploy, replace it with real Flyway/Liquibase
migrations before relying on it.

Once deployed, note the backend's public URL (e.g.
`https://billstream-backend.up.railway.app`) — you need it for step 3. Verify
it's actually up: `curl https://<backend-url>/actuator/health` should return
`{"status":"UP"}`.

## 3. Frontend (Vercel)

- Root directory: `frontend/`
- Framework preset: Vite
- Build command: `npm run build` (default)
- Output directory: `dist` (default)
- Environment variable: `VITE_API_BASE_URL` = the backend's public URL from
  step 2

That last one matters more than it looks: Vite bakes `VITE_*` env vars into
the JS bundle **at build time**, not read at runtime. If you set it after the
first build, or change it later, you need to trigger a new build (Vercel does
this automatically on redeploy, but a plain "restart" won't pick up a changed
env var — you need an actual rebuild).

## 4. Close the loop on CORS

Now that the frontend has a real Vercel URL (e.g.
`https://billstream.vercel.app`), go back to the backend's environment
variables and update `CORS_ALLOWED_ORIGINS` to that URL, then redeploy the
backend. Until you do this, the frontend will load but every API call will
fail with a CORS error in the browser console.

## 5. Smoke test

There's no registration UI yet, so create your first tenant directly:

```bash
curl -X POST https://<backend-url>/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"companyName":"Acme","username":"admin","email":"admin@example.com","password":"a-real-password"}'
```

Then log in at `https://<frontend-url>/login` and click through Dashboard,
Analytics, Billing, and API Keys to confirm each one loads real (empty, for
a brand-new tenant) data with no console errors.
