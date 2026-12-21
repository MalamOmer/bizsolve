# Kirgasolve design system

Source of truth for restyling the Kirgasolve app (phone app and web version at bizsolve.vercel.app).
Mockups: https://claude.ai/artifact/Aea2aQZ6DR13KbBQKjWvJZ (22 phone screens, 12 web screens, design system page, components).

## Principles

1. One job per screen. The main action is a single green button at the bottom on phones, top right on web.
2. Money is big and clear. Amounts use Plus Jakarta Sans ExtraBold; everything else uses the phone's own font.
3. Calm colour. Green means money in and "done". Amber means "look at this soon". Red means late or out. No other colours.
4. Works on a cheap Android phone: no shadows, no heavy images, one web font (cached), 44 px touch targets, works offline.
5. Plain words in English and Hausa. Say "They owe you", not "Accounts receivable".
6. Each role sees only what it needs. Cashiers never see cost or profit.

## Colour tokens

| Token | Hex | Use |
|---|---|---|
| green | #0B6E4F | Primary buttons, active nav, hero cards, links |
| green-deep | #08523B | Hover, text on mint, chips on hero |
| mint | #E3F1EA | Active nav pill, OK chips, icon tiles |
| amber | #F4A300 | Shapes only (logo tick, alert dot). Never text |
| amber-soft | #FDF1D6 | Low stock, due soon background; text #7A4F00 |
| red | #C0392B | Destructive actions |
| red-soft | #FBEAE8 | Overdue, out of stock background; text #A1301F |
| ink | #14231C | Main text |
| ink-2 | #3E4C45 | Secondary text, icons |
| muted | #55665D | Captions, labels |
| line | #E5E9E6 | Card borders, dividers |
| input-line | #D3DAD6 | Input and secondary button borders |
| paper | #F7F8F5 | App background |
| white | #FFFFFF | Cards |
| cream | #FFF8EC | Welcome screen and receipt only |
| on-green | #CFE8DC | Secondary text on green; divider on green #2B8467 |

## Type

- Headings and money: Plus Jakarta Sans 700 or 800.
- Body: Roboto (system font on Android); fall back to system-ui.
- Receipt: Roboto Mono.

| Style | Phone | Web |
|---|---|---|
| Hero money | 34/800 | 40/800 |
| Page title | 22/700 | 28/700 |
| Section title | 17/700 | 18/700 |
| Stat money | 22 to 30/800 | 26/800 |
| Body | 15/400 | 14 to 15/400 |
| Caption | 13/400 muted | 13/400 muted |
| Chip | 12/500 | 12/500 |

## Spacing and shape

- 4 px grid. Screen padding 16 on phone, 28 by 32 on web. Gaps between blocks 14 to 16 on phone, 20 on web.
- Radius: 8 chips, 10 to 12 inputs and small buttons, 14 main buttons, 16 cards, 20 hero cards, full pills.
- Touch targets at least 44 px. Main button 52 px high, full width on phone.
- No shadows. Cards are white with a 1 px #E5E9E6 border.

## Components

- Primary button: green fill, white 600 text, radius 14, height 52 (phone) or 44 (web).
- Secondary button: white, 1 px #D3DAD6 border, ink text.
- Input: height 44, radius 12, 1 px #D3DAD6 border; phone field has a +234 prefix.
- Status chip: 12/500, radius 8. ok = mint/#08523B, low = amber-soft/#7A4F00, bad = red-soft/#A1301F, mute = #F1F3F1/#3E4C45.
- List row: 36 to 40 px icon tile or initials circle, title 15, caption 13, amount right aligned.
- Stat card: caption, big money, one line of context (green if good, red if bad).
- Hero card: green background, big money, three small figures under a #2B8467 divider.
- Segment control: #EEF0EE track, white selected pill.
- Locked feature: faded preview, amber lock tile, "X is on <Plan>", what it adds, price, "See plans". Always name the plan that opens it.
- Empty state: 96 px mint tile with icon, one-line title, one or two sentences on how it fills up, one action.
- Tables (web): white, radius 16, header row 12/500 uppercase muted on #FAFBF9, 12 by 16 cell padding, totals in tfoot.
- Icons: 24 px grid, 1.8 stroke, round caps (list in Ic component in the mockup).

## Navigation

- Phone: bottom bar, 5 tabs: Today, Sell, Stock, Debts, More. Active tab is green with a mint pill. Everything else lives under More (Expenses, Money, Reports, Invoices, Suppliers, Staff, settings, Your plan).
- Web (768 px and wider, so tablets, laptops and desktops): left sidebar, 248 px wide from 1100 px and 216 px below that, with logo, shop switcher, Daily group (Today, Sell, Products and stock, Customers and debts, Expenses), Business group (Money, Reports, Invoices, Suppliers, Staff, Settings), sync status and plan card.
- Below 768 px the app uses the phone layout and bottom bar. Today and Sell switch to two columns from 1024 px.
- Web page grid: every page is one column up to 1200 px wide, centred beside the sidebar, with 40 px side padding (24 px below 1100 px) and 20 px between blocks. Headers, stats, cards and lists share the same edges. Forms and the Alerts page keep a 720 px column on the same left edge. Main buttons are as wide as their words. Reports flows its cards into two columns from 1180 px. Pages the sidebar opens have no back button on web.
- Sign in on a computer (900 px and wider): what the app does on the left, the sign-up or log-in form on the right. The PIN lock also takes the keyboard's number keys.

## Roles

| Area | Owner, manager | Cashier | Storekeeper |
|---|---|---|---|
| Sell and receipts | Yes | Yes | No |
| Discounts | Yes | Up to a set limit | No |
| Debts and payments | Yes | Record and take payment | No |
| Stock | Yes | See only | Add and count |
| Cost price and profit | Yes | Hidden | Hidden |
| Money, reports, staff, settings | Yes | No | No |

Cashier Today shows their own sales, cash in drawer and transfers, with no profit.

## Plans shown in the app

Free (₦0, 1 login, 50 products), BizBasic (₦3,000, 2 logins, 500 products), BizSuper (₦5,000, 5 logins, 2,000 products), BizPremium (₦10,000, 10 logins, no limit). Plans are changed by the team for now; the app says so and offers WhatsApp.

## Screen list

Phone: Sign up, PIN login, Today, Sell, Checkout (split payment and discount), Receipt, Products, Product detail, Debt book, Customer, Expenses, Money and cash book, Reports and P&L, Invoices, Suppliers, Staff and roles, More, Your plan, Cashier Today, Locked feature, First day, Empty debt book.

Web: Sign in, Today, Sell (product grid and cart), Products and stock, Customers and debts, Expenses, Money, Reports, Invoices and quotes, Suppliers and purchases, Staff and roles, Settings and Your plan.

## Calmer dashboard (Dec 21)

Malam found the Today screen noisy. Changes, taking the feel of Odoo's public pages (white space, few colours, flat cards) without copying anything:

- One white summary card replaces the solid green block: sales today in ink, the change in plain words, how you were paid as a thin bar, then Profit, Sales, Spent and Money you have now in one row.
- The setup guide shows only the next step; the full list folds away under "See all steps".
- Items that need attention use a small coloured dot, not coloured icon tiles.
- Week bars are grey, with today in green.
- Phone quick actions are plain round icons. On phone the order is summary, actions, setup, attention, recent sales.
- Across the app: stock counts and tags are grey unless low or empty, stat boxes inside cards are flat, section headings are a little smaller.
