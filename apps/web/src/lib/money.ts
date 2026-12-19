/** Amounts are stored in kobo. ₦1 = 100 kobo. */
const fmt = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 });

export function naira(kobo: number): string {
  const sign = kobo < 0 ? '-' : '';
  return `${sign}₦${fmt.format(Math.abs(kobo) / 100)}`;
}

/** Turns what the user typed ("12,500" or "12500.50") into kobo. Returns null for invalid input. */
export function toKobo(input: string): number | null {
  const clean = input.replace(/[₦,\s]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  return Math.round(parseFloat(clean) * 100);
}

export function fromKobo(kobo: number): string {
  return String(kobo / 100);
}
