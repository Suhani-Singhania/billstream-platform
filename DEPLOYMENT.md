# Deploying BillStream

**Status: deployed and verified live.**

- Frontend: https://billstream-platform.vercel.app
- Backend: https://billstream-backend.onrender.com (health check: `/actuator/health`)

Stack (all free tiers, no card required anywhere):

- **Frontend**: Vercel
- **Backend** (Node.js + Express, Docker): Render (free web service — sleeps after 15 min idle, ~30-60s
  cold start on the next request; that's the trade-off for free)
- **Postgres**: Supabase (free tier, doesn't expire — Render's own free
  Postgres gets deleted after 30 days, so we're not using that)
- **Redis**: Upstash (free tier)

Two real bugs were only caught by testing the actual live deployment, not
anything local:
- Vercel 404s on direct navigation to any client-side route (`/login`,
  `/dashboard`, etc.) unless told to fall back to `index.html` — fixed via
  `frontend/vercel.json`.
- GitHub Actions CI failed on Node 20 because `NODE_OPTIONS=--no-experimental-
  webstorage` (added to work around a Node 25 jsdom bug) isn't a recognized
  flag before Node 22 and hard-crashes the process — fixed by bumping CI to
  Node 22.

Below is the process as run. If redoing this for a new environment, treat
exact dashboard field names/layouts as "close, verify against what you
actually see" since these platforms change their UIs over time.

## Order of operations

Deploy in this order — later steps need URLs/values produced by earlier ones:

1. Supabase → Postgres
2. Upstash → Redis
3. Render → backend (needs steps 1-2's connection info + a real `JWT_SECRET`)
4. Vercel → frontend (needs the backend's public URL from step 3, baked in at build time)
5. Back to Render → update `CORS_ALLOWED_ORIGINS` to the frontend's real URL, redeploy
6. Smoke-test: register a tenant, log in, hit every page

## 1. Postgres (Supabase)

1. Sign up at supabase.com (GitHub login is fine) — no card required.
2. Create a new project. Pick a strong database password when prompted —
   save it, you'll need it.
3. Once created, go to **Project Settings → Database** and copy the
   connection string (URI). Build:
   ```
   DATABASE_URL=postgres://<username>:<password>@<host>:<port>/<database>
   DB_SSL=true
   ```
   Supabase's default port for direct connections is `5432` (or `6543` for
   the pooled connection — use the direct one, `5432`, for simplicity here).

   The API also accepts the older Spring-style variables (`DB_URL=jdbc:postgresql://...`,
   `DB_USERNAME`, `DB_PASSWORD`), so an existing setup keeps working unchanged.

   No manual schema setup is needed: on every start the API runs
   `server/src/db/schema.sql`, which creates any missing tables and indexes
   and never touches existing data.

## 2. Redis (Upstash)

1. Sign up at upstash.com (GitHub login is fine) — no card required.
2. Create a new Redis database. Pick a region close to wherever Render ends
   up running the backend (Upstash shows regions at creation time).
3. On the database's details page, copy the Redis URL (it starts with
   `rediss://`, the double "s" meaning TLS, which Upstash requires):
   ```
   REDIS_URL=rediss://default:<password>@<host>:<port>
   ```
   The older `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` / `REDIS_SSL=true`
   variables also work.

## 3. Backend (Render)

1. Sign up at render.com (GitHub login is fine).
2. New → Web Service → connect the `billstream-platform` GitHub repo.
3. Root directory: `server`. Render should detect `server/Dockerfile`
   automatically and offer "Docker" as the environment/runtime — pick that
   (not "Native"/buildpack).
4. Instance type: Free.
5. Environment variables:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | from step 1 |
   | `DB_SSL` | `true` |
   | `REDIS_URL` | from step 2 |
   | `JWT_SECRET` | `openssl rand -base64 32` — generate a real one, don't reuse a dev value |
   | `CORS_ALLOWED_ORIGINS` | placeholder for now (e.g. `http://localhost:5173`) — updated in step 5 |
   | `ENABLE_JOBS` | `false` (see note below) |

   **Note on `ENABLE_JOBS`:** `true` starts the BullMQ worker that bills
   every tenant on the 1st of each month. The worker keeps polling Redis,
   which uses up the request quota of Upstash's free tier, so it's off by
   default here. Turn it on with a paid or self-hosted Redis.

   **If you're switching from the old Spring Boot backend:** keep the same
   `JWT_SECRET`. The new API reads the same tables, accepts existing
   passwords and accepts tokens the old backend issued, so nobody is logged
   out and no data needs migrating.

6. Deploy. Note the resulting public URL (e.g.
   `https://billstream-backend.onrender.com`) — needed for step 4.
7. Verify: `curl https://<backend-url>/actuator/health` should return
   `{"status":"UP"}`. First request after idle will be slow (cold start) —
   that's expected on the free tier.

## 4. Frontend (Vercel)

- Import the `billstream-platform` repo as a new project.
- Root directory: `frontend`
- Framework preset: Vite (should auto-detect)
- Build command / output directory: defaults (`npm run build` / `dist`)
- Environment variable: `VITE_API_BASE_URL` = the backend's public URL from
  step 3

That last one matters more than it looks: Vite bakes `VITE_*` env vars into
the JS bundle **at build time**, not read at runtime. If you set it after the
first build, or change it later, you need to trigger a new build (Vercel does
this automatically on redeploy, but a plain "restart" won't pick up a changed
env var — you need an actual rebuild).

## 5. Close the loop on CORS

Now that the frontend has a real Vercel URL (e.g.
`https://billstream.vercel.app`), go back to Render's environment variables
for the backend and update `CORS_ALLOWED_ORIGINS` to that URL, then redeploy.
Until you do this, the frontend will load but every API call will fail with a
CORS error in the browser console.

## 6. Smoke test

There's no registration UI yet, so create your first tenant directly:

```bash
curl -X POST https://<backend-url>/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"companyName":"Acme","username":"admin","email":"admin@example.com","password":"a-real-password"}'
```

Then log in at `https://<frontend-url>/login` and click through Dashboard,
Analytics, Billing, and API Keys to confirm each one loads real (empty, for
a brand-new tenant) data with no console errors. Remember: the very first
request after any idle period will be slow while Render wakes the backend up.
