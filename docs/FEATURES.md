# Kirgasolve feature list

This list follows the "Kirgasolve full feature list" document agreed on 19 December 2026: 189 features in 13 groups, gathered from 15 SME apps, with 75 marked for launch, 57 for phase 2 and 57 for later.

Kirgasolve is one simple app that runs the money, stock and paperwork of a small Nigerian business: a provision shop, pharmacy (patent medicine store), boutique, phone accessories shop, restaurant, salon, building materials store, farm produce trader or market stall.

Every business that signs up gets its own private workspace and dashboard. Its records are never visible to any other business (see "Workspaces" below and docs/ARCHITECTURE.md).

## Who we are building for

- The owner runs the business alone or with one to twenty staff.
- Many owners keep records in an exercise book, or not at all. Some read English with difficulty.
- The phone is a low cost Android with 1 to 2 GB of RAM, small storage and a cracked screen.
- Data is expensive and the network drops often. Light goes off, so the phone may be on a power bank.
- Customers pay by cash, bank transfer and POS. Credit ("bashi", "I go pay you later") is common and is where most money is lost.

## Design rules

1. **Offline first.** Every daily task works with no network. Data syncs quietly when the network comes back.
2. **Low data.** Small download, no web fonts, only changed records are sent.
3. **Big, clear and few.** Large buttons, large numbers, icons with words, one main action per screen.
4. **Naira everywhere.** Amounts show as ₦12,500. Money is stored in kobo so totals never drift.
5. **Speak the user's language.** English first, then Hausa, Pidgin, Yoruba and Igbo.
6. **Forgiving.** Every entry can be corrected, and nothing is lost when the phone dies mid sale.
7. **Switch on only what you need.** A salon does not see inventory screens it will never use. Modules are turned on per business.

## How to read the stages

| Stage | Meaning |
|---|---|
| **Launch** | In the first release, because a basic Nigerian shop needs it from day one (75 features) |
| Phase 2 | In the first months after launch, once the core is stable (57 features) |
| Later | For bigger businesses, special trades, or features that need partners or licences (57 features) |

**Phase 2 status, 22 December 2026:** 50 of the 57 phase 2 features are built and live, and the business QR code works for ordering. The other six take or move money (subscription billing, pay-now link, payment links, transfer confirmation, payment alerts on WhatsApp and online checkout), so they wait for a payment partner such as Paystack.

"Seen in" names the apps whose feature pages offer it. "Kirgasolve idea" means none of them offers it, but Nigerian SMEs need it. The stages are a starting point for planning, and any feature can move up or down.

Three decisions shape the plan:

- **Payments.** At launch Kirgasolve only records how each sale was paid. Taking or holding money comes later, because it needs a licensed payment partner such as Paystack or Flutterwave.
- **Kirgasolve's own billing.** Free and paid plans with limits are a launch feature. Charging businesses for a subscription is phase 2.
- **E-invoicing.** The Nigeria Revenue Service plans e-invoicing for small taxpayers from 1 July 2027, so invoice records are built ready for it from the start.

## The full list

### 1. Platform and multi-tenancy (24)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| Phone sign-up | Register with phone number, business name and a one-time code | Kippa | **Launch** |
| Separate workspace per business | Each business gets its own data, dashboard and settings, fully walled off | Moniebook, Catlog, Vyapar | **Launch** |
| Setup wizard | Business name, logo, trade type, address and opening stock in a few steps | Wave | **Launch** |
| Staff invites and logins | Owner adds staff by phone number, each with their own login | Catlog, Moniebook, Square, Shopify POS | **Launch** |
| Roles and permissions | Owner, manager, cashier and storekeeper see and do only what their role allows | Moniebook, Loyverse, Vyapar, Shopify POS | **Launch** |
| App lock | PIN or fingerprint to open the app | Kippa, Khatabook, Vyapar, Catlog | **Launch** |
| Multi-device sync | Same business on several phones and the web, always up to date | Kippa, Vyapar | **Launch** |
| Cloud backup and restore | Records saved online, so a lost phone loses nothing | Moniebook, Vyapar, Kippa | **Launch** |
| Data export | Download any list or report to Excel or PDF | Vyapar, Loyverse, Square | **Launch** |
| Notifications | In-app, push, WhatsApp, SMS and email alerts in one place | Bumpa, Vyapar | **Launch** |
| Help and support | Short guides, videos and a WhatsApp support line | Khatabook, Vyapar, Loyverse | **Launch** |
| Privacy controls | Consent at sign-up, data download and account deletion, in line with Nigeria’s data protection law | Khatabook, Kirgasolve idea | **Launch** |
| Kirgasolve plans and limits | Free and paid plans, each with limits on staff, branches, products and SMS | Vyapar, Wave, Shopify POS | **Launch** |
| Kirgasolve admin console | Kirgasolve team sees all businesses, plans, usage and issues, and can suspend accounts | Kirgasolve idea | **Launch** |
| Several businesses, one login | Switch between shops owned by the same person | Kippa, Khatabook, Catlog, Vyapar | Phase 2, built |
| Branches | Several locations under one business, each with its own stock, sales and staff | Moniebook, Loyverse, Square, Shopify POS | Phase 2, built |
| Staff PIN switching | Staff switch quickly on one shared phone or tablet | Shopify POS, Square | Phase 2, built |
| Manager approval | Discounts, refunds and deletes above a limit need a manager’s PIN | Shopify POS, Vyapar | Phase 2, built |
| Activity log | Shows who did what and when, so missing money or stock can be traced | Loyverse, Zoho Books | Phase 2, built |
| Subscription billing | Businesses pay for Kirgasolve monthly or yearly by card, transfer or USSD, with renewal reminders and a grace period | Shopify POS, Wave | Phase 2, waits for a payment partner |
| Support access with consent | Kirgasolve support can view a business only after the owner allows it, and every visit is logged | Kirgasolve idea | Phase 2, built |
| Referral rewards | Businesses earn credit for bringing other businesses | Khatabook, Vyapar | Later |
| Public API and webhooks | Other systems can read and send Kirgasolve data | Loyverse, Bumpa | Later |
| Integrations marketplace | Connect accounting, delivery and marketing tools | Loyverse, Square, Zoho Books | Later |

