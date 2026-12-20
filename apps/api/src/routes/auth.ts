import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Db } from '../db.js';
import { effectivePlan } from '../plans.js';
import { hasSeat, NO_SEAT } from '../seats.js';
import { asRole } from '../roles.js';
import type { SmsSender } from '../sms.js';
import { checkCode, issueCode } from '../phone-codes.js';

/** Accepts 0803..., 234803..., +234803... and returns +234803... */
export function normalisePhone(input: string): string | null {
  const digits = input.replace(/[\s-]/g, '');
  const m = digits.match(/^(?:\+?234|0)([789][01]\d{8})$/);
  return m ? `+234${m[1]}` : null;
}

export const phone = z.string().transform((v, ctx) => {
  const p = normalisePhone(v);
  if (!p) {
    ctx.addIssue({ code: 'custom', message: 'Enter a Nigerian phone number like 08031234567' });
    return z.NEVER;
  }
  return p;
});
/** Said when the Kirgasolve team has paused a business. */
export const PAUSED = 'This business has been paused by Kirgasolve. Contact Kirgasolve support.';
export const pin = z.string().regex(/^\d{4}$/, 'PIN must be 4 digits');
const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Enter a valid email address like aisha@gmail.com' }).max(254));

const registerBody = z.object({
  phone,
  email,
  pin,
  ownerName: z.string().trim().min(1).max(100),
  businessName: z.string().trim().min(1).max(120),
  businessType: z.string().trim().max(40).default('shop'),
  /** The owner ticked that they agree to the terms and privacy notice. */
  agreed: z.boolean().optional(),
  /** The code texted to the phone. Asked only when texts are switched on. */
  code: z.string().trim().max(10).optional(),
});
/** The business as the phone sees it: plan is the plan in force, so an ended paid plan reads as free. */
export function businessView(b: any) {
  if (!b) return b;
  return { ...b, plan: effectivePlan(b), plan_until: b.plan_until == null ? null : Number(b.plan_until) };
}

const loginBody = z.object({ phone, pin });

// Simple lockout: 5 wrong PINs locks the number for 15 minutes. Use Redis when running more than one API instance.
const failures = new Map<string, { count: number; until: number }>();
const MAX_TRIES = 5;
const LOCK_MS = 15 * 60 * 1000;

