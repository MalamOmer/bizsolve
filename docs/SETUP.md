# Bizsolve setup, configuration and deployment

How to run Bizsolve on your computer, test it, configure it and deploy it.

## Run it on your computer

You need Node.js 22 or newer.

```bash
npm install                 # installs both apps

# Terminal 1: the API on http://localhost:4000
npm run dev:api             # uses an embedded Postgres (PGlite) saved in apps/api/.pgdata

# Terminal 2: the app on http://localhost:5173
npm run dev:web
```

Open http://localhost:5173 on your computer, or on a phone on the same Wi-Fi at `http://<your computer's IP>:5173` (set `VITE_API_URL` in `apps/web/.env` to `http://<your computer's IP>:4000` first). Create an account and start selling.

To see offline mode, record a few sales, switch off the network (or set the browser to Offline in developer tools) and keep recording. The cloud icon at the top shows how many changes are waiting. Turn the network back on and they sync.

## Tests and build

```bash
npm test          # API tests: phone numbers, login, sync rules, business isolation at API and database level
npm run build     # type checks and builds both apps
```

## Configuration

API (`apps/api`, environment variables):

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | empty | PostgreSQL connection string. When empty, the API uses embedded PGlite. |
| `PGLITE_DIR` | `./.pgdata` | Where PGlite keeps data. Use `memory` for a throwaway database. |
| `JWT_SECRET` | dev value | Must be set to a long random string in production. |
| `PORT` | `4000` | API port. |
| `CORS_ORIGIN` | `*` | Set to the app's address in production. |

App (`apps/web/.env`): `VITE_API_URL`, the API address.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/auth/register` | Create business and owner. Body: phone, email, pin, ownerName, businessName, businessType |
| POST | `/auth/login` | Body: phone, pin. Returns a 30 day token |
| GET | `/me` | Current user and business |
| POST | `/sync/push` | Up to 200 changed records. Newer `updated_at` wins |
| GET | `/sync/pull?since=<cursor>` | Records changed since the cursor, 500 at a time |

## Deploying

1. Create a PostgreSQL database (Neon, Supabase or your own server).
2. Deploy `apps/api` with `npm run build` then `npm start`, setting `DATABASE_URL`, `JWT_SECRET` and `CORS_ORIGIN`. Migrations run on start.
3. Deploy `apps/web` as a static site (`npm run build`, publish `apps/web/dist`) with `VITE_API_URL` set to the API address. Serve it over HTTPS so it can install on phones.

## Money and time

Amounts are stored as whole kobo (₦1 = 100 kobo) so totals never drift. Times are stored as Unix milliseconds.
