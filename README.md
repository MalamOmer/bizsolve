<p align="center"><img src="brand/bizsolve-logo.svg" alt="Bizsolve" width="320"></p>

# Bizsolve

**Your shop, sorted.** Bizsolve is a simple app for small Nigerian businesses: record sales, give receipts, track stock, know who owes you, record expenses and see your profit. It works without network and syncs when the network comes back.

- What it does: [docs/FEATURES.md](docs/FEATURES.md)
- How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Logo and brand: [brand/BRAND.md](brand/BRAND.md)

## What is in version 0.1

| Area | Status |
|---|---|
| Sign up with phone number and 4 digit PIN, PIN lock that works offline | Done |
| Record a sale (stock items or quick amount), cash, transfer, POS or owing | Done |
| Receipt with share to WhatsApp and print | Done |
| Stock list, add and edit items, restock, damage and count fix, low stock warning | Done |
| Customers and debts, part payments, WhatsApp reminder | Done |
| Expenses with simple categories | Done |
| Dashboard and report for today, this week and this month (sales, cost, expenses, profit, best sellers) | Done |
| Offline storage in the phone and two way sync with the server | Done |
| Multi-tenant: each business gets its own workspace, enforced by the API and by PostgreSQL row level security | Done |
| The rest of the 75 launch features (11 done, 24 partly done, 40 to build) | Next, see the launch build order in docs/FEATURES.md |

## Project layout

```
apps/api   Node.js + Fastify API, PostgreSQL schema in migrations/
apps/web   React + Vite Progressive Web App, offline data in IndexedDB (Dexie)
brand      Logo files, app icon, brand guide
docs       Feature list and architecture
```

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
