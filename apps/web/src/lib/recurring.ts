import { db, newId, save, type Invoice } from './db';
import { nextNumber } from './invoices';
import { addDays, startOf } from './dates';
import type { Business } from './session';

/** The day after `from` that a repeating invoice is next due: a week, or the same date next month. */
export function nextRepeat(from: number, repeat: Invoice['repeat']): number | null {
  if (repeat === 'weekly') return addDays(from, 7);
  if (repeat === 'monthly') {
    const d = new Date(from);
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return d.getTime();
  }
  return null;
}

/**
 * Makes the drafts for repeating invoices that are due. Runs on the owner's or a manager's phone when the app
 * opens. Each draft waits for a person to check and send it, so nothing reaches a customer by itself.
 * Returns how many drafts were made.
 */
export async function runRecurring(business: Business, now = Date.now()): Promise<number> {
  const today = startOf('today', new Date(now));
  const all = await db.invoices.toArray();
  const due = all.filter((i) => !i.deleted && i.kind === 'invoice' && i.status !== 'cancelled' && i.status !== 'draft'
    && (i.repeat === 'weekly' || i.repeat === 'monthly') && i.next_on != null && i.next_on <= today);
  if (!due.length) return 0;
  const numbers = all.map((i) => i.number);
  let made = 0;
  for (const src of due) {
    // Another phone may have made this one already: a copy made from the same invoice on the same day.
    if (all.some((x) => x.repeat_of === src.id && x.issued_on === src.next_on && !x.deleted)) {
      await save({ invoices: [{ ...src, next_on: nextRepeat(src.next_on!, src.repeat) }] });
      continue;
    }
    const lines = (await db.invoice_items.where('invoice_id').equals(src.id).toArray()).filter((l) => !l.deleted);
    const id = newId();
    const issued = src.next_on!;
    const number = nextNumber(business.invoice_prefix || 'INV', numbers);
    numbers.push(number);
    const span = src.due_on != null ? src.due_on - src.issued_on : null;
    await save({
      invoices: [
        { id, kind: 'invoice', number, customer_id: src.customer_id, issued_on: issued, due_on: span == null ? null : issued + span,
          discount: src.discount, total: src.total, note: src.note, terms: src.terms, status: 'draft', sent_at: null, sale_id: null,
          quote_id: null, remind_on: src.remind_on != null ? (span == null ? issued : issued + span) : null, reminded_at: null,
          repeat: 'none', next_on: null, repeat_of: src.id },
        { ...src, next_on: nextRepeat(issued, src.repeat) },
      ],
      invoice_items: lines.map((l) => ({ invoice_id: id, item_id: l.item_id, name: l.name, qty: l.qty, unit_price: l.unit_price })),
    });
    made += 1;
  }
  return made;
}
