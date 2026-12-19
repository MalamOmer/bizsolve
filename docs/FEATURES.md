# Bizsolve feature list

Bizsolve is one simple app that runs the money, stock and paperwork of a small Nigerian business: a provision shop, pharmacy (patent medicine store), boutique, phone accessories shop, restaurant, salon, building materials store, farm produce trader or market stall.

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

## How to read the release marks

| Mark | Meaning |
|---|---|
| **v1** | In the first release (built in this repository) |
| **v2** | Next release, about three to six months after launch |
| **Later** | On the roadmap once v2 has paying users |

## The full list of solutions

### 1. Workspaces and accounts

| Solution | What the owner gets | Release |
|---|---|---|
| Own business workspace | Sign up once and get a private workspace with its own dashboard, data and settings | **v1** |
| Phone number and PIN sign in | Log in with phone number and a 4 digit PIN like a POS or ATM PIN; email is collected at sign up for receipts, reports and account help | **v1** |
| Offline PIN lock | The app opens with the PIN even with no network | **v1** |
| Business profile | Name, type, address, logo and phone shown on receipts and invoices | **v1** (name, type), **v2** (logo, address) |
| Staff accounts and roles | Owner, manager and sales staff. Staff can sell but cannot see profit, delete sales or change prices | **v2** |
| Activity log | See who sold, edited or deleted what, and when | **v2** |
| One login, several businesses | An owner with two businesses switches between them without logging out | **Later** |
| Branches | Several shops under one business, each with its own stock and sales | **Later** |
| Phone OTP by SMS | One time code for sign up and PIN reset | **v2** |

### 2. Selling and receipts

| Solution | What the owner gets | Release |
|---|---|---|
| Record a sale | Tap items or type a quick amount, choose cash, transfer, POS or owing | **v1** |
| Receipts | Numbered receipt shared on WhatsApp or SMS, or printed | **v1** |
| Discounts and price changes at the counter | Give a discount with a reason, logged | **v2** |
| Returns and refunds | Take back goods, put them back in stock, refund or credit the customer | **v2** |
| Bluetooth receipt printer | Print on the cheap 58mm thermal printers common in shops | **v2** |
| Barcode scanning | Scan items with the phone camera to sell or restock | **v2** |
| Wholesale and retail prices | Different prices by customer type or quantity | **v2** |
| Sell by weight or measure | Kg, litre, yard, mudu, paint bucket | **v1** (units), **v2** (price per measure) |
| Held sales | Park a sale while the customer goes to get money | **Later** |

### 3. Payments

| Solution | What the owner gets | Release |
|---|---|---|
| Record payment method | Cash, transfer, POS and owing tracked separately | **v1** |
| Cash count at close of day | Count the cash and match it to recorded sales | **v2** |
| Payment links | Send a customer a link to pay by card or transfer (Paystack, Flutterwave or similar) | **v2** |
| Dedicated virtual account | A bank account number for the business; incoming transfers match to sales by themselves | **Later** |
| POS terminal link | Card payments on the shop's POS terminal flow into Bizsolve (Moniepoint, OPay and similar, where they allow it) | **Later** |
| USSD and QR payments | For customers without smartphones or data | **Later** |
| Transfer alert matching | Match bank alerts to sales to catch fake transfer screenshots | **Later** |

### 4. Stock and purchasing

| Solution | What the owner gets | Release |
|---|---|---|
| Item list with cost and selling price | Know the profit on every item | **v1** |
| Stock levels | Stock goes down when you sell and up when you restock | **v1** |
| Low stock warning | See what is running low before it finishes | **v1** |
| Damage, loss and count fix | Record spoilt, stolen or miscounted stock | **v1** |
| Stock value | What your stock is worth at cost | **v1** |
| Suppliers | Supplier list with phone numbers and what you bought from each | **v2** |
| Purchases and goods received | Record what came in from which supplier at what price | **v2** |
| What I owe suppliers | Track supplier credit and part payments | **v2** |
| Expiry dates and batches | Warnings before drugs, food and cosmetics expire (important for pharmacies) | **v2** |
| Item variants | Sizes and colours for fashion, models for phones | **v2** |
| Reorder suggestions | "Order 3 cartons of Indomie, you sell 2 a week" | **Later** |
| Stock transfer between branches | Move goods from one shop to another | **Later** |
| Bulk import | Upload an item list from Excel or a photo of a price list | **Later** |

### 5. Customers, debts and marketing

| Solution | What the owner gets | Release |
|---|---|---|
| Customer list | Names and phone numbers | **v1** |
| Who owes me | Credit sales, part payments and balance for each customer | **v1** |
| WhatsApp debt reminder | Polite reminder message with the balance | **v1** |
| Credit limits | Stop selling on credit once a customer owes too much | **v2** |
| SMS reminders | For customers without WhatsApp | **v2** |
| Customer history | What each customer buys and how often | **v2** |
| Broadcast messages | Tell customers about new stock or prices on WhatsApp | **Later** |
| Loyalty points | Reward regular customers | **Later** |
| Online catalogue | A product page to share on WhatsApp status and Instagram | **Later** |

### 6. Orders, bookings and delivery