### 2. Sales, checkout and receipts (19)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| Quick sale screen | Tap products, see the total, take payment in seconds | Loyverse, Square, Shopify POS, Moniebook | **Launch** |
| Sales from any channel | Record sales made in the shop, on WhatsApp, Instagram or by phone, and mark the channel | Bumpa | **Launch** |
| Camera barcode scan | Scan product barcodes with the phone camera | Loyverse, Square, Vyapar, Shopify POS | **Launch** |
| Product search and favourites | Find items by name or from a grid of best sellers | Shopify POS | **Launch** |
| Split payment | One sale paid partly in cash, partly by transfer or POS | Shopify POS | **Launch** |
| Part payment on a sale | Customer pays some now and the rest goes on their account | Shopify POS, Vyapar | **Launch** |
| Discounts | Discount on one item or the whole sale, as an amount or percent | Loyverse, Vyapar, Shopify POS | **Launch** |
| Custom item and price | Sell something not in the catalogue, or change a price on the spot | Shopify POS | **Launch** |
| Receipts anywhere | Send receipts by WhatsApp, SMS or email, or print on a small Bluetooth printer | Vyapar, Loyverse, Shopify POS, Bumpa | **Launch** |
| Receipt branding | Logo, address, phone and a thank-you note on every receipt | Vyapar, Shopify POS | **Launch** |
| Refunds and returns | Full or part refund, with returned stock added back | Loyverse, Square, Shopify POS, Vyapar | **Launch** |
| Cancel a sale | Void a sale with a reason, kept in the record | Shopify POS | **Launch** |
| Notes and customer on a sale | Attach a customer and a note to any sale | Shopify POS | **Launch** |
| Offline selling | Keep selling with no network, and sync when it returns | Loyverse, Square | **Launch** |
| Saved carts | Park an order and finish it later | Loyverse, Shopify POS | Phase 2, built |
| Shift open and close | Count cash at the start and end of a shift and show any shortage | Loyverse, Shopify POS | Phase 2, built |
| Cash in and out | Record petty cash taken from or added to the drawer | Loyverse | Phase 2, built |
| More hardware | Desk scanners, cash drawers and label printers | Loyverse, Square, Shopify POS | Phase 2, built |
| Customer display | A second screen showing the customer their items and total | Loyverse, Shopify POS | Later |

### 3. Invoices, quotes and getting paid (13)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| Invoices | Branded invoices with bank details and a due date, shared by WhatsApp, email or PDF | Kippa, Zoho Books, Wave, Vyapar, Catlog | **Launch** |
| Quotes and proforma invoices | Send a price offer and turn it into an invoice in one tap | Zoho Books, Vyapar, Wave | **Launch** |
| Invoice status | See which invoices are sent, viewed, overdue or paid | Kippa | **Launch** |
| Part payments | Record several payments against one invoice | Kippa, Vyapar | **Launch** |
| Payment reminders | Send reminders by WhatsApp, SMS or email, by hand or on a set date | Kippa, Khatabook, Vyapar, Wave | **Launch** |
| Templates and numbering | Choose invoice design, number format and default terms | Vyapar, Zoho Books | **Launch** |
| Sales orders | Take an order now, deliver and invoice later | Zoho Books, Vyapar | Phase 2, built |
| Delivery notes | Waybill for goods sent, without prices if needed | Vyapar | Phase 2, built |
| Recurring invoices | Invoices that repeat every week or month by themselves | Zoho Books, Wave | Phase 2, built |
| Pay-now link | Customer pays the invoice online by card, transfer or USSD | Wave, Catlog, Bumpa | Phase 2, waits for a payment partner |
| Credit notes | Reduce what a customer owes after a return or overcharge | Vyapar | Phase 2, built |
| Proof of payment | Customer uploads a transfer receipt for staff to confirm | Bumpa | Phase 2, built |
| Customer portal | Customers see all their invoices and pay in one place | Zoho Books | Later |

