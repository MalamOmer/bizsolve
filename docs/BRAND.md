# Bizsolve brand identity

![Brand sheet](../brand/bizsolve-brand-sheet.png)

## The idea

**Bizsolve: your shop, sorted.**

The mark is a shop receipt with a tick. The receipt stands for the records a business keeps every day. The tick says the work is done and the numbers are right. It reads clearly at small sizes, on a cracked phone screen or printed on a black and white flyer.

The name is written in lowercase in the logo, **biz** in ink and **solve** in green, so the two parts of the name are easy to read. In sentences, write it as **Bizsolve**, one word, capital B.

## Personality

| We are | We are not |
|---|---|
| Plain spoken, like a trusted shop assistant | Corporate or full of finance jargon |
| Warm and respectful to the market woman and the pharmacist alike | Childish or cartoonish |
| Confident about money | Flashy or get rich quick |
| Nigerian in tone and examples | A foreign app translated badly |

Sample lines: "Your shop, sorted." "Know your profit every day." "Who owes you? Bizsolve remembers." "Works even when network no dey."

## Colours

| Name | Hex | Use |
|---|---|---|
| Naira Green | `#0B6E4F` | Main colour, buttons, app bar, the word "solve" |
| Deep Green | `#08523B` | Pressed buttons, the mark on green backgrounds |
| Sunrise Amber | `#F4A300` | The tick, highlights, warnings that need attention |
| Ink | `#14231C` | Text, the word "biz" |
| Cream | `#FFF8EC` | Page backgrounds |
| Mint | `#E3F1EA` | Soft fills, selected options |
| Alert Red | `#C0392B` | Losses and errors only |

Green on cream and ink on cream both pass WCAG AA contrast for text. Do not put amber text on cream or white, it is hard to read; use amber for shapes and fills.

## Type

| Use | Typeface |
|---|---|
| Logo, headings on marketing materials | **Plus Jakarta Sans ExtraBold** (free, Open Font License, on Google Fonts) |
| Body text on marketing materials | Plus Jakarta Sans Regular or Medium |
| Inside the app | The phone's own system font (Roboto on Android). No font downloads, which saves data. |

## Logo files

| File | Use |
|---|---|
| `bizsolve-logo.svg` / `bizsolve-logo-1600.png` | Main logo on light backgrounds |
| `bizsolve-logo-reverse.svg` / `bizsolve-logo-reverse-1600.png` | On Naira Green backgrounds |
| `bizsolve-logo-mono.svg` / `bizsolve-logo-mono-1600.png` | One colour printing, stamps, receipts |
| `bizsolve-mark.svg` / `bizsolve-mark-512.png` | Square mark for social media profile pictures and favicons |
| `app-icon.svg` / `app-icon-512.png` | Android home screen icon (full bleed, safe for round masks) |
| `bizsolve-brand-sheet.png` | One page summary to share with designers |

The wordmark letters are converted to shapes, so the logo looks the same on every device without the font installed.

## Using the logo

- Leave clear space around the logo at least the height of the letter "b" on every side.
- Smallest size: 24 px tall on screens, 10 mm wide in print. Below that, use the mark alone.
- Do not stretch, rotate, recolour, add shadows or outline the logo.
- Do not put the main logo on busy photos. Use the reverse logo on a green panel instead.
- Do not change the tick to another symbol or colour.

## Regenerating the files

The logo is drawn in code in `source/make-brand.mjs`, so it can be changed and rebuilt:

```
mkdir brand-tools && cd brand-tools
npm init -y && npm install opentype.js @fontsource/plus-jakarta-sans @resvg/resvg-js
cp ../brand/source/make-brand.mjs . && node make-brand.mjs ../brand ../apps/web/public
```
