import type { Item } from './db';

/** The price for a quantity: the wholesale price once a customer buys enough, if the plan has wholesale prices. */
export function priceFor(item: Pick<Item, 'sell_price' | 'wholesale_price' | 'wholesale_min'>, qty: number, wholesaleOn: boolean): { price: number; wholesale: boolean } {
  const w = item.wholesale_price ?? 0;
  const min = item.wholesale_min ?? 0;
  if (wholesaleOn && w > 0 && min > 0 && qty >= min) return { price: w, wholesale: true };
  return { price: item.sell_price, wholesale: false };
}
