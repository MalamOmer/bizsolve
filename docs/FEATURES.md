# Bizsolve feature list

Bizsolve is one simple app that runs the money and stock side of a small Nigerian business: a provision shop, pharmacy (patent medicine store), boutique, phone accessories shop, restaurant, salon, building materials store or market stall.

## Who we are building for

- The owner runs the business alone or with one to five staff.
- Many owners keep records in an exercise book, or not at all. Some read English with difficulty.
- The phone is a low-cost Android with 1 to 2 GB of RAM, small storage and a cracked screen.
- Data is expensive and the network drops often. Light goes off, so the phone may be on a power bank.
- Customers pay by cash, bank transfer and POS. Credit ("bashi", "I go pay you later") is common and is where most money is lost.

## Design rules

1. **Offline first.** Every feature works with no network. Data syncs quietly when the network comes back.
2. **Low data.** The app is a small download, uses no web fonts and sends only changed records.
3. **Big, clear and few.** Large buttons, large numbers, icons with words, at most one main action per screen.
4. **Naira everywhere.** Amounts show as ₦12,500. Money is stored in kobo so totals never drift.
5. **Speak the user's language.** English first, then Hausa, Pidgin, Yoruba and Igbo.
6. **Forgiving.** Every entry can be edited or reversed, and nothing is lost when the phone dies mid sale.

## Version 1 (build now)

| Tool | What the owner can do |
|---|---|
| **Sign up and PIN** | Register with phone number, business name, business type and a 4 digit PIN. Unlock the app with the PIN. |
| **Record a sale** | Tap items (or type an amount for a quick sale), set quantity, choose Cash, Transfer, POS or Credit. Stock goes down by itself. |
| **Receipts** | Every sale gets a numbered receipt. Share it on WhatsApp or SMS as text, or print it. |
| **Stock (inventory)** | Add items with cost price, selling price and quantity. Restock, adjust for damage or loss, and see low stock warnings. |
| **Expenses** | Record money spent (rent, fuel, generator, transport, salary, levies) with simple categories. |
| **Customers and debts** | Keep a "who owes me" book. Credit sales add to a customer's balance and part payments reduce it. Send a polite WhatsApp reminder. |
| **Dashboard** | Today at a glance: sales, profit, money owed to you, cash in hand by payment type, items running low. |
| **Simple reports** | Sales, cost of goods sold, expenses and profit for today, this week and this month. Best selling items. |
| **Sync and backup** | Works offline, syncs to the cloud when online, so a lost or broken phone does not mean lost records. |

## Version 2 (next)

| Tool | What it adds |
|---|---|
| **Invoices and quotations** | Professional invoice or quote as a shareable PDF, with part payment tracking. |
| **Suppliers and what you owe** | A "who I owe" book for suppliers, with restock purchases on credit. |
| **Staff accounts** | Owner and staff roles. Staff can sell but cannot see profit, delete sales or change prices. |
| **Staff pay** | Record salaries and advances. |
| **Bluetooth receipt printer** | Print on the cheap 58mm thermal printers common in shops. |
| **Barcode scanning** | Scan items with the phone camera to sell or restock faster. |
| **Local languages** | Hausa, Pidgin, Yoruba and Igbo interfaces, with voice prompts for key screens. |
| **SMS reminders** | Debt reminders by SMS for customers without WhatsApp. |
| **Cash count** | Close the day by counting cash and matching it to recorded sales. |

## Later

| Tool | What it adds |
|---|---|
| **More than one shop** | Branches with their own stock under one owner. |
| **Online payments** | Payment links and virtual accounts so transfers are matched to sales automatically. |
| **Tax helper** | VAT and simple tax summaries in line with current Nigerian rules. |
| **Loan readiness** | A clean sales history report an owner can take to a bank, cooperative or microfinance lender. |
| **Simple online store** | A product list page the owner can share on WhatsApp status. |
| **Insights** | Plain advice such as "Indomie sells most on Fridays, restock on Thursday". |

## What we leave out on purpose

- Full double entry accounting, charts of accounts and journals. The owner sees money in, money out and profit.
- Payroll tax, multi currency and complex permissions.
- Anything that needs the network to record a sale.