export async function authRoutes(app: FastifyInstance, opts: { db: Db; sms: SmsSender; codeSecret: string }) {
  const { db, sms, codeSecret } = opts;

  const session = (user: { id: string; business_id: string; role: string; name: string; phone: string; email: string | null }, business: any) => {
    const role = asRole(user.role);
    return {
      token: app.jwt.sign({ uid: user.id, bid: user.business_id, role }, { expiresIn: '30d' }),
      user: { id: user.id, name: user.name, phone: user.phone, email: user.email, role },
      business: businessView(business),
    };
  };

  app.post('/auth/register', async (req, reply) => {
    const body = registerBody.parse(req.body);
    const existing = await db.query('SELECT 1 FROM users WHERE phone = $1', [body.phone]);
    if (existing.rows.length) return reply.code(409).send({ error: 'This phone number already has an account. Log in instead.' });
    const emailTaken = await db.query('SELECT 1 FROM users WHERE lower(email) = $1', [body.email]);
    if (emailTaken.rows.length) return reply.code(409).send({ error: 'This email already has an account. Use another email or log in.' });
    // With texts on, the phone number is checked with a code before the account is made.
    if (sms.ready) {
      if (!body.code) return reply.code(400).send({ error: 'Enter the code we texted to your phone.', needCode: true });
      if (!(await checkCode(db, codeSecret, body.phone, 'signup', body.code))) return reply.code(400).send({ error: 'That code is not correct or has expired. Ask for a new one.', needCode: true });
    }

    const now = Date.now();
    const business = { id: randomUUID(), name: body.businessName, business_type: body.businessType, phone: body.phone, currency: 'NGN', created_at: now };
    const user = { id: randomUUID(), business_id: business.id, phone: body.phone, email: body.email, name: body.ownerName, role: 'owner' as const };
    const pinHash = await bcrypt.hash(body.pin, 10);

    await db.transaction(async (tx) => {
      await tx.query(
        'INSERT INTO businesses (id, name, business_type, phone, currency, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
        [business.id, business.name, business.business_type, business.phone, business.currency, now],
      );
      await tx.query(
        'INSERT INTO users (id, business_id, phone, email, name, pin_hash, role, created_at, terms_agreed_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [user.id, user.business_id, user.phone, user.email, user.name, pinHash, user.role, now, body.agreed ? now : null],
      );
      // Every business starts with a cash drawer, a bank account and a POS terminal. Row level security
      // only lets these rows in for the business named in app.business_id.
      await tx.query(`SELECT set_config('app.business_id', $1, true)`, [business.id]);
      for (const [name, kind] of [['Cash', 'cash'], ['Bank', 'bank'], ['POS', 'pos']]) {
        await tx.query(
          `INSERT INTO money_accounts (id, business_id, name, kind, created_at, updated_at, server_seq)
           VALUES ($1, $2, $3, $4, $5, $5, nextval('sync_seq'))`,
          [randomUUID(), business.id, name, kind, now],
        );
      }
    });
    return reply.code(201).send(session(user, business));
  });

  app.post('/auth/login', async (req, reply) => {
    const body = loginBody.parse(req.body);
    const lock = failures.get(body.phone);
    if (lock && lock.count >= MAX_TRIES && lock.until > Date.now()) {
      return reply.code(429).send({ error: 'Too many wrong PINs. Try again in 15 minutes.' });
    }
    const { rows } = await db.query<any>('SELECT * FROM users WHERE phone = $1', [body.phone]);
    const user = rows[0];
    const ok = user ? await bcrypt.compare(body.pin, user.pin_hash) : false;
    if (!ok) {
      const count = (lock && lock.until > Date.now() ? lock.count : 0) + 1;
      failures.set(body.phone, { count, until: Date.now() + LOCK_MS });
      return reply.code(401).send({ error: 'Phone number or PIN is not correct.' });
    }
    failures.delete(body.phone);
    if (user.active === false) return reply.code(403).send({ error: 'Your access to this business has been switched off. Ask the owner.' });
    const business = (await db.query('SELECT * FROM businesses WHERE id = $1', [user.business_id])).rows[0];
    if (business.suspended_at) return reply.code(403).send({ error: PAUSED });
    if (!(await hasSeat(db, { ...user, plan: effectivePlan(business) }))) return reply.code(403).send({ error: NO_SEAT });
    return session(user, business);
  });

  /** What sign-up and sign-in can use on this server. */
  app.get('/auth/options', async () => ({ codes: sms.ready }));

  /** Texts a 6 digit code: to check the number at sign-up, or to set a new PIN. */
  app.post('/auth/code', async (req, reply) => {
    const body = z.object({ phone, purpose: z.enum(['signup', 'pin']) }).parse(req.body);
    const user = (await db.query('SELECT 1 FROM users WHERE phone = $1', [body.phone])).rows[0];
    if (body.purpose === 'signup' && user) return reply.code(409).send({ error: 'This phone number already has an account. Log in instead.' });
    if (body.purpose === 'pin' && !user) return reply.code(404).send({ error: 'No Kirgasolve account uses this number.' });
    const r = await issueCode(db, sms, codeSecret, body.phone, body.purpose);
    if (!r.ok) return reply.code(r.status).send({ error: r.error });
    return { sent: true };
  });

  /** Sets a new PIN with a texted code, and logs in. */
  app.post('/auth/pin/reset', async (req, reply) => {
    const body = z.object({ phone, pin, code: z.string().trim().max(10) }).parse(req.body);
    if (!(await checkCode(db, codeSecret, body.phone, 'pin', body.code))) return reply.code(400).send({ error: 'That code is not correct or has expired. Ask for a new one.' });
    const { rows } = await db.query<any>('UPDATE users SET pin_hash = $2, updated_at = $3 WHERE phone = $1 RETURNING *', [body.phone, await bcrypt.hash(body.pin, 10), Date.now()]);
    const user = rows[0];
    if (!user) return reply.code(404).send({ error: 'No Kirgasolve account uses this number.' });
    failures.delete(body.phone);
    if (user.active === false) return reply.code(403).send({ error: 'Your access to this business has been switched off. Ask the owner.' });
    const business = (await db.query('SELECT * FROM businesses WHERE id = $1', [user.business_id])).rows[0];
    if (business.suspended_at) return reply.code(403).send({ error: PAUSED });
    if (!(await hasSeat(db, { ...user, plan: effectivePlan(business) }))) return reply.code(403).send({ error: NO_SEAT });
    return session(user, business);
  });

  app.get('/me', { onRequest: [app.authenticate] }, async (req) => {
    const { uid, bid } = req.user;
    const user = (await db.query<any>('SELECT id, name, phone, email FROM users WHERE id = $1', [uid])).rows[0];
    const business = (await db.query('SELECT * FROM businesses WHERE id = $1', [bid])).rows[0];
    return { user: { ...user, role: req.user.role }, business: businessView(business) };
  });
}
