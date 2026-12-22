import type { Item } from './db';

type Priced = Pick<Item, 'sell_price' | 'wholesale_price' | 'wholesale_min'> & Partial<Pick<Item, 'promo_price' | 'promo_until'>>;

/** A time-limited sale price that has not ended. It ends by itself at promo_until. */
export function promoFor(item: Partial<Pick<Item, 'promo_price' | 'promo_until' | 'sell_price'>>, now = Date.now()): number | null {
  const p = item.promo_price ?? 0;
  if (p <= 0 || (item.sell_price !== undefined && p >= item.sell_price)) return null;
  if (item.promo_until && item.promo_until < now) return null;
  return p;
}

/**
 * The price for a quantity: the wholesale price once a customer buys enough (if the plan has wholesale prices),
 * a running sale price, and a customer group's percentage off. The lowest price wins.
 */
export function priceFor(item: Priced, qty: number, wholesaleOn: boolean, groupPct = 0, now = Date.now()): { price: number; wholesale: boolean; promo?: boolean; group?: boolean } {
  let best: { price: number; wholesale: boolean; promo?: boolean; group?: boolean } = { price: item.sell_price, wholesale: false };
  const w = item.wholesale_price ?? 0;
  const min = item.wholesale_min ?? 0;
  if (wholesaleOn && w > 0 && min > 0 && qty >= min && w < best.price) best = { price: w, wholesale: true };
  const promo = promoFor(item, now);
  if (promo !== null && promo < best.price) best = { price: promo, wholesale: false, promo: true };
  if (groupPct > 0) {
    const g = Math.round((item.sell_price * (100 - Math.min(groupPct, 100))) / 100);
    if (g < best.price) best = { price: g, wholesale: false, group: true };
  }
  return best;
}

export type VatMode = 'off' | 'inclusive' | 'exclusive';

/** VAT inside or added to an amount, in kobo. Inclusive takes it out of the price; exclusive adds it on top. */
export function vatOf(amount: number, mode: VatMode | undefined, rate = 7.5): { vat: number; total: number } {
  if (!mode || mode === 'off' || rate <= 0) return { vat: 0, total: amount };
  if (mode === 'inclusive') return { vat: Math.round((amount * rate) / (100 + rate)), total: amount };
  const vat = Math.round((amount * rate) / 100);
  return { vat, total: amount + vat };
}

/** What a discount code takes off a total before VAT, or the reason it does not apply. */
export function codeDiscount(code: { kind: 'percent' | 'amount'; value: number; min_total: number; ends_on: number | null; active: boolean; deleted?: boolean }, before: number, now = Date.now()): { off: number } | { why: string } {
  if (!code.active || code.deleted) return { why: 'This code is switched off.' };
  if (code.ends_on && code.ends_on < now) return { why: 'This code has ended.' };
  if (before < code.min_total) return { why: 'The sale is below the smallest amount for this code.' };
  const off = code.kind === 'percent' ? Math.round((before * code.value) / 100) : Math.min(code.value, before);
  return { off };
}