### 4. Inventory and products (18)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| Product catalogue | Each item with photo, selling price, cost price and code | Kippa, Loyverse, Shopify POS | **Launch** |
| Categories | Group products, such as drinks, provisions or fabrics | Vyapar, Shopify POS | **Launch** |
| Units and conversion | Sell by piece, pack, carton, kg or litre, with 1 carton = 24 pieces worked out for you | Vyapar, Loyverse | **Launch** |
| Retail and wholesale prices | Different prices for walk-in buyers, wholesale buyers or chosen customers | Zoho Books, Vyapar | **Launch** |
| Automatic stock update | Stock goes down with each sale and up with each purchase or return | All apps read | **Launch** |
| Low stock alerts | Warning when an item falls below its set level | Bumpa, Kippa, Loyverse, Square, Vyapar | **Launch** |
| Stock adjustments | Record damage, loss, expiry, theft or gifts, with a reason | Loyverse, Zoho Books | **Launch** |
| Stock value | What all the stock is worth at cost and at selling price | Loyverse, Vyapar | **Launch** |
| Bulk import and export | Load or download the whole catalogue from Excel | Loyverse, Square, Vyapar | **Launch** |
| Variants | One product in several sizes or colours, each with its own stock | Loyverse, Shopify POS, Catlog | Phase 2, built |
| Stock count | Count stock with the phone and fix differences | Loyverse, Square, Shopify POS | Phase 2, built |
| Expiry and batches | Track batch and expiry dates, with near-expiry alerts | Vyapar | Phase 2, built |
| Barcode labels | Create and print barcodes for items that have none | Loyverse, Vyapar, Shopify POS | Phase 2, built |
| Branch transfers | Move stock between branches and see what is on the way | Loyverse, Square, Shopify POS | Phase 2, built |
| Stock history | Every movement of an item, with who made it | Loyverse | Phase 2, built |
| Recipes and bundles | Build items from ingredients or sell packs of several items | Loyverse | Later |
| Reorder suggestions | Suggests what to buy and how much, from how fast items sell | Shopify POS, Moniebook | Later |
| Serial numbers | Track each phone or appliance by its serial number | Vyapar | Later |

### 5. Purchases and suppliers (10)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| Supplier records | Each supplier with contact, items supplied and balance | Loyverse, Kippa, Zoho Books | **Launch** |
| Purchase recording | Record goods bought, cost and supplier, which updates stock and cost price | Vyapar, Zoho Books | **Launch** |
| Supplier balances | What the business owes each supplier and when it is due | Zoho Books, Wave, Vyapar | **Launch** |
| Purchase orders | Send an order to a supplier and receive it in full or in parts | Loyverse, Square, Zoho Books, Vyapar | Phase 2, built |
| Purchase returns | Send goods back and reduce what is owed | Vyapar | Phase 2, built |
| WhatsApp reorder | Message the supplier from the app when stock runs low | Kippa | Phase 2, built |
| Extra purchase costs | Add transport and loading costs into the cost of goods | Vyapar, Kirgasolve idea | Later |
| Supplier price history | See how a supplier’s prices changed over time | Kirgasolve idea | Later |
| Pay suppliers in the app | Pay one or many suppliers by bank transfer | Prospa | Later |
| Supplier portal | Suppliers see their orders and payments | Zoho Books | Later |