| Solution | What the owner gets | Release |
|---|---|---|
| Customer orders | Take an order now, deliver and collect payment later | **v2** |
| Delivery tracking | Who is delivering, to where, paid or not | **Later** |
| Appointments | Bookings for salons, tailors, repair shops and clinics | **Later** |
| Job cards | Track repairs and tailoring jobs from drop off to pick up | **Later** |
| Restaurant orders | Tables, kitchen orders and takeaway | **Later** |

### 7. Expenses, bookkeeping and accounts

| Solution | What the owner gets | Release |
|---|---|---|
| Expenses | Rent, fuel, generator, transport, salary, levies and more | **v1** |
| Profit report | Sales, cost of goods sold, expenses and profit for today, this week, this month | **v1** |
| Money received by method | Cash, transfer, POS and credit given | **v1** |
| Best sellers | Top items by sales | **v1** |
| Custom date range and comparisons | "This month against last month" | **v2** |
| Owner drawings | Money the owner takes out for personal use, kept apart from expenses | **v2** |
| Bank and cash accounts | Balances for cash box, bank and mobile money | **v2** |
| Bank reconciliation | Match bank statements to recorded sales and expenses | **Later** |
| Profit and loss and balance sheet | Simple statements for banks, investors and tax | **Later** |
| Export to Excel and PDF | Send records to an accountant | **v2** |
| Accountant access | Give an accountant read only access to the workspace | **Later** |
| Budgets | Set a monthly limit for expense categories | **Later** |

### 8. Invoices and quotations

| Solution | What the owner gets | Release |
|---|---|---|
| Invoices | Professional invoice as PDF with the business logo, shared on WhatsApp | **v2** |
| Quotations (proforma) | Quote that turns into an invoice when accepted | **v2** |
| Part payments on invoices | Track deposits and balances | **v2** |
| Recurring invoices | Monthly invoices for regular clients | **Later** |

### 9. Staff and payroll

| Solution | What the owner gets | Release |
|---|---|---|
| Staff list | Names, roles, pay and start date | **v2** |
| Salary and advances | Record pay, advances and deductions, and see what is still owed | **v2** |
| Attendance | Simple clock in and out on the shop phone | **Later** |
| Payslips | Payslip on WhatsApp or PDF | **Later** |
| Statutory deductions | PAYE, pension and NHF worked out under current Nigerian rules, for businesses that need them | **Later** |
| Staff sales targets | Sales by staff member | **Later** |

### 10. Tax and compliance

| Solution | What the owner gets | Release |
|---|---|---|
| VAT on sales | Turn VAT on or off, set the rate, show it on receipts and invoices | **v2** |
| Tax summary | VAT collected, VAT paid and a simple yearly turnover and profit summary for filing | **Later** |
| Small business exemption check | Shows whether turnover is under the current small company threshold | **Later** |
| TIN and tax filing reminders | Store the TIN and remind before filing dates | **Later** |
| CAC registration guide | Step by step help to register a business name or company with the Corporate Affairs Commission | **Later** |
| CAC annual returns reminder | Reminders before the annual return is due | **Later** |
| Licences and permits | Track NAFDAC, PCN, state and local government permits and their renewal dates | **Later** |
| Levies and receipts | Keep receipts for market, state and local government levies | **v1** (as expenses), **Later** (document store) |

Tax rules in Nigeria changed with the 2025 tax reform laws. Rates and thresholds must be checked against the current rules from the tax authority before any tax feature ships.

### 11. Finance, loans and growth

| Solution | What the owner gets | Release |
|---|---|---|
| Business health score | Simple score from sales, profit and debt trends | **Later** |
| Loan ready report | Clean sales and profit history to take to a bank, microfinance bank or cooperative | **Later** |
| Lender marketplace | Apply to partner lenders using Bizsolve records, with the owner's consent | **Later** |
| Ajo and cooperative contributions | Track contributions and payouts | **Later** |
| Savings goals | Put aside money for rent or new stock | **Later** |
| Insurance | Simple stock and shop insurance from partners | **Later** |
| Plain advice | "Your profit dropped because transport costs doubled this month" | **Later** |

### 12. Platform, safety and support

| Solution | What the owner gets | Release |
|---|---|---|
| Works offline | Sell, restock and record with no network | **v1** |
| Cloud backup and sync | A lost phone does not mean lost records; several phones share one workspace | **v1** |
| Data kept apart per business | Every record belongs to one business; no business can see another's data | **v1** |
| Installs from a link | Progressive Web App, no Play Store needed | **v1** |
| Play Store app | Same app wrapped for the Play Store | **v2** |
| Local languages | Hausa, Pidgin, Yoruba and Igbo, with voice prompts on key screens | **v2** |
| In app help and WhatsApp support | Short videos and a support line | **v2** |
| Data export and delete | The owner can download or delete all their data (NDPA 2023) | **v2** |
| Desktop view | Bigger reports on a laptop for owners who have one | **Later** |
| Open API | For accountants, banks and partners, with the owner's consent | **Later** |

## Version 1 at a glance

Sign up and PIN, record a sale, receipts, stock, low stock warnings, expenses, customers and debts, WhatsApp reminders, dashboard, profit reports, offline use and sync, each business in its own workspace.

## What we leave out on purpose

- Full double entry accounting with charts of accounts and journals until an owner or accountant needs it. The owner sees money in, money out and profit.
- Anything that needs the network to record a sale.
- Features that need a bank or regulator partnership (virtual accounts, lending, insurance) until those partners are signed.
