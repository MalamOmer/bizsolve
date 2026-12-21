# Kirgasolve brand guide

![Kirgasolve logo: full colour, reverse on green, one colour, and the app icon at several sizes](../brand/kirgasolve-brand-sheet.png)

Kirgasolve's logo is a lowercase k with an amber counting bead, on Naira Green, beside the wordmark "kirgasolve". Kirga is Hausa for count: the app helps a shop owner count sales, stock, money and debts, and the bead says that in one shape. Colours, fonts and spacing are the ones the app already uses, so only the name and the mark are new.

## Logo

| Part | What it is | Use it for |
|---|---|---|
| Mark | White k with an amber bead on a green rounded square | App icon, browser tab, home screen, profile pictures, small spaces |
| Wordmark | "kirgasolve" in Plus Jakarta Sans ExtraBold, "kirga" in Ink, "solve" in Naira Green | Headers, documents, anywhere the mark is already nearby |
| Lockup | Mark on the left, wordmark on the right | Sign in screen, web sidebar, website, flyers, slides |

### Versions

| Version | Colours | Use on |
|---|---|---|
| Full colour | Green tile, white k, amber bead; Ink and green words | White, Paper (#F7F8F5) or Cream backgrounds |
| Reverse | Deep green tile, white k, amber bead; white and amber words | Naira Green or other dark backgrounds |
| One colour | Ink tile, white k and bead; Ink words | Black and white printing, receipt printers, stamps |
| App icon | Full bleed green square with the k and bead centred | Android and iPhone home screens; the phone rounds the corners itself |

### Space and size

- Leave clear space around the logo at least as wide as the k's upright stroke (about one ninth of the tile).
- Smallest sizes: the mark at 16 px (browser tab), the lockup at 96 px wide on screen or 25 mm wide in print. Below that, use the mark alone.
- On a photo, put the logo on a calm part of the picture, or use the reverse version on a solid green panel.

### Do not

- Change the colours or swap the bead for another colour.
- Stretch, squash, rotate, outline or add a shadow to the logo.
- Retype the wordmark in another font, or write it with a capital K inside the logo.
- Separate the bead from the k, or move it.
- Put the full colour logo on Naira Green; use the reverse version there.

## Name

- In sentences, write Kirgasolve as one word with a capital K: "Kirgasolve keeps your records on your phone."
- The all lowercase "kirgasolve" appears only inside the logo.
- Never "Kirga Solve" or "KirgaSolve". In Hausa text the name stays the same.
- Plan names stay as they are: Free, BizBasic, BizSuper, BizPremium.

## Colours

Green means money in and done, amber means look at this soon, red means late or out.

| Name | Hex | Where it goes |
|---|---|---|
| Naira Green | `#0B6E4F` | Logo tile, main buttons, links, active menu, hero cards |
| Deep Green | `#08523B` | Reverse logo tile, hover, text on Mint |
| Sunrise Amber | `#F4A300` | The bead, alert dots, ticks. Shapes only, never text |
| Ink | `#14231C` | "kirga" in the wordmark, main text |
| Mint | `#E3F1EA` | Soft panels, active menu pill, icon tiles |
| Paper | `#F7F8F5` | App background |
| Cream | `#FFF8EC` | Welcome screen and receipts |
| Amber Soft | `#FDF1D6` | Low stock and due soon, with text `#7A4F00` |
| Red | `#C0392B` | Delete and cancel actions |
| Red Soft | `#FBEAE8` | Overdue and out of stock, with text `#A1301F` |

## Type

| Font | Weight | Use |
|---|---|---|
| Plus Jakarta Sans | ExtraBold 800 | Wordmark, money amounts, big numbers |
| Plus Jakarta Sans | Bold 700 | Page and section titles |
| Roboto (the phone's own font) | Regular 400, Medium 500 | Body text, buttons, labels |
| Roboto Mono | Regular 400 | Printed and shared receipts |

The app loads only Plus Jakarta Sans and uses the phone's own font for the rest, so it stays light on cheap phones. The wordmark letters in the logo files are shapes, so the logo looks the same without the font.

## Voice

Kirgasolve talks like a trusted shop assistant who is good with numbers: short, plain and respectful, in English or Hausa.

| Say | Not |
|---|---|
| They owe you ₦12,500 | Accounts receivable: ₦12,500 |
| 3 items are running low | Inventory threshold alert triggered |
| Saved. Your records are safe on this phone | Transaction committed successfully! |
| Musa paid ₦5,000. He still owes ₦2,000 | Payment posted to customer ledger |

- Use the words a shop owner uses: sell, stock, money, owe, profit.
- One idea per sentence. Numbers first when the number is the news.
- Warm, never loud: no hype words, no exclamation marks in the app.
- Hausa is written for people who read it every day, not translated word for word. A native speaker checks it before launch.

## Where the brand shows

| Place | What shows | File |
|---|---|---|
| Browser tab and bookmarks | Mark | `apps/web/public/favicon.svg`, `favicon-32.png` |
| Phone home screen | Mark, and a full bleed icon Android can mask | `icon-192.png`, `icon-512.png`, `icon-maskable-192.png`, `icon-maskable-512.png` |
| iPhone home screen | Full bleed icon | `apple-touch-icon.png` (180 px) |
| Opening screen from the home screen | App icon on Paper, name underneath (built by the phone from the manifest) | `vite.config.ts` |
| Sign in, lock screen and web sidebar | Full colour lockup | `logo.svg` |
| Online invoices and the shop catalogue | The shop's own logo first; "Made with Kirgasolve" with the small mark at the foot | `favicon.svg` |
| Phone notifications | App icon | `icon-192.png` |

## Logo files

All files are in the [brand](../brand) folder.

| File | What it is |
|---|---|
| `kirgasolve-logo.svg` / `-1600.png` | Full colour lockup |
| `kirgasolve-logo-reverse.svg`, `kirgasolve-logo-reverse-on-green.svg` / `-1600.png` | Reverse lockup for dark backgrounds |
| `kirgasolve-logo-mono.svg` / `-1600.png` | One colour lockup |
| `kirgasolve-mark.svg` / `-512.png`, `-reverse.svg`, `-mono.svg` | Mark alone |
| `kirgasolve-wordmark.svg` | Wordmark alone |
| `app-icon.svg` / `-512.png` | Full bleed app icon |
| `kirgasolve-brand-sheet.png` | One picture of all of the above |

## Regenerating the files

The logo is drawn in code in `brand/source`, so every size comes from one source:

```
mkdir brand-tools && cd brand-tools
npm init -y && npm install opentype.js @fontsource/plus-jakarta-sans @resvg/resvg-js
cp ../brand/source/*.mjs . && node final.mjs ../brand ../apps/web/public
```