### 6. Bookkeeping and accounting (21)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| Cash book | All money in and out, day by day | Kippa, Vyapar | **Launch** |
| Expenses | Record spending under ready categories such as rent, fuel, diesel, electricity, transport and salaries | Kippa, Zoho Books, Vyapar | **Launch** |
| Other income | Money in that is not a sale, such as rent received | Vyapar | **Launch** |
| Receipt photo | Attach a photo of a receipt to any expense | Khatabook, Wave | **Launch** |
| Debt book | Who owes the business and who the business owes, person by person | Khatabook, Kippa | **Launch** |
| Money accounts | Separate balances for cash, each bank account, POS wallet and mobile money | Vyapar | **Launch** |
| Moves between accounts | Record cash paid into the bank or moved between accounts | Vyapar | **Launch** |
| Owner money | Record money the owner puts in or takes out | Kirgasolve idea | **Launch** |
| Profit and loss | Simple profit for any day, week, month or year | Kippa, Vyapar, Wave, Zoho Books | **Launch** |
| Full ledger behind the scenes | Proper double-entry records, hidden from the owner, so every report adds up | Wave, Zoho Books | **Launch** |
| Cash flow | Where money came from and went over a period | Vyapar, Wave | Phase 2, built |
| Loans | Record loans taken and each repayment | Vyapar | Phase 2, built |
| Accountant access | Invite an accountant with a read and adjust role | Zoho Books | Phase 2, built |
| Balance sheet | What the business owns and owes on a date | Vyapar, Wave, Zoho Books | Later |
| Bank matching | Import bank statements and match them to records | Zoho Books, Wave | Later |
| Receipt reading | Read the amount and seller from a receipt photo by itself | Wave | Later |
| Manual journals | Accountant adjustments | Zoho Books | Later |
| Fixed assets | Generators, freezers and vehicles, with value that falls over time | Zoho Books | Later |
| Budgets | Spending plan against actual spending | Zoho Books | Later |
| Period lock and year end | Close a month or year so old records cannot change | Vyapar, Zoho Books | Later |
| Several currencies | Record dollar or pound deals for importers | Zoho Books, Catlog, Prospa | Later |

### 7. Customers, credit and loyalty (13)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| Customer records | Name, phone, address and notes, or import from phone contacts | Khatabook, Bumpa, Loyverse | **Launch** |
| Purchase history | Everything a customer has bought and paid | Bumpa, Loyverse, Shopify POS | **Launch** |
| Credit sales | Sell on credit and track each customer’s balance | Khatabook, Kippa | **Launch** |
| Customer statement | A PDF of a customer’s account, shared on WhatsApp | Khatabook | **Launch** |
| Credit limit | Stop or warn when a customer’s debt passes a set amount | Kirgasolve idea | Phase 2, built |
| Customer groups | Groups such as wholesale buyers or regulars, for prices and messages | Vyapar, Shopify POS | Phase 2, built |
| Deposits and store credit | Hold money a customer paid ahead and use it on later sales | Shopify POS | Phase 2, built |
| Bulk messages | Send offers or notices to many customers by SMS, WhatsApp or email | Bumpa, Square | Phase 2, built |
| Loyalty points | Customers earn points on purchases and spend them later | Loyverse, Square | Later |
| Gift cards | Sell and accept gift cards | Square, Shopify POS | Later |
| Birthday messages | Automatic greetings and offers on special days | Kirgasolve idea | Later |
| Self sign-up link | Customers add their own details through a link | Vyapar | Later |
| Reviews | Collect customer reviews and testimonials | QuickBooks | Later |

### 8. Payments and banking (12)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| Payment method on every sale | Mark each sale as cash, transfer, POS or USSD, so each balance is right | Moniebook, Vyapar | **Launch** |
| Payment links | Create a link a customer can pay by card, transfer or USSD | Catlog, Prospa, Wave | Phase 2, waits for a payment partner |
| Business QR code | A QR code customers scan to pay | Khatabook, Bumpa | Phase 2, built for ordering; paying by QR waits for a payment partner |
| Transfer confirmation | A dedicated account number per business, so staff see a transfer has truly arrived before releasing goods | Moniebook, Bumpa | Phase 2, waits for a payment partner |
| Payment alerts on WhatsApp | Owner and staff get a WhatsApp message for each payment received | Bumpa | Phase 2, waits for a payment partner |
| POS terminal link | Card terminal payments appear in Kirgasolve by themselves | Moniebook | Later |
| Settlements and disputes | See payouts, refunds and disputed payments from the payment partner | Paystack | Later |
| Bank balances | Link bank accounts and see balances in the app | Khatabook, Zoho Books | Later |
| Bulk transfers | Pay many people at once, such as staff or suppliers | Prospa | Later |
| Staff spending cards | Cards for staff with spending limits | Prospa | Later |
| Savings pots | Set money aside for tax, rent or salaries | Prospa, Square | Later |
| Cheque tracking | Record cheques given and received and when they clear | Vyapar | Later |

### 9. Staff, HR and payroll (9)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| Staff records | Name, phone, role, salary and start date for each worker | Odoo | Phase 2, built |
| Sales and commission | Sales per staff member and the commission earned | Loyverse, Moniebook, Shopify POS | Phase 2, built |
| Attendance | Staff clock in and out, with hours added up | Loyverse, Square | Phase 2, built |
| Simple payroll | Monthly salary with deductions and a payslip to share | QuickBooks, Wave | Phase 2, built |
| Salary advances | Record advances and take them off the next salary | Kirgasolve idea | Phase 2, built |
| Shift rota | Plan who works which days and hours | Square | Later |
| PAYE and pension | Work out income tax and pension on salaries | Kirgasolve idea | Later |
| Leave | Track days off and leave balances | Odoo | Later |
| Staff tasks | Give staff simple to-do items and see what is done | Zoho Books | Later |

