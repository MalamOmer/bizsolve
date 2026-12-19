import { naira } from './money';

/** 0803 123 4567 becomes 2348031234567, the form WhatsApp links need. */
export function waNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('234')) return digits;
  if (digits.startsWith('0')) return `234${digits.slice(1)}`;
  return digits;
}

/** The order message a customer sends on WhatsApp, with each item, how many and the total. */
export function orderText(shop: string, lines: { name: string; qty: number; price: number }[]): string {
  const total = lines.reduce((a, l) => a + l.qty * l.price, 0);
  return [
    `Hello ${shop}, I would like to order:`,
    ...lines.map((l) => `- ${l.qty} x ${l.name} (${naira(l.qty * l.price)})`),
    `Total: ${naira(total)}`,
  ].join('\n');
}
