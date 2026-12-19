import opentype from 'opentype.js';
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const out = process.argv[2];
const web = process.argv[3];
mkdirSync(out, { recursive: true });
const GREEN = '#0B6E4F', GREEN_DARK = '#08523B', AMBER = '#F4A300', INK = '#14231C', CREAM = '#FFF8EC', SOFT = '#E3F1EA';

const fontPath = 'node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-800-normal.woff';
const buf = readFileSync(fontPath);
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));

// Receipt with a tick: the record is kept and the problem is solved.
function mark(x, y, s, { bg = GREEN, paper = '#FFFFFF', lines = SOFT, tick = AMBER, tickInk = INK, square = true } = {}) {
  const k = s / 512;
  const T = (v) => +(v * k).toFixed(2);
  const teeth = [];
  let px = 362;
  for (let i = 0; i < 8; i++) { px -= 26.5; teeth.push(`L${T(px)} ${T(i % 2 === 0 ? 372 : 392)}`); }
  const receipt = `M${T(150)} ${T(130)} Q${T(150)} ${T(110)} ${T(170)} ${T(110)} L${T(342)} ${T(110)} Q${T(362)} ${T(110)} ${T(362)} ${T(130)} L${T(362)} ${T(392)} ${teeth.join(' ')} Z`;
  return `<g transform="translate(${x} ${y})">
  ${square ? `<rect width="${s}" height="${s}" rx="${T(116)}" fill="${bg}"/>` : ''}
  <path d="${receipt}" fill="${paper}"/>
  <rect x="${T(186)}" y="${T(160)}" width="${T(140)}" height="${T(22)}" rx="${T(11)}" fill="${lines}"/>
  <rect x="${T(186)}" y="${T(210)}" width="${T(96)}" height="${T(22)}" rx="${T(11)}" fill="${lines}"/>
  <rect x="${T(186)}" y="${T(260)}" width="${T(60)}" height="${T(22)}" rx="${T(11)}" fill="${lines}"/>
  <circle cx="${T(350)}" cy="${T(352)}" r="${T(84)}" fill="${bg}"/>
  <circle cx="${T(350)}" cy="${T(352)}" r="${T(68)}" fill="${tick}"/>
  <path d="M${T(318)} ${T(354)} L${T(342)} ${T(378)} L${T(386)} ${T(330)}" fill="none" stroke="${tickInk}" stroke-width="${T(18)}" stroke-linecap="round" stroke-linejoin="round"/>
</g>`;
}

function word(text, x, baseline, size, fill) {
  return font.getPath(text, x, baseline, size).toPathData(2) ? `<path d="${font.getPath(text, x, baseline, size).toPathData(2)}" fill="${fill}"/>` : '';
}
const advance = (t, size) => font.getAdvanceWidth(t, size);

function lockup({ bizColor = INK, solveColor = GREEN, markOpts = {}, bg = null } = {}) {
  const size = 150, gap = 36, ms = 200;
  const wb = advance('biz', size), ws = advance('solve', size);
  const W = ms + gap + wb + ws + 20, H = 220;
  const base = 158;
  return { W, H, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(W)} ${H}" width="${Math.ceil(W)}" height="${H}">
${bg ? `<rect width="100%" height="100%" fill="${bg}"/>` : ''}
${mark(0, 10, ms, markOpts)}
${word('biz', ms + gap, base, size, bizColor)}
${word('solve', ms + gap + wb, base, size, solveColor)}
</svg>` };
}

const files = {};
files['bizsolve-mark.svg'] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${mark(0, 0, 512)}</svg>`;
files['bizsolve-logo.svg'] = lockup().svg;
files['bizsolve-logo-reverse.svg'] = lockup({ bizColor: '#FFFFFF', solveColor: AMBER, markOpts: { bg: GREEN_DARK }, bg: GREEN }).svg;
files['bizsolve-logo-mono.svg'] = lockup({ bizColor: INK, solveColor: INK, markOpts: { bg: INK, lines: '#D9D9D9', tick: '#FFFFFF', tickInk: INK } }).svg;
// App icon: mark on a full bleed square so Android can mask it.
files['app-icon.svg'] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" fill="${GREEN}"/>${mark(56, 56, 400, { square: false })}</svg>`;

for (const [name, svg] of Object.entries(files)) writeFileSync(`${out}/${name}`, svg);

const png = (svg, width, file) => writeFileSync(file, new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng());
png(files['bizsolve-mark.svg'], 512, `${out}/bizsolve-mark-512.png`);
png(files['bizsolve-logo.svg'], 1600, `${out}/bizsolve-logo-1600.png`);
png(files['bizsolve-logo-reverse.svg'], 1600, `${out}/bizsolve-logo-reverse-1600.png`);
png(files['bizsolve-logo-mono.svg'], 1600, `${out}/bizsolve-logo-mono-1600.png`);
png(files['app-icon.svg'], 512, `${out}/app-icon-512.png`);

// Brand sheet: palette, type and logo uses, for a quick look.
const sw = (x, c, name, use, dark) => `<g transform="translate(${x} 470)"><rect width="250" height="150" rx="18" fill="${c}" stroke="#E6DFD1"/>${word(name, 18, 50, 30, dark ? '#FFFFFF' : INK)}${word(c, 18, 90, 24, dark ? '#FFFFFF' : INK)}<text x="18" y="130" font-family="sans-serif" font-size="18" fill="${dark ? '#FFFFFF' : INK}">${use}</text></g>`;
const L = lockup();
const R = lockup({ bizColor: '#FFFFFF', solveColor: AMBER, markOpts: { bg: GREEN_DARK } });
const sheet = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 900" width="1400" height="900">
<rect width="1400" height="900" fill="${CREAM}"/>
${word('Bizsolve brand', 60, 90, 54, INK)}
<text x="60" y="130" font-family="sans-serif" font-size="22" fill="#5D6B64">Simple tools for Nigerian businesses. Your shop, sorted.</text>
<g transform="translate(60 185) scale(0.6)">${L.svg.replace(/<\/?svg[^>]*>/g, '')}</g>
<rect x="700" y="160" width="660" height="180" rx="24" fill="${GREEN}"/>
<g transform="translate(735 185) scale(0.6)">${R.svg.replace(/<\/?svg[^>]*>/g, '')}</g>
${sw(60, GREEN, 'Naira Green', 'Main colour, buttons', true)}
${sw(330, AMBER, 'Sunrise Amber', 'Highlights, ticks', false)}
${sw(600, INK, 'Ink', 'Text', true)}
${sw(870, CREAM, 'Cream', 'Backgrounds', false)}
${sw(1140, SOFT, 'Mint', 'Soft fills', false)}
${word('Plus Jakarta Sans ExtraBold', 60, 720, 40, INK)}
<text x="60" y="760" font-family="sans-serif" font-size="22" fill="#5D6B64">Headings and logo. App screens use the phone's own font to save data.</text>
<g transform="translate(1150 660) scale(0.35)">${mark(0, 0, 512)}</g>
</svg>`;
writeFileSync(`${out}/bizsolve-brand-sheet.svg`, sheet);
png(sheet, 1400, `${out}/bizsolve-brand-sheet.png`);

if (web) {
  writeFileSync(`${web}/logo.svg`, files['bizsolve-logo.svg']);
  writeFileSync(`${web}/favicon.svg`, files['bizsolve-mark.svg']);
  png(files['app-icon.svg'], 192, `${web}/icon-192.png`);
  png(files['app-icon.svg'], 512, `${web}/icon-512.png`);
}
console.log('done', Object.keys(files));