### 10. Tax and compliance (8)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| TIN and CAC number | Show the business TIN and CAC number on invoices and receipts | Kirgasolve idea | **Launch** |
| VAT settings | Turn VAT on or off, set prices with or without VAT | Zoho Books, Vyapar, Shopify POS | Phase 2, built |
| VAT summary | VAT collected on sales and paid on purchases for any period | Loyverse, Vyapar | Phase 2, built |
| Document vault | Store CAC papers, TIN, permits and levy receipts, with renewal reminders | Zoho Books, Kirgasolve idea | Phase 2, built |
| NRS e-invoicing | Send invoices to the NRS system through an accredited provider | Kirgasolve idea | Later |
| Withholding tax | Track tax deducted by big customers on invoices | Kirgasolve idea | Later |
| Levies and permits | Track state and local government levies and when they fall due | Kirgasolve idea | Later |
| Year-end pack | One download of the year’s records for the accountant or tax office | QuickBooks | Later |

### 11. Online selling and marketing (13)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| WhatsApp catalogue link | Share a link to products with photos and prices on WhatsApp status and chats | Vyapar, Catlog | **Launch** |
| Online shop page | A simple shop page with its own Kirgasolve link | Bumpa, Catlog, Vyapar, Square | Phase 2, built |
| Online orders | Orders from the shop page land in sales, with status updates sent to the buyer | Bumpa, Vyapar, Catlog | Phase 2, built |
| Online checkout | Buyers pay on the shop page by card, transfer or USSD | Bumpa, Catlog | Phase 2, waits for a payment partner |
| Discount codes and sales | Codes and time-limited sales that end by themselves | Bumpa, Catlog | Phase 2, built |
| Business card and flyers | Make a digital business card or product flyer to share | Khatabook | Phase 2, built |
| Own domain | Use the business’s own web address for the shop | Bumpa, Catlog | Later |
| Instagram import | Turn Instagram posts into products | Catlog, Bumpa | Later |
| Delivery booking | Book and compare couriers from inside an order | Catlog, Bumpa | Later |
| Abandoned carts | See buyers who did not finish checkout and remind them | Catlog | Later |
| Ads tracking and Google listing | Facebook Pixel and product listings on Google | Catlog, Square, Shopify POS | Later |
| Affiliate links | Track sales that partners send | Catlog | Later |
| Marketplace stock sync | Keep stock the same across the shop, branches and marketplaces | Bumpa, Zoho Books | Later |

### 12. Dashboard and reports (16)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| Today dashboard | Today’s sales, cash in hand, bank balance, profit, and money owed | Vyapar, Moniebook | **Launch** |
| Sales over time | Sales by day, week, month or year, compared with the last period | Bumpa, Loyverse | **Launch** |
| Best and worst sellers | Which items sell most and least | Bumpa, Kippa, Loyverse | **Launch** |
| Sales by payment and channel | Split of cash, transfer and POS, and of shop, WhatsApp and online | Bumpa, Moniebook | **Launch** |
| Sales by staff | What each staff member sold | Loyverse, Moniebook, Shopify POS | **Launch** |
| Stock report | Stock on hand, low items and a list to reorder | Vyapar, Shopify POS | **Launch** |
| Expense breakdown | Spending by category | Vyapar | **Launch** |
| Debtors and creditors | Who owes and is owed, and for how long | Vyapar, Wave | **Launch** |
| Daily WhatsApp summary | A short message to the owner each night with the day’s figures | Bumpa, Kirgasolve idea | **Launch** |
| Peak hours | Busiest hours and days | Moniebook, Loyverse | Phase 2, built |
| Profit per product | Margin on each item and category | Vyapar, Square | Phase 2, built |
| Branch comparison | Sales, stock and staff side by side for each branch | Moniebook, Shopify POS | Phase 2, built |
| Top customers | Customers ranked by spending and visits | Loyverse, Shopify POS | Phase 2, built |
| Scheduled reports | Download reports or have them sent on a set day | Zoho Books, Loyverse | Phase 2, built |
| Custom reports | Build a report from chosen fields | Zoho Books | Later |
| Ask your business | Ask questions in plain Hausa or English and get answers from the records | Zoho Books, QuickBooks | Later |

### 13. Nigerian context, special trades and finance (13)

