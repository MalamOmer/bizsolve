import type { Invoice, InvoiceItem, Payment, Sale, SaleReturn } from './db';
import { endOfDay, longDate } from './dates';
import { naira } from './money';
import type { Business } from './session';

/** The next number for an invoice or quote, such as INV-0007, after the highest number already used with that prefix. */
export function nextNumber(prefix: string, used: readonly string[]): string {
  const p = (prefix || 'INV').toUpperCase();
  let max = 0;
  for (const n of used) {
    const m = n.toUpperCase().match(/^(.*)-(\d+)$/);
    if (m && m[1] === p) max = Math.max(max, Number(m[2]));
  }
  return `${p}-${String(max + 1).padStart(4, '0')}`;
}

export interface Line { qty: number; unit_price: number }

export function lineTotal(l: Line): number {
  return Math.round(l.qty * l.unit_price);
}

/** Subtotal, the discount (never more than the subtotal) and what the customer pays. */
export function totals(lines: readonly Line[], discount: number): { subtotal: number; discount: number; total: number } {
  const subtotal = lines.reduce((a, l) => a + lineTotal(l), 0);
  const d = Math.min(Math.max(discount, 0), subtotal);
  return { subtotal, discount: d, total: subtotal - d };
}

/** What has been paid on a sent invoice: anything paid at the start, payments tied to its sale, and goods returned against it. */
export function paidOn(sale: Sale | undefined, payments: readonly Payment[], returns: readonly SaleReturn[] = []): number {
  if (!sale) return 0;
  const p = payments.filter((x) => x.sale_id === sale.id && !x.deleted).reduce((a, x) => a + x.amount, 0);
  const r = returns.filter((x) => x.sale_id === sale.id && !x.deleted && x.method === 'credit').reduce((a, x) => a + x.refund, 0);
  return sale.paid + p + r;
}

export type State = 'draft' | 'sent' | 'viewed' | 'part_paid' | 'paid' | 'overdue' | 'cancelled' | 'accepted' | 'expired';

export const STATE_LABEL: Record<State, string> = {
  draft: 'Draft',
  sent: 'Sent',
  viewed: 'Viewed',
  part_paid: 'Part paid',
  paid: 'Paid',
  overdue: 'Overdue',
  cancelled: 'Cancelled',
  accepted: 'Made into invoice',
  expired: 'Expired',
};

export const STATE_TONE: Record<State, 'good' | 'bad' | 'warn' | 'muted'> = {
  draft: 'muted', sent: 'warn', viewed: 'warn', part_paid: 'warn', paid: 'good', overdue: 'bad', cancelled: 'muted', accepted: 'good', expired: 'muted',
};

/** Where an invoice or quote stands. paid is what paidOn() gives for the invoice's sale. */
export function stateOf(inv: Pick<Invoice, 'kind' | 'status' | 'due_on' | 'total'> & { viewed_at?: number | null }, paid: number, now = Date.now()): { state: State; balance: number } {
  const seen = inv.viewed_at != null;
  const balance = Math.max(inv.total - paid, 0);
  if (inv.status === 'cancelled') return { state: 'cancelled', balance: 0 };
  if (inv.status === 'draft') return { state: 'draft', balance: inv.total };
  if (inv.kind === 'quote') {
    if (inv.status === 'accepted') return { state: 'accepted', balance: 0 };
    return { state: inv.due_on != null && endOfDay(inv.due_on) < now ? 'expired' : seen ? 'viewed' : 'sent', balance: inv.total };
  }
  if (balance === 0) return { state: 'paid', balance };
  if (inv.due_on != null && endOfDay(inv.due_on) < now) return { state: 'overdue', balance };
  return { state: paid > 0 ? 'part_paid' : seen ? 'viewed' : 'sent', balance };
}

/** True when the owner asked to be reminded on a day that has come, and the invoice is still not paid. */
export function reminderDue(inv: Pick<Invoice, 'kind' | 'status' | 'remind_on' | 'reminded_at'>, balance: number, now = Date.now()): boolean {
  if (inv.kind !== 'invoice' || inv.status !== 'sent' || balance <= 0 || inv.remind_on == null) return false;
  if (inv.remind_on > now) return false;
  return inv.reminded_at == null || inv.reminded_at < inv.remind_on;
}

function bankLines(b: Business): string[] {
  if (!b.bank_account_no) return [];
  return [`Pay to: ${b.bank_name ?? ''} ${b.bank_account_no}, ${b.bank_account_name || b.name}`.replace(/\s+/g, ' ').trim()];
}

