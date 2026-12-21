// Writes the chosen Kirgasolve brand files (option B, k and counting bead).
// Run from a folder with opentype.js, @resvg/resvg-js and @fontsource/plus-jakarta-sans installed:
//   node final.mjs <brand folder> [web public folder]
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync, mkdirSync } from 'node:fs';
import { marks, themes, lockup, wordmark, markSvg, appIcon, C } from './marks.mjs';
const [brand, pub] = process.argv.slice(2);
mkdirSync(brand, { recursive: true }); if (pub) mkdirSync(pub, { recursive: true });
const png = (svg, w, file) => writeFileSync(file, new Resvg(svg, { fitTo: { mode: 'width', value: w } }).render().asPng());
const N = 'bead';
const f = {
  'kirgasolve-mark.svg': markSvg(N),
  'kirgasolve-mark-reverse.svg': markSvg(N, 'reverse'),
  'kirgasolve-mark-mono.svg': markSvg(N, 'mono'),
  'kirgasolve-logo.svg': lockup(N),
  'kirgasolve-logo-reverse.svg': lockup(N, { a: '#FFFFFF', b: C.AMBER, theme: 'reverse' }),
  'kirgasolve-logo-reverse-on-green.svg': lockup(N, { a: '#FFFFFF', b: C.AMBER, theme: 'reverse', bg: C.GREEN }),
  'kirgasolve-logo-mono.svg': lockup(N, { a: C.INK, b: C.INK, theme: 'mono' }),
  'kirgasolve-wordmark.svg': wordmark(),
  'app-icon.svg': appIcon(N),
};
for (const [k, v] of Object.entries(f)) writeFileSync(`${brand}/${k}`, v);
png(f['kirgasolve-logo.svg'], 1600, `${brand}/kirgasolve-logo-1600.png`);
png(f['kirgasolve-logo-reverse-on-green.svg'], 1600, `${brand}/kirgasolve-logo-reverse-1600.png`);
png(f['kirgasolve-logo-mono.svg'], 1600, `${brand}/kirgasolve-logo-mono-1600.png`);
png(f['kirgasolve-mark.svg'], 512, `${brand}/kirgasolve-mark-512.png`);
png(f['app-icon.svg'], 512, `${brand}/app-icon-512.png`);
if (pub) {
  writeFileSync(`${pub}/favicon.svg`, f['kirgasolve-mark.svg']);
  writeFileSync(`${pub}/logo.svg`, f['kirgasolve-logo.svg']);
  writeFileSync(`${pub}/logo-reverse.svg`, f['kirgasolve-logo-reverse.svg']);
  png(f['kirgasolve-mark.svg'], 192, `${pub}/icon-192.png`);
  png(f['kirgasolve-mark.svg'], 512, `${pub}/icon-512.png`);
  png(f['app-icon.svg'], 512, `${pub}/icon-maskable-512.png`);
  png(f['app-icon.svg'], 192, `${pub}/icon-maskable-192.png`);
  // iOS masks corners itself, so the touch icon is full bleed.
  png(f['app-icon.svg'], 180, `${pub}/apple-touch-icon.png`);
  png(f['kirgasolve-mark.svg'], 32, `${pub}/favicon-32.png`);
}

// Brand overview: the lockups and the icon sizes on one picture.
const body = (svg) => svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const emb = (svg, x, y, w) => { const m = svg.match(/viewBox="0 0 (\d+) (\d+)"/); return `<g transform="translate(${x} ${y}) scale(${w / m[1]})">${body(svg)}</g>`; };
const card = (x, y, fill) => `<rect x="${x}" y="${y}" width="740" height="220" rx="24" fill="${fill}"${fill === '#fff' ? ' stroke="#E5E9E6" stroke-width="2"' : ''}/>`;
const sheet = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 560" width="1600" height="560"><rect width="1600" height="560" fill="${C.PAPER}"/>`
  + card(40, 40, '#fff') + emb(f['kirgasolve-logo.svg'], 90, 80, 640)
  + card(820, 40, C.GREEN) + emb(f['kirgasolve-logo-reverse.svg'], 870, 80, 640)
  + card(40, 300, '#fff') + emb(f['kirgasolve-logo-mono.svg'], 90, 340, 640)
  + card(820, 300, '#fff') + emb(f['app-icon.svg'], 870, 330, 160)
  + emb(f['kirgasolve-mark.svg'], 1070, 370, 80) + emb(f['kirgasolve-mark.svg'], 1180, 386, 48) + emb(f['kirgasolve-mark.svg'], 1258, 394, 32) + emb(f['kirgasolve-mark.svg'], 1320, 402, 16)
  + `</svg>`;
writeFileSync(`${brand}/kirgasolve-brand-sheet.svg`, sheet);
png(sheet, 1600, `${brand}/kirgasolve-brand-sheet.png`);
console.log('done', Object.keys(f));