| Feature | What it does | Seen in | Stage |
|---|---|---|---|
| Hausa and English | The whole app, receipts and messages in Hausa or English | Khatabook, Zoho Books | **Launch** |
| Light, offline-first app | Android app that runs on low-cost phones and small data, plus a web version | Loyverse, Square, Zoho Books | **Launch** |
| Naira and local formats | Naira amounts, Nigerian dates and phone numbers by default | Vyapar | **Launch** |
| Loan-ready record | A clean summary of sales and profit that supports a loan application | Square, Prospa, Kirgasolve idea | Phase 2, built |
| Learning and grant updates | Short business lessons and news of grants and programmes | Bumpa | Phase 2, built |
| More languages | Yoruba, Igbo and Pidgin | Khatabook, Zoho Books | Later |
| Voice input | Record a sale or expense by speaking, for owners who read little | Kirgasolve idea | Later |
| USSD or SMS fallback | Basic records from a feature phone | Kirgasolve idea | Later |
| Restaurant mode | Tables, kitchen tickets, dine-in and takeaway | Loyverse | Later |
| Appointments | Bookings for salons, clinics and other services | Odoo, Loyverse | Later |
| Job costing | Cost and profit per job for tailors, printers and contractors | Zoho Books | Later |
| Partner loan offers | Loans from partner lenders based on Kirgasolve records | Square, Prospa | Later |
| Business community | Owners share tips and ask questions | Bumpa | Later |

## Launch features: what the code covers today

