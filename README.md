<p align="center"><img src="brand/kirgasolve-logo.svg" alt="Kirgasolve" width="320"></p>

# Kirgasolve

**Your shop, sorted.** Kirgasolve is a simple app for small Nigerian businesses: record sales, give receipts, track stock, know who owes you, record expenses and see your profit. It works without network and syncs when the network comes back.

Kirgasolve was first called Bizsolve. The GitHub repository and the web address (bizsolve.vercel.app) keep the old name until they are moved.

## Documentation

All the documents are in the [docs](docs) folder:

| Document | What it covers |
|---|---|
| [Full feature list](docs/FULL-FEATURE-LIST.md) | All 189 features in 13 groups, gathered from 15 SME apps, each marked MVP, Phase 2 or Later |
| [Features and launch status](docs/FEATURES.md) | What version 0.1 already does, the status of each of the 75 launch features, and the launch build order |
| [Architecture](docs/ARCHITECTURE.md) | How the app, the API, offline sync and the separate workspaces per business fit together |
| [Brand identity](docs/BRAND.md) | The logo, colours, type, tone of voice and how to use them |
| [Setup and deployment](docs/SETUP.md) | Running it on your computer, tests, configuration, the API and deploying |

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
| The rest of the 75 launch features (11 done, 24 partly done, 40 to build) | Next, see the launch build order in [docs/FEATURES.md](docs/FEATURES.md) |

## Project layout

```
apps/api   Node.js + Fastify API, PostgreSQL schema in migrations/
apps/web   React + Vite Progressive Web App, offline data in IndexedDB (Dexie)
brand      Logo files, app icon and brand sheet
docs       Feature lists, architecture, brand guide and setup
```

## Quick start

You need Node.js 22 or newer.

```bash
npm install       # installs both apps
npm run dev:api   # the API on http://localhost:4000
npm run dev:web   # the app on http://localhost:5173 (in a second terminal)
```

The full steps, tests, configuration, the API and deployment (including Vercel) are in [docs/SETUP.md](docs/SETUP.md).
