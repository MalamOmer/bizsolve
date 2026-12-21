# Kirgasolve setup, configuration and deployment

How to run Kirgasolve on your computer, test it, configure it and deploy it.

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
| `BIZSOLVE_ADMIN_KEY` | unset | The Kirgasolve team's key for setting a business's plan (see PLANS.md). Leave unset to switch that endpoint off. |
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
| GET | `/staff` | Owner only. Everyone who can log in to the business |
| POST | `/staff` | Owner only. Body: name, phone, role (manager, cashier or storekeeper), pin |
| PATCH | `/staff/:id` | Owner only. Change name, role, PIN, or switch a person off with active: false |

## Deploying on Vercel

The repo deploys to Vercel as one project: the app is the website, and the API runs as a Vercel function under `/api`. Every push to `main` deploys again by itself.

1. In Vercel, choose **Add New**, then **Project**, and import `MalamOmer/bizsolve`. Leave the root directory as the repo root. `vercel.json` already sets the install command, the build command (`npm run build:vercel`) and the output folder (`apps/web/dist`), so leave those settings as they are.
2. Deploy once. The website loads, but the API needs a database.
3. Open the project's **Storage** tab, create a **Neon** Postgres database and connect it to the project. This adds `DATABASE_URL` (and `POSTGRES_URL`) to the project's environment variables.
4. Optional but best: add an environment variable `JWT_SECRET` with a long random value. Without it, the preview uses a secret worked out from the database address.
5. Redeploy (Deployments, the latest one, Redeploy).

On the first API request the database tables are created and a demo shop is added. Log in with phone **08000000001** and PIN **1234** to see a week of sample sales, stock, debts and expenses. To see what staff see, log in as the cashier (**08000000002**) or the storekeeper (**08000000003**), also with PIN **1234**. The demo login is public on purpose and holds only sample data.

| Variable | Needed | Meaning |
|---|---|---|
| `DATABASE_URL` | Yes | Added by the Neon integration. `POSTGRES_URL` also works. |
| `JWT_SECRET` | Recommended | Signs login tokens. Changing it logs everyone out once. |
| `BIZSOLVE_ADMIN_KEY` | Optional | Lets the Kirgasolve team set a business's plan. See PLANS.md. |
| `SEED_DEMO` | No | Set to `false` to stop adding the demo shop, for example before real launch. |
| `PG_POOL_MAX` | No | Database connections per function. Defaults to 3 on Vercel. |
| `TERMII_API_KEY` | Optional | Switches on text messages through Termii: sign-up codes, PIN reset codes, payment reminders and the owner's summary. Without it, no text is sent and sign-up needs no code. |
| `TERMII_SENDER_ID` | With Termii | The sender name Termii approved, 3 to 11 letters. Defaults to `Kirgasolve`. |
| `TERMII_CHANNEL` | No | `dnd` (default) also reaches numbers on Do Not Disturb, and Termii support must switch it on for the account. `generic` is the other choice; it does not reach DND numbers and MTN holds its texts from 8 PM to 8 AM. |
| `TERMII_BASE_URL` | No | The API address shown in the Termii dashboard. Defaults to `https://v3.api.termii.com`. |
| `SMS_DAILY_CODE_LIMIT` | No | Most sign-up and PIN codes sent in a day across all numbers, so a flood of fake sign-ups cannot empty the Termii balance. Defaults to 500. |
| `CRON_SECRET` | Recommended | Vercel sends it to the two daily jobs. Without it anyone can start a job early; each job still runs once a day. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | No | Keys for phone notifications. When unset, the server makes a pair once and keeps it in the database, so with Neon connected they stay the same across deploys. |
| `APP_URL` | No | The app's address, used in links inside texts. Defaults to `https://bizsolve.vercel.app`. |

The website calls the API at `/api` on the same address, so it needs no API setting.

Two daily jobs are set in `vercel.json`: `/api/cron/morning` at 9 AM Lagos time (invoice reminder texts and the morning note to owners and managers) and `/api/cron/evening` at 8 PM (the day's summary). Each business gets each job at most once a day. Texts each business may send per month: Free 0, BizBasic 30, BizSuper 100, BizPremium 300 (see `texts` in `apps/api/src/plans.ts`).

Text messages, step by step: open an account at termii.com and add credit; register the sender ID `Kirgasolve`; ask Termii support to switch on the DND route; then add `TERMII_API_KEY` (and `TERMII_SENDER_ID` if it differs) under the Vercel project's Environment Variables and redeploy.

## Deploying on your own server

1. Create a PostgreSQL database (Neon, Supabase or your own server).
2. Deploy `apps/api` with `npm run build` then `npm start`, setting `DATABASE_URL`, `JWT_SECRET` and `CORS_ORIGIN`. Migrations run on start.
3. Deploy `apps/web` as a static site (`npm run build`, publish `apps/web/dist`) with `VITE_API_URL` set to the API address. Serve it over HTTPS so it can install on phones.

## Money and time

Amounts are stored as whole kobo (₦1 = 100 kobo) so totals never drift. Times are stored as Unix milliseconds.
