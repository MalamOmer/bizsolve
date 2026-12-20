# Kirgasolve architecture

This is the version 1 architecture. It favours a small, cheap, offline first system that one or two engineers can run.

## Overview

```
 Android phone (Chrome)                          Cloud
+-------------------------------+       +---------------------------+
| Kirgasolve web app (PWA)        |       | Kirgasolve API (Node.js)    |
|  React UI                     | HTTPS |  Fastify                  |
|  IndexedDB (Dexie): all data  |<----->|  /auth  register, login   |
|  Outbox of unsynced changes   |  JSON |  /sync  push, pull        |
|  Service worker: offline app  |       |  PostgreSQL               |
+-------------------------------+       +---------------------------+
```

The phone holds the full copy of the business's records and is the source of truth while offline. The server is the backup, the meeting point for several phones in one business, and later the home of reports, invoices and payments.

## Stack and reasons

| Part | Choice | Why |
|---|---|---|
| App | React + TypeScript + Vite, built as a Progressive Web App | One codebase. Installs from a link in under 1 MB, no Play Store needed, updates without the user doing anything. Runs well on low end Android Chrome. Can be wrapped for the Play Store later with Capacitor or a Trusted Web Activity. |
| Local storage | IndexedDB through Dexie | Fast, holds tens of thousands of records on a cheap phone, survives restarts, works offline. |
| Offline shell | Service worker (vite-plugin-pwa) | The app opens with no network at all. |
| Styling | Plain CSS with brand tokens, system fonts | No font or framework downloads, which keeps data use low. |
| API | Node.js 22 + TypeScript + Fastify | Small, fast, easy to hire for in Nigeria, same language as the app. |
| Database | PostgreSQL | Reliable, cheap to host, strong for reports. In development the API uses PGlite (Postgres compiled to WebAssembly), so it runs with no database install. |
| Validation | Zod | One clear schema per request. |
| Auth | Phone number + 4 digit PIN, hashed with bcrypt, JSON Web Token | Owners know their phone number and a PIN like their POS or ATM PIN. Email is collected at sign up, but login stays phone and PIN. |

## Data model

All money is stored as whole kobo (integer). All ids are UUIDs made on the phone, so records can be created offline without clashes.

| Table | Key fields |
|---|---|
| `businesses` | id, name, business_type, phone, currency (NGN), created_at |
| `users` | id, business_id, phone (unique), email (unique, ignoring case), name, pin_hash, role (owner, staff) |
| `items` | id, business_id, name, unit, cost_price, sell_price, low_stock_at, archived |
| `stock_moves` | id, business_id, item_id, qty_change, reason (restock, sale, adjust, damage, return), sale_id, note |
| `customers` | id, business_id, name, phone, note |
| `sales` | id, business_id, receipt_no, customer_id, total, paid, payment_method (cash, transfer, pos, credit), note, created_at |
| `sale_items` | id, business_id, sale_id, item_id, name, qty, unit_price, unit_cost |
| `payments` | id, business_id, customer_id, sale_id, amount, method, note (debt repayments) |
| `expenses` | id, business_id, category, amount, method, note, spent_on |

Every synced table also has `created_at`, `updated_at`, `deleted` (soft delete) and a server column `server_seq`.

Two choices keep the numbers honest:

1. **Stock is a ledger.** The quantity of an item is the sum of its `stock_moves`. Two phones selling the same item offline never overwrite each other's count.
2. **Debts are derived.** A customer's balance is credit sales minus payments. Nobody edits a balance by hand.

## Offline sync

1. Every write on the phone saves the record locally and adds its id to an `outbox` table, in one IndexedDB transaction.
2. When the phone is online (on app open, every 60 seconds and after each change), the app sends the outbox to `POST /sync/push` in batches of up to 200 records.
3. The server upserts each record by id inside a transaction. When a record already exists, the newer `updated_at` wins. Each write gets the next `server_seq` number.
4. The app calls `GET /sync/pull?since=<last seq>` and saves any records changed by other phones, then stores the highest `server_seq` it has seen.
5. Payloads are plain JSON compressed with gzip. A normal day for a small shop is a few kilobytes.

Because sales, sale items, stock moves and payments are only ever added (corrections are new records or soft deletes), real conflicts are rare and last write wins is safe for the few editable records (items, customers, expenses).

## Multi-tenancy: one workspace per business

Kirgasolve is one system shared by many businesses. Each business that signs up is a tenant with its own workspace, dashboard and data. One database holds all tenants (shared schema), which keeps hosting cheap, and three layers keep their data apart:

1. **The token decides the business.** At sign up the API creates a `businesses` row and an owner. The login token carries that `business_id`. Every read and write uses the id from the token; a `business_id` sent by the phone is ignored and overwritten.
2. **Every query filters by business.** Every synced table has a `business_id` column and index. Pull queries filter by it, and an upsert only updates a row that already belongs to the same business.
3. **The database enforces it.** PostgreSQL row level security (`migrations/002_tenant_isolation.sql`) is switched on and forced for every business table. The API runs each sync inside `withTenant()`, which sets `app.business_id` for that transaction and switches to the limited `bizsolve_app` role. Even a query written with no business filter, or a bug, cannot read or change another business's rows.

On the phone, the app keeps one workspace at a time. Logging in as a different business clears the previous business's local records first.

The automated tests check all of this: two businesses sign up, each pushes records, and the tests confirm that neither can pull, overwrite or insert into the other's data, at both the API and the database level.

Later, staff join an existing business as users with the same `business_id` and a staff role, and an owner with several businesses picks one at login. Large customers that need their own database can be moved to a separate database without code changes, since every row already carries its business id.

## Auth and security

- Register: phone, email, business name, business type, owner name, PIN. The email is trimmed, lowercased and checked, and it must be unique across all users (ignoring case), just like the phone number. The server creates the business and owner, and returns a token.
- Login: phone + PIN. Five wrong PINs lock login for 15 minutes.
- The token (valid 30 days) is stored on the phone so the app keeps working offline. The app also asks for the PIN when it opens.
- Every query on the server is filtered by the `business_id` inside the token, never by a value sent from the phone.
- HTTPS only in production. Phone OTP by SMS (for example Termii) replaces PIN only sign up in version 2.

## Hosting (version 1)

| Need | Suggested service | Approximate cost |
|---|---|---|
| Web app | Vercel or Cloudflare Pages | Free tier |
| API | Render, Railway or Fly.io (Johannesburg or Europe region) | Low cost starter plan |
| Database | Neon or Supabase Postgres | Free tier at first |
| Errors | Sentry | Free tier |

Prices change, so confirm them before launch. All three can later move to a single VPS or a Nigerian cloud provider if data residency (NDPA 2023) requires it.

## Folder layout

```
bizsolve/
  apps/
    api/      Fastify API, SQL migrations, sync logic
    web/      React PWA, Dexie database, screens
  brand/      Logo files and brand guide
  docs/       Feature lists, architecture, brand guide and setup
```

## What comes next

The launch build order is in docs/FEATURES.md, with the status of each of the 75 launch features. Two items change this architecture:

1. A double entry ledger behind the scenes (journal entries written in the same transaction as each sale, payment, expense and purchase), so the cash book, money accounts and reports always add up.
2. Staff roles enforced on the server as well as in the app, alongside the tenant checks already in place.

Bluetooth printing and the Play Store package come through a Capacitor wrapper around the same web app. Automated tests in CI and a staging environment come before launch.