Of the 75 launch features, the code in this repository has **74 done** and **1 partly done** (Hausa, waiting for a Hausa speaker's check). Texts switch on once the Termii key is set; see SETUP.md.

| Group | Launch feature | Built now | What is there, what is left |
|---|---|---|---|
| 1 | Phone sign-up | Done | Phone, email and 4 digit PIN at sign up. Once the Termii key is set, sign-up asks for a 6 digit code texted to the phone, and a forgotten PIN can be reset with a texted code. Codes are limited per number and per day. Without the key, sign-up works without a code. |
| 1 | Separate workspace per business | Done | Enforced in the API and by database row level security, with tests. |
| 1 | Setup wizard | Done | Business name and trade type at sign up, then a getting started guide on Home that walks the owner through business details and logo, first items, stock count, first sale, money accounts, a customer and an expense, ticking each step off as it is done. |
| 1 | Staff invites and logins | Done | The owner adds staff by phone number with a starting PIN, changes a PIN, and switches a person off. Each person logs in on their own phone. |
| 1 | Roles and permissions | Done | Owner, manager, cashier and storekeeper. The server refuses changes a role may not make and sends each role only what it may see; cashiers never see buying prices or profit. Role changes take effect at the next sync. |
| 1 | App lock | Done | PIN lock works offline. Fingerprint or face unlock can be turned on under More on phones that have a sensor. Nothing about the finger leaves the phone. |
| 1 | Multi-device sync | Done | Offline outbox with push and pull; tested with two phones on one business. |
| 1 | Cloud backup and restore | Done | Every record syncs to the server and a new phone gets it all back at login. |
| 1 | Data export | Done | Sales, items sold, expenses, customers with what they owe, debt payments and stock moves download as CSV files that open in Excel, on every plan. The product list exports too, and every report prints or saves as PDF. |
| 1 | Notifications | Done | Alerts screen with a bell on Home: finished and low stock, invoices past due or due a reminder, customers owing over 30, 60 and 90 days, changes not yet synced, and an evening reminder to send the day's summary. Phone notifications show each alert while Kirgasolve is open, and owners and managers get a morning note at 9 AM and the day's summary at 8 PM even when it is closed. Texts go out through Termii. Email alerts are phase 2. |
| 1 | Help and support | Done | Help screen with common questions in plain words, and WhatsApp and email buttons for Kirgasolve support once the support number and address are set (VITE_SUPPORT_WHATSAPP, VITE_SUPPORT_EMAIL). Short videos come later. |
| 1 | Privacy controls | Done | Consent box and plain privacy notice at sign up (the time of consent is kept), download of every record as one file, and owner deletion of the whole business with business name and PIN. The notice should be checked by a lawyer against the Nigeria Data Protection Act 2023 before launch. |
| 1 | Kirgasolve plans and limits | Done | Free, BizBasic, BizSuper and BizPremium with limits on logins, roles, products and money accounts, checked on the server. See PLANS.md. Paying in the app is phase 2. |
| 1 | Kirgasolve admin console | Done | Team console at /admin, opened with the team key: totals, sign-ups, businesses selling this week, plan counts and monthly value; search by business, owner, phone or email; set a plan and its end date; pause a business for fraud or abuse, which signs everyone on it out at once and keeps the records. |
| 2 | Quick sale screen | Done | Tap items or type an amount, see the total, choose how it was paid. |
| 2 | Sales from any channel | Done | Each sale records where it came from: shop, WhatsApp, Instagram, phone, market or other. |
| 2 | Camera barcode scan | Done | Scan with the phone camera on the sale screen and when adding an item, where the phone supports it (BizSuper and up). A shop scanner that types the code also works. |
| 2 | Product search and favourites | Done | Search by name or code. With no search, the best sellers of the last 30 days come first. |
| 2 | Split payment | Done | A sale can be paid in up to 4 parts (cash, transfer, POS), each into its own money account. |
| 2 | Part payment on a sale | Done | "Owing" sales take an amount paid now; the rest goes on the customer's account. |
| 2 | Discounts | Done | Owner and manager can give a discount on a sale. Cashiers cannot. |
| 2 | Custom item and price | Done | Sell an item not in the catalogue, and owner or manager can change a price at the counter. |
| 2 | Receipts anywhere | Done | WhatsApp, SMS and email through the phone's own apps, printing, and small 58 mm Bluetooth receipt printers from Chrome on Android. |
| 2 | Receipt branding | Done | Logo, address, phone and the owner's own thank-you note on every receipt (BizBasic and up). |
| 2 | Refunds and returns | Done | Goods come back into stock and the refund goes out as cash, transfer, POS or off the customer's balance. |
| 2 | Cancel a sale | Done | Owner or manager can cancel a sale. It stays on record, marked cancelled, and its stock comes back. |
| 2 | Notes and customer on a sale | Done | Any sale can carry a customer and a note. |
| 2 | Offline selling | Done | All selling works with no network and syncs later. |
| 3 | Invoices | Done | Branded invoices with logo, bank details, due date and terms, sent by WhatsApp or email, or printed and saved as PDF (BizSuper and up). A sent invoice is a sale on credit, so stock, debts and reports count it. |
| 3 | Quotes and proforma invoices | Done | Quotes with a "good until" date, turned into an invoice in one tap. |
| 3 | Invoice status | Done | Draft, sent, viewed, part paid, paid, overdue and cancelled. Every invoice and quote sent on WhatsApp, SMS or email carries a link to an online copy, and the first time the customer opens it the invoice shows as viewed. |
| 3 | Part payments | Done | Any number of payments against one invoice, each into its own money account. |
| 3 | Payment reminders | Done | One tap sends a reminder by WhatsApp, SMS or email through the phone's own apps. When the owner switches it on (Business details, Text messages), Kirgasolve texts the customer by itself at 9 AM on each invoice's reminder date, at most once in 3 days, within the plan's monthly texts. |
| 3 | Templates and numbering | Done | Three designs, own colour, own number prefix for invoices and quotes, default terms and days to pay. |
| 4 | Product catalogue | Done | Name, code, category, unit, cost price, selling price and a photo. The phone shrinks the photo to under 50 KB before it syncs. |
| 4 | Categories | Done | Each item can have a category, and the stock list filters by it. |
| 4 | Units and conversion | Done | An item can have a pack, such as 1 carton = 24 pieces. Buying, stock changes and selling can use whole packs, and stock shows in packs and pieces. |
| 4 | Retail and wholesale prices | Done | A wholesale price from a set quantity, used on the sale screen by itself (BizSuper and up). Prices for chosen customers are phase 2. |
| 4 | Automatic stock update | Done | Stock goes down with each sale and up with restocks, purchases from suppliers, returns and cancelled sales. |
| 4 | Low stock alerts | Done | Each item has its own level; low items show on Home and Stock. |
| 4 | Stock adjustments | Done | Restock, damaged, expired, stolen, given away, other (with a note) and count fix. |
| 4 | Stock value | Done | Value at cost and at selling price on the Stock screen. |
| 4 | Bulk import and export | Done | Download the product list as CSV, or load one from Excel. Rows match existing items by code or name (BizSuper and up). |
| 5 | Supplier records | Done | Name, phone, note and any amount already owed (BizSuper and up). |
| 5 | Purchase recording | Done | Goods bought from a supplier, by piece or pack, paid in full, in part or on credit. Stock and cost price update by themselves. |
| 5 | Supplier balances | Done | What is owed to each supplier and in total, with payments and history. |
| 6 | Cash book | Done | Day by day money in and out for each account or all accounts, with opening and closing balance. |
| 6 | Expenses | Done | Ready categories including rent, transport, fuel or generator, electricity and salary. |
| 6 | Other income | Done | Recorded from the Money screen and counted in profit. |
| 6 | Receipt photo | Done | Take or pick a photo of the receipt when recording an expense. The phone shrinks it to about 100 KB before it syncs. |
| 6 | Debt book | Done | Who owes the business, person by person, and what the business owes each supplier. |
| 6 | Money accounts | Done | Cash, Bank and POS made at sign up; add more with an opening balance. Sales, debt payments and expenses can pick the account. |
| 6 | Moves between accounts | Done |  |
| 6 | Owner money | Done | Money put in and taken out by the owner. |
| 6 | Profit and loss | Done | Today, this week, this month and any single day, compared with the period before. The whole year and any dates come with BizSuper. |
| 6 | Full ledger behind the scenes | Done | Double entry built from every record on the phone, tested to balance. |
| 7 | Customer records | Done | Name, phone, address, email and notes. On Android, customers can be added from the phone's contacts. |
| 7 | Purchase history | Done | Each customer shows their sales and payments. |
| 7 | Credit sales | Done | Sell on credit and track each customer's balance. |
| 7 | Customer statement | Done | Statement for any period with opening balance, every sale and payment and the running balance, to print, save as PDF or send on WhatsApp (BizBasic and up). |
| 8 | Payment method on every sale | Done | Cash, transfer, POS, USSD, split and owing. USSD money counts in the bank account. |
| 10 | TIN and CAC number | Done | Saved in Business details and printed on invoices, quotes and statements. |
| 11 | WhatsApp catalogue link | Done | The owner turns on a public page at bizsolve.vercel.app/shop/their-name, shares it on WhatsApp, and buyers pick items and send the order on WhatsApp. Buying prices and stock counts stay private. Free on every plan. |
| 12 | Today dashboard | Done | Today's sales, profit, cash, transfer and POS, money owed, and money in all accounts. |
| 12 | Sales over time | Done | A bar chart by hour, day or month for every period, with the change from the period before. |
| 12 | Best and worst sellers | Done | Best sellers with the profit on each, and slow sellers: items on the shelf that sold least or nothing. |
| 12 | Sales by payment and channel | Done | Reports show sales by payment and by where they came from. |
| 12 | Sales by staff | Done | Sales, number of sales and profit for each staff member in any period (BizSuper). |
| 12 | Stock report | Done | Stock on hand, low items, stock value, and a list of items to buy that can be shared on WhatsApp. |
| 12 | Expense breakdown | Done | Reports show expenses by type for the period. |
| 12 | Debtors and creditors | Done | What each customer owes and for how many days, grouped by age (up to 30, 31 to 60, 61 to 90, over 90 days), and what the business owes each supplier. |
| 12 | Daily WhatsApp summary | Done | One tap on the Reports screen sends the day's figures on WhatsApp (BizBasic). Every evening at 8 PM the owner gets the summary by itself as a phone notification, and by text if switched on. Sending it on WhatsApp without a tap needs the WhatsApp Business API, which is later. |
| 13 | Hausa and English | Partly done | Pick English or Hausa when signing up or under More, Language. Every screen a business uses is in Hausa: opening the app, Today, selling, stock, the debt book, expenses, receipts, money, reports, invoices, suppliers, staff, alerts, the catalogue, help and settings. Messages sent to customers, the privacy notice and the Kirgasolve team console stay in English for now, and a Hausa speaker should check the wording. |
| 13 | Light, offline-first app | Done | Installable web app, about 123 KB to download, works offline on phones and the web, with a phone layout and a wider web layout. A Play Store package is on hold: the focus is the web app and the phone view. |
| 13 | Naira and local formats | Done | Naira amounts in kobo, Nigerian dates and +234 phone numbers. |

Sign up note: the list asks for a one-time SMS code at sign up. Phone number, email and a 4 digit PIN already work, so the code will be added at sign up and for PIN reset, and the PIN stays the daily login.

## Launch build order

Each step builds on the one before. The first build (version 0.1) is the base for all of them.

1. **Accounts and staff:** one-time SMS code, setup wizard with logo and address, staff invites, roles and permissions (owner, manager, cashier, storekeeper), fingerprint lock, privacy controls.
2. **Ledger first:** the double entry ledger behind the scenes, so cash book, money accounts and every report add up from day one.
3. **Selling:** split payment, discounts, price change at the counter, refunds and returns, cancel a sale, sale channel, customer and note on any sale, best sellers grid, camera barcode scan, USSD as a payment method.
4. **Stock and suppliers:** categories, photo and product code, carton to piece units, wholesale prices, more adjustment reasons, stock value at selling price, suppliers, purchases, supplier balances, Excel import and export.
5. **Money:** money accounts, moves between accounts, owner money, other income, cash book, receipt photo on expenses.
6. **Invoices and customers:** invoices, quotes, invoice status, part payments, reminders, templates and numbering, TIN and CAC on documents, receipt branding, customer address and notes, contacts import, customer statement PDF.
7. **Reports and alerts:** year view and comparison, worst sellers, sales by channel and staff, reorder list, expense breakdown, creditors and how long debts are, daily WhatsApp summary, notifications, data export.
8. **Kirgasolve platform:** plans and limits, admin console, help and support, Hausa. The Play Store package is on hold.

## Sources

Feature pages and app listings read on 19 December 2026: Bumpa, Kippa, Catlog, Moniebook by Moniepoint, Prospa, Paystack, Zoho Books, Loyverse, Vyapar, Khatabook, Square for Retail, Shopify POS, QuickBooks Online, Wave, Odoo, and the NRS e-invoicing rollout.
