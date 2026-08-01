# billstream-platform
Multi-Tenant API Billing &amp; Rate Limiting Platform

## Getting started with Docker (recommended)

The whole stack — Postgres, Redis, backend, frontend — starts with one command.

**Prerequisites:** Docker + Docker Compose.

```bash
cp .env.example .env
# edit .env: set DB_PASSWORD and JWT_SECRET (e.g. JWT_SECRET=$(openssl rand -base64 32))

docker compose up
```

- Frontend: `http://localhost:3000`
- Backend: `http://localhost:8080` (health check at `/actuator/health`)
- Postgres: `localhost:5432`, Redis: `localhost:6379`

There's no registration UI yet — create a tenant via
`POST http://localhost:8080/api/auth/register` before logging in at
`http://localhost:3000/login`.

To rebuild after code changes: `docker compose up --build`. To stop and remove
containers (keeping the Postgres volume): `docker compose down`. To also wipe
the database: `docker compose down -v`.

## Getting started without Docker

**Prerequisites:** PostgreSQL, Redis, Java 21, Node 22+ (the test script pins
`NODE_OPTIONS=--no-experimental-webstorage` to work around a Node 22+/25
localStorage bug in jsdom tests; older Node doesn't recognize that flag and
will crash on `npm test`).

### Backend (`billstream/`)

The backend reads its database credentials, JWT signing key, and allowed CORS
origins from environment variables (see `billstream/src/main/resources/application.yml`) —
nothing sensitive is committed to the repo.

```bash
export DB_USERNAME=your_postgres_user       # optional, defaults to a local dev user
export DB_PASSWORD=your_postgres_password   # required
export JWT_SECRET=$(openssl rand -base64 32)  # required for tokens to survive a restart;
                                               # if unset, a random key is generated per run
                                               # (fine for a single local session, not for anything else)

cd billstream
./mvnw spring-boot:run
```

Runs on `http://localhost:8080`.

### Frontend (`frontend/`)

```bash
cd frontend
cp .env.example .env   # sets VITE_API_BASE_URL=http://localhost:8080
npm install
npm run dev
```

Runs on `http://localhost:5173`. There's no registration UI yet — create a
tenant via `POST http://localhost:8080/api/auth/register` before logging in.
