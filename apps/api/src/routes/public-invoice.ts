import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.js';
import { withTenant } from '../tenant.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { MAX_PHOTO } from '../sync-tables.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_OPEN = { error: 'This invoice link is not open.' };

/**
 * The online copy of an invoice or quote that the customer opens from WhatsApp, SMS or email.
 * The link holds the business and invoice ids, which are long random numbers nobody can guess.
 * Drafts, cancelled and deleted invoices are not shown. The first visit marks the invoice as viewed.
 */
export async function publicInvoiceRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts;

  app.get('/public/invoice/:bid/:id', async (req, reply) => {
    const { bid, id } = req.params as { bid: string; id: string };
    if (!UUID.test(bid) || !UUID.test(id)) return reply.code(404).send(NOT_OPEN);
    const { rows: biz } = await db.query<Record<string, unknown>>(
      `SELECT name, phone, email, address, logo, cac, tin, bank_name, bank_account_no, bank_account_name, receipt_note, suspended_at
         FROM businesses WHERE id = $1`,
      [bid],
    );
    const b = biz[0];
    if (!b || b.suspended_at) return reply.code(404).send(NOT_OPEN);
    // Someone from the business itself opening the link (signed in on their phone) is not the customer.
    let staff = false;
    if (req.headers.authorization) {
      try {
        await req.jwtVerify();
        staff = req.user.bid === bid;
      } catch {
        staff = false;
      }
    }

    const found = await withTenant(db, bid, async (tx) => {
      const { rows } = await tx.query<Record<string, any>>(
        `SELECT id, kind, number, customer_id, issued_on, due_on, discount, total, note, terms, status, sale_id, viewed_at
           FROM invoices WHERE id = $1 AND NOT deleted`,
        [id],
      );
      const inv = rows[0];
      if (!inv || inv.status === 'draft' || inv.status === 'cancelled') return null;
      const items = await tx.query<{ name: string; qty: string; unit_price: string }>(
        'SELECT name, qty::float8 AS qty, unit_price FROM invoice_items WHERE invoice_id = $1 AND NOT deleted ORDER BY created_at, id',
        [id],
      );
      const customer = await tx.query<{ name: string }>('SELECT name FROM customers WHERE id = $1', [inv.customer_id]);
      let paid = 0;
      if (inv.sale_id) {
        const p = await tx.query<{ paid: string }>(
          `SELECT COALESCE((SELECT paid FROM sales WHERE id = $1 AND NOT deleted AND cancelled_at IS NULL), 0)
                + COALESCE((SELECT SUM(amount) FROM payments WHERE sale_id = $1 AND NOT deleted), 0)
                + COALESCE((SELECT SUM(refund) FROM sale_returns WHERE sale_id = $1 AND NOT deleted AND method = 'credit'), 0) AS paid`,
          [inv.sale_id],
        );
        paid = Number(p.rows[0]?.paid ?? 0);
      }
      // Only the first visit counts, and only a customer's visit.
      if (inv.viewed_at == null && !staff) {
        await tx.query("UPDATE invoices SET viewed_at = $2, server_seq = nextval('sync_seq') WHERE id = $1 AND viewed_at IS NULL", [id, Date.now()]);
      }
      return { inv, items: items.rows, customer: customer.rows[0]?.name ?? '', paid };
    });
    if (!found) return reply.code(404).send(NOT_OPEN);
    const { inv, items, customer, paid } = found;
    reply.header('cache-control', 'no-store');
    return {
      business: {
        name: b.name, phone: b.phone ?? '', email: b.email ?? '', address: b.address ?? '', logo: b.logo ?? '', cac: b.cac ?? '', tin: b.tin ?? '',
        bank_name: b.bank_name ?? '', bank_account_no: b.bank_account_no ?? '', bank_account_name: b.bank_account_name ?? '', note: b.receipt_note ?? '',
      },
      invoice: {
        kind: inv.kind, number: inv.number, customer, issued_on: Number(inv.issued_on), due_on: inv.due_on == null ? null : Number(inv.due_on),
        discount: Number(inv.discount), total: Number(inv.total), note: inv.note, terms: inv.terms, status: inv.status,
        paid: inv.kind === 'invoice' ? Math.min(paid, Number(inv.total)) : 0,
      },
      items: items.map((i) => ({ name: i.name, qty: Number(i.qty), unit_price: Number(i.unit_price) })),
    };
  });

  /** The customer sends proof that they paid: the amount, who paid and a photo of the transfer slip. */
  app.post('/public/invoice/:bid/:id/proof', async (req, reply) => {
    const { bid, id } = req.params as { bid: string; id: string };
    if (!UUID.test(bid) || !UUID.test(id)) return reply.code(404).send(NOT_OPEN);
    const body = proofBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? 'Check the details' });
    const biz = (await db.query<{ suspended_at: string | null }>('SELECT suspended_at FROM businesses WHERE id = $1', [bid])).rows[0];
    if (!biz || biz.suspended_at) return reply.code(404).send(NOT_OPEN);
    const ok = await withTenant(db, bid, async (tx) => {
      const inv = (await tx.query<{ status: string; kind: string }>('SELECT status, kind FROM invoices WHERE id = $1 AND NOT deleted', [id])).rows[0];
      if (!inv || inv.kind !== 'invoice' || inv.status === 'draft' || inv.status === 'cancelled') return 'closed';
      const waiting = await tx.query<{ n: string }>("SELECT count(*) AS n FROM payment_proofs WHERE invoice_id = $1 AND status = 'new'", [id]);
      if (Number(waiting.rows[0]?.n ?? 0) >= 3) return 'many';
      const now = Date.now();
      await tx.query(
        `INSERT INTO payment_proofs (id, business_id, invoice_id, amount, payer, note, photo, status, created_at, updated_at, server_seq)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'new', $8, $8, nextval('sync_seq'))`,
        [randomUUID(), bid, id, body.data.amount, body.data.payer, body.data.note, body.data.photo ?? null, now],
      );
      return 'ok';
    });
    if (ok === 'closed') return reply.code(404).send(NOT_OPEN);
    if (ok === 'many') return reply.code(429).send({ error: 'The business is still checking your earlier proof.' });
    return reply.code(201).send({ sent: true });
  });
}

const proofBody = z.object({
  amount: z.number().int().min(1, 'Enter the amount you paid').max(1e15),
  payer: z.string().trim().min(1, 'Enter the name on the payment').max(100),
  note: z.string().trim().max(500).default(''),
  photo: z.string().max(MAX_PHOTO, 'The photo is too big.').regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'The photo must be a picture').nullable().optional(),
});
