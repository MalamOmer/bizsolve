import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { syncTableNames } from '../sync-tables.js';
import type { Db } from '../db.js';
import { businessView } from './auth.js';

const text = (max: number) => z.string().trim().max(max);
/** A small logo kept with the business, so receipts and invoices show it offline. */
const MAX_LOGO = 80_000;

const detailsBody = z
  .object({
    name: text(120).min(1, 'Enter the business name'),
    business_type: text(40),
    address: text(300),
    email: z.union([z.literal(''), z.string().trim().toLowerCase().pipe(z.email({ message: 'Enter a valid email address' }).max(254))]),
    logo: z
      .string()
      .max(MAX_LOGO, 'The logo picture is too big. Pick a smaller one.')
      .regex(/^(|data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+)$/, 'The logo must be a PNG, JPEG or WebP picture'),
    receipt_note: text(200),
    bank_name: text(80),
    bank_account_name: text(120),
    bank_account_no: z.string().trim().regex(/^(|\d{10})$/, 'A Nigerian account number has 10 digits'),
    tin: text(30),
    cac: text(30),
    invoice_prefix: z.string().trim().max(10).regex(/^[A-Za-z0-9-]*$/, 'Use letters, numbers or a dash'),
    quote_prefix: z.string().trim().max(10).regex(/^[A-Za-z0-9-]*$/, 'Use letters, numbers or a dash'),
    invoice_terms: text(2000),
    invoice_due_days: z.number().int().min(0).max(365),
    invoice_style: z.enum(['simple', 'bold', 'classic']),
    invoice_color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Pick a colour'),
    auto_reminders: z.boolean(),
    summary_sms: z.boolean(),
    weekly_summary: z.boolean(),
    vat_mode: z.enum(['off', 'inclusive', 'exclusive']),
    vat_rate: z.number().min(0).max(50),
    support_until: z.number().int().min(0).nullable(),
  })
  .partial();

/** The owner changes the details printed on receipts, invoices and statements. */
export async function businessRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts;

  app.patch('/business', { onRequest: [app.authenticate, app.ownerOnly] }, async (req, reply) => {
    const parsed = detailsBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Check the details' });
    // Support access lasts at most 3 days from now, and only the owner turns it on.
    if (parsed.data.support_until) parsed.data.support_until = Math.min(parsed.data.support_until, Date.now() + 3 * 86_400_000);
    const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
    if (!entries.length) return reply.code(400).send({ error: 'Nothing to change' });
    // Column names come from the schema above, never from the request.
    const sets = entries.map(([k], i) => k + ' = $' + (i + 2)).join(', ');
    const { rows } = await db.query('UPDATE businesses SET ' + sets + ' WHERE id = $1 RETURNING *', [req.user.bid, ...entries.map(([, v]) => v)]);
    return { business: businessView(rows[0]) };
  });

  /**
   * The owner closes the business for good: every record, every staff login and the business itself are
   * deleted. The owner's PIN is asked again so a borrowed phone cannot do it.
   */
  app.delete('/business', { onRequest: [app.authenticate, app.ownerOnly] }, async (req, reply) => {
    const body = z.object({ pin: z.string() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Enter your PIN' });
    const { rows } = await db.query<{ pin_hash: string }>('SELECT pin_hash FROM users WHERE id = $1 AND business_id = $2', [req.user.uid, req.user.bid]);
    if (!rows[0] || !(await bcrypt.compare(body.data.pin, rows[0].pin_hash))) return reply.code(403).send({ error: 'That PIN is not correct.' });
    await db.transaction(async (tx) => {
      // Row level security is forced on business tables, so name the business for this transaction or nothing is deleted.
      await tx.query(`SELECT set_config('app.business_id', $1, true)`, [req.user.bid]);
      // Table names come from the code, never from the request.
      for (const t of [...syncTableNames].reverse()) await tx.query('DELETE FROM ' + t + ' WHERE business_id = $1', [req.user.bid]);
      await tx.query('DELETE FROM activity_log WHERE business_id = $1', [req.user.bid]);
      await tx.query('DELETE FROM users WHERE business_id = $1', [req.user.bid]);
      await tx.query('DELETE FROM businesses WHERE id = $1', [req.user.bid]);
    });
    return { deleted: true };
  });
}