/** The invoice or quote as a WhatsApp or email message. */
export function shareText(inv: Invoice, items: readonly InvoiceItem[], b: Business, customerName: string, balance: number, link?: string): string {
  const word = inv.kind === 'quote' ? 'Quote' : 'Invoice';
  const lines = [
    `${word} ${inv.number} from ${b.name}`,
    `For: ${customerName}`,
    `Date: ${longDate(inv.issued_on)}`,
    ...items.map((i) => `${i.name} × ${i.qty} = ${naira(lineTotal(i))}`),
    ...(inv.discount ? [`Discount: ${naira(inv.discount)}`] : []),
    `Total: ${naira(inv.total)}`,
  ];
  if (inv.kind === 'invoice') {
    if (balance !== inv.total) lines.push(`Still to pay: ${naira(balance)}`);
    if (inv.due_on != null) lines.push(`Please pay by ${longDate(inv.due_on)}`);
    lines.push(...bankLines(b));
  } else if (inv.due_on != null) {
    lines.push(`This price is good until ${longDate(inv.due_on)}`);
  }
  if (inv.note) lines.push(inv.note);
  if (link) lines.push(`See it online: ${link}`);
  lines.push('Thank you.');
  return lines.join('\n');
}

/** The address of the online copy that the customer opens. */
export function invoiceLink(businessId: string, invoiceId: string, origin = typeof location !== 'undefined' ? location.origin : 'https://bizsolve.vercel.app'): string {
  return `${origin}/i/${businessId}/${invoiceId}`;
}

/** A polite reminder for an invoice that is not fully paid. */
export function reminderText(inv: Invoice, b: Business, customerName: string, balance: number, now = Date.now()): string {
  const late = inv.due_on != null && endOfDay(inv.due_on) < now;
  const when = inv.due_on == null ? '' : late ? ` It was due on ${longDate(inv.due_on)}.` : ` It is due on ${longDate(inv.due_on)}.`;
  return [
    `Hello ${customerName}, this is a kind reminder from ${b.name} about invoice ${inv.number}. ${naira(balance)} is still to be paid.${when}`,
    ...bankLines(b),
    'Thank you.',
  ].join('\n');
}

export interface StatementRow { at: number; label: string; charge: number; credit: number; balance: number; link?: string }

/** A customer's account for a period: what they owed at the start, each sale and payment, and what they owe at the end. */
export function statement(
  input: { sales: readonly Sale[]; payments: readonly Payment[]; returns: readonly SaleReturn[]; invoiceNo?: ReadonlyMap<string, string> },
  from: number,
  to: number,
): { opening: number; rows: StatementRow[]; closing: number; charged: number; paid: number } {
  const events: Omit<StatementRow, 'balance'>[] = [];
  const saleById = new Map(input.sales.map((s) => [s.id, s]));
  for (const s of input.sales) {
    if (s.deleted || s.cancelled_at) continue;
    const doc = s.invoice_id ? `Invoice ${input.invoiceNo?.get(s.invoice_id) ?? s.receipt_no}` : `Receipt ${s.receipt_no}`;
    events.push({ at: s.created_at, label: doc, charge: s.total, credit: 0, link: s.invoice_id ? `/invoices/${s.invoice_id}` : `/receipt/${s.id}` });
    if (s.paid > 0) events.push({ at: s.created_at, label: `${doc}: paid at the time`, charge: 0, credit: s.paid });
  }
  for (const p of input.payments) {
    if (p.deleted) continue;
    events.push({ at: p.created_at, label: `Payment by ${p.method === 'pos' ? 'POS' : p.method}`, charge: 0, credit: p.amount });
  }
  for (const r of input.returns) {
    const s = saleById.get(r.sale_id);
    if (r.deleted || r.method !== 'credit' || !s || s.cancelled_at) continue;
    events.push({ at: r.returned_on, label: `Goods returned (receipt ${s.receipt_no})`, charge: 0, credit: r.refund });
  }
  events.sort((a, b) => a.at - b.at || b.charge - a.charge);
  let opening = 0;
  let charged = 0;
  let paid = 0;
  const rows: StatementRow[] = [];
  for (const e of events) {
    if (e.at < from) opening += e.charge - e.credit;
    else if (e.at <= to) {
      charged += e.charge;
      paid += e.credit;
      rows.push({ ...e, balance: opening + charged - paid });
    }
  }
  return { opening, rows, closing: opening + charged - paid, charged, paid };
}
