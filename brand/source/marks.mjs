import opentype from 'opentype.js';
import { readFileSync } from 'node:fs';
export const C = { GREEN:'#0B6E4F', DEEP:'#08523B', AMBER:'#F4A300', INK:'#14231C', CREAM:'#FFF8EC', MINT:'#E3F1EA', PAPER:'#F7F8F5', ONG:'#CFE8DC' };
const fbuf = readFileSync(process.env.FONT || 'node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-800-normal.woff');
const font = opentype.parse(fbuf.buffer.slice(fbuf.byteOffset, fbuf.byteOffset + fbuf.byteLength));

// Each mark draws inside a 512 box. o: {tile, fg, accent, gap, square}
const tile = (o) => o.square === false ? '' : `<rect width="512" height="512" rx="116" fill="${o.tile}"/>`;
export const marks = {
  // A: tally of five. Four strokes and a strike: "kirga" means count.
  tally(o) {
    const bars = [124, 196, 268, 340].map(x => `<rect x="${x}" y="128" width="48" height="256" rx="24" fill="${o.fg}"/>`).join('');
    return `${tile(o)}${bars}<path d="M104 352 L408 160" stroke="${o.gap}" stroke-width="84" stroke-linecap="round"/><path d="M104 352 L408 160" stroke="${o.accent}" stroke-width="52" stroke-linecap="round"/>`;
  },
  // B: lowercase k with a counting bead.
  bead(o) {
    return `${tile(o)}<rect x="140" y="104" width="56" height="304" rx="28" fill="${o.fg}"/><path d="M190 300 L296 206" stroke="${o.fg}" stroke-width="56" stroke-linecap="round"/><path d="M228 270 L346 384" stroke="${o.fg}" stroke-width="56" stroke-linecap="round"/><circle cx="352" cy="164" r="54" fill="${o.accent}"/>`;
  },
  // C: the old receipt and tick, kept.
  receipt(o) {
    return `${tile(o)}<path d="M150 130 Q150 110 170 110 L342 110 Q362 110 362 130 L362 392 L335.5 372 L309 392 L282.5 372 L256 392 L229.5 372 L203 392 L176.5 372 L150 392 Z" fill="${o.fg}"/><rect x="186" y="160" width="140" height="22" rx="11" fill="${o.lines||C.MINT}"/><rect x="186" y="210" width="96" height="22" rx="11" fill="${o.lines||C.MINT}"/><rect x="186" y="260" width="60" height="22" rx="11" fill="${o.lines||C.MINT}"/><circle cx="350" cy="352" r="84" fill="${o.gap}"/><circle cx="350" cy="352" r="68" fill="${o.accent}"/><path d="M318 354 L342 378 L386 330" fill="none" stroke="${o.tickInk||C.INK}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>`;
  },
};
export const themes = {
  color: { tile: C.GREEN, fg: '#FFFFFF', accent: C.AMBER, gap: C.GREEN },
  reverse: { tile: C.DEEP, fg: '#FFFFFF', accent: C.AMBER, gap: C.DEEP },
  mono: { tile: C.INK, fg: '#FFFFFF', accent: '#FFFFFF', gap: C.INK, lines: '#D9D9D9', tickInk: C.INK },
};
export function markSvg(name, theme = 'color', size = 512, extra = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">${marks[name]({ ...themes[theme], ...extra })}</svg>`;
}
// Full bleed app icon (Android masks it): mark scaled to the safe zone.
export function appIcon(name) {
  const o = { ...themes.color, square: false };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" fill="${C.GREEN}"/><g transform="translate(20.48 20.48) scale(0.92)">${marks[name](o)}</g></svg>`;
}
const path = (t, x, y, s, fill) => `<path d="${font.getPath(t, x, y, s).toPathData(2)}" fill="${fill}"/>`;
export const adv = (t, s) => font.getAdvanceWidth(t, s);
// Lockup: mark + wordmark "kirgasolve"
export function lockup(name, { a = C.INK, b = C.GREEN, theme = 'color', bg = null } = {}) {
  const size = 150, gap = 36, ms = 200, base = 158;
  const wa = adv('kirga', size), wb = adv('solve', size);
  const W = Math.ceil(ms + gap + wa + wb + 16), H = 220;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${bg ? `<rect width="100%" height="100%" fill="${bg}"/>` : ''}<g transform="translate(0 10) scale(${ms/512})">${marks[name](themes[theme])}</g>${path('kirga', ms+gap, base, size, a)}${path('solve', ms+gap+wa, base, size, b)}</svg>`;
}
export function wordmark({ a = C.INK, b = C.GREEN } = {}) {
  const size = 150, wa = adv('kirga', size), wb = adv('solve', size);
  const W = Math.ceil(wa + wb + 8), H = 190;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${path('kirga', 0, 150, size, a)}${path('solve', wa, 150, size, b)}</svg>`;
}
