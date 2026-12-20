# Kirgasolve plans

Every business starts on Free. Each paid plan has everything in the plan before it. Moving to a lower plan, or a paid plan running out, never removes records: the business carries on with the lower plan's limits.

| Plan | Price a month | Logins (owner included) | Products | Texts a month |
|---|---|---|---|---|
| Free | ₦0 | 1 | 50 | 0 |
| BizBasic | ₦3,000 | 2 | 500 | 30 |
| BizSuper | ₦5,000 | 5 | 2,000 | 100 |
| BizPremium | ₦10,000 | 10 | No limit | 300 |

Texts a month are the reminders Kirgasolve texts to customers and the owner's evening summary by text. Sign-up and PIN codes do not count. These numbers are a first proposal to adjust once the Termii price per text is known.

## What each plan adds

**Free (5 features):** quick sale with receipt, products and stock count, debt book, expenses, today dashboard.

**BizBasic:** money accounts and cash book, profit and loss reports, low stock alerts, customer records and statements, debt reminders on WhatsApp, your logo on receipts, daily summary on WhatsApp.

**BizSuper:** manager and storekeeper roles, invoices and quotes, suppliers and purchases, sales by staff, wholesale prices, barcode scan, bulk import and export, full reports.

**BizPremium:** accountant access, payroll, VAT summary, branches, online shop, priority support.

Every plan works offline and includes sync, backup, app lock, and Hausa and English.

## How the limits work

- The table lives in `apps/api/src/plans.ts`, with a copy in `apps/web/src/lib/plans.ts` for the phone. A test checks the two match.
- The server checks every limit: adding staff, giving a staff role, adding products past the limit, and writing money accounts or money moves. The phone hides or locks the same screens and names the plan that opens them.
- Below BizSuper, every staff member is a cashier.
- When a plan has fewer logins than the business has staff, staff are counted in the order they were added and the newest wait until the owner moves plan or switches someone off. The owner can always log in.
- A paid plan has an end date (`plan_until`). After it, the business is on Free.

## Setting a plan

Paying inside the app comes with subscription billing in phase 2. Until then, the Kirgasolve team sets a plan after payment:

```
PUT /admin/businesses/{business id}/plan
x-admin-key: <BIZSOLVE_ADMIN_KEY>
{ "plan": "basic", "until": 1767225600000 }
```

`until` is in milliseconds since 1970, or `null` for no end date. The endpoint is off unless `BIZSOLVE_ADMIN_KEY` is set. The sample shop is on BizPremium so the preview shows everything.
