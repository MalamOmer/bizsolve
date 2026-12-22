/**
 * Prints a receipt on a small Bluetooth thermal printer (the 58 mm kind sold in most markets),
 * using the ESC/POS commands these printers understand. Works in Chrome on Android and computers.
 */

export interface PrintDoc {
  head: string[]; // centred lines at the top: shop name, address, phone
  meta: string[]; // receipt number, date
  lines: { left: string; right: string }[];
  totals: { left: string; right: string }[];
  foot: string[]; // thank-you line
}

const ESC = 0x1b;
const GS = 0x1d;
export const WIDTH = 32; // characters on a 58 mm roll

/** Printers have no ₦ sign and no curly quotes, so use plain letters. */
export function plain(s: string): string {
  return s
    .replace(/₦/g, 'N')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/×/g, 'x')
    .replace(/[–—]/g, '-')
    .replace(/[ɓƁɗƊƙƘƴƳ]/g, (c) => ({ ɓ: 'b', Ɓ: 'B', ɗ: 'd', Ɗ: 'D', ƙ: 'k', Ƙ: 'K', ƴ: 'y', Ƴ: 'Y' })[c] ?? c)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '?');
}

/** Breaks a long line into pieces that fit the roll. */
export function wrap(s: string, width = WIDTH): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of plain(s).split(' ')) {
    if (!line) line = word;
    else if ((line + ' ' + word).length <= width) line += ' ' + word;
    else {
      out.push(line);
      line = word;
    }
    while (line.length > width) {
      out.push(line.slice(0, width));
      line = line.slice(width);
    }
  }
  if (line) out.push(line);
  return out.length ? out : [''];
}

/** Puts text on the left and an amount on the right of one line, wrapping the left text if needed. */
export function columns(left: string, right: string, width = WIDTH): string[] {
  const r = plain(right);
  const room = Math.max(8, width - r.length - 1);
  const parts = wrap(left, room);
  const last = parts.pop()!;
  return [...parts, last + ' '.repeat(width - last.length - r.length) + r];
}

export function encode(doc: PrintDoc, width = WIDTH): Uint8Array {
  const bytes: number[] = [ESC, 0x40]; // reset
  const text = (s: string) => {
    for (const ch of s) bytes.push(ch.charCodeAt(0));
    bytes.push(0x0a);
  };
  const align = (n: 0 | 1) => bytes.push(ESC, 0x61, n);
  const bold = (on: boolean) => bytes.push(ESC, 0x45, on ? 1 : 0);
  const rule = '-'.repeat(width);

  align(1);
  doc.head.forEach((h, i) => {
    if (i === 0) bold(true);
    wrap(h, width).forEach(text);
    if (i === 0) bold(false);
  });
  doc.meta.forEach((m) => wrap(m, width).forEach(text));
  align(0);
  text(rule);
  doc.lines.forEach((l) => columns(l.left, l.right, width).forEach(text));
  text(rule);
  doc.totals.forEach((t, i) => {
    if (i === 0) bold(true);
    columns(t.left, t.right, width).forEach(text);
    if (i === 0) bold(false);
  });
  text(rule);
  align(1);
  doc.foot.forEach((f) => wrap(f, width).forEach(text));
  align(0);
  bytes.push(0x0a, 0x0a, 0x0a, GS, 0x56, 0x42, 0x00); // feed, then cut where the printer has a cutter
  return Uint8Array.from(bytes);
}

// The services the common cheap printers offer for printing.
const SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
];

interface BleChar { properties: { write: boolean; writeWithoutResponse: boolean }; writeValue(b: BufferSource): Promise<void>; writeValueWithoutResponse?(b: BufferSource): Promise<void> }
interface BleService { getCharacteristics(): Promise<BleChar[]> }
interface BleDevice { gatt?: { connect(): Promise<{ getPrimaryService(uuid: string): Promise<BleService>; disconnect(): void }> } }
interface Ble { requestDevice(o: unknown): Promise<BleDevice> }

export function canBluetooth(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

/** Asks which printer to use, then sends the receipt. Throws with a plain message when it cannot. */
/** ESC/POS: open a cash drawer plugged into the printer's drawer port. */
export const DRAWER_KICK = new Uint8Array([ESC, 0x70, 0x00, 0x19, 0xfa]);

export async function printBluetooth(doc: PrintDoc, opts: { drawer?: boolean } = {}): Promise<void> {
  const ble = (navigator as unknown as { bluetooth?: Ble }).bluetooth;
  if (!ble) throw new Error('This browser cannot reach Bluetooth printers. Use Chrome on Android.');
  const device = await ble.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
  const server = await device.gatt?.connect();
  if (!server) throw new Error('Could not connect to the printer. Turn it on and try again.');
  try {
    let target: BleChar | undefined;
    for (const uuid of SERVICES) {
      try {
        const chars = await (await server.getPrimaryService(uuid)).getCharacteristics();
        target = chars.find((c) => c.properties.writeWithoutResponse || c.properties.write);
        if (target) break;
      } catch {
        /* this printer does not use that service */
      }
    }
    if (!target) throw new Error('This printer is not one Kirgasolve can print to yet.');
    const body = encode(doc);
    const data = opts.drawer ? new Uint8Array([...body, ...DRAWER_KICK]) : body;
    for (let i = 0; i < data.length; i += 100) {
      const chunk = data.slice(i, i + 100);
      if (target.properties.writeWithoutResponse && target.writeValueWithoutResponse) await target.writeValueWithoutResponse(chunk);
      else await target.writeValue(chunk);
    }
  } finally {
    server.disconnect();
  }
}
