import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import type { Db } from '../db.js';
import { withTenant } from '../tenant.js';
import { businessView, normalisePhone } from './auth.js';
import { effectivePlan, hasFeature } from '../plans.js';
import { randomUUID } from 'node:crypto';

/** Short names that would clash with pages of Kirgasolve itself. */
const RESERVED = new Set(['admin', 'api', 'shop', 'new', 'edit', 'help', 'login', 'bizsolve', 'kirgasolve']);

/** Turns a business name into a link-friendly short name: "Al-Amin Stores" becomes "al-amin-stores". */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

const slugBody = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Use at least 3 letters or numbers')
  .max(40, 'Use 40 letters or fewer')
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use small letters, numbers and dashes only');

const shopBody = z.object({ on: z.boolean(), slug: slugBody.optional() });

/**
 * The WhatsApp catalogue link. The owner turns it on; anyone with the link sees product names, selling
 * prices and whether each is in stock. Buying prices, stock counts and everything else stay private.
 */
export async function shopRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts;

  async function taken(slug: string, businessId: string): Promise<boolean> {
    const { rows } = await db.query<{ id: string }>('SELECT id FROM businesses WHERE shop_slug = $1', [slug]);
    return Boolean(rows[0] && rows[0].id !== businessId);
  }

  app.put('/business/shop', { onRequest: [app.authenticate, app.ownerOnly] }, async (req, reply) => {
    const parsed = shopBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Check the link name' });
    const { rows: found } = await db.query<{ name: string; shop_slug: string | null }>('SELECT name, shop_slug FROM businesses WHERE id = $1', [req.user.bid]);
    const current = found[0];
    if (!current) return reply.code(404).send({ error: 'Business not found' });

    let slug = parsed.data.slug ?? current.shop_slug ?? '';
    if (parsed.data.slug) {
      if (RESERVED.has(slug)) return reply.code(400).send({ error: 'That name is kept for Kirgasolve. Try another.' });
      if (await taken(slug, req.user.bid)) return reply.code(409).send({ error: 'Another business already uses that name. Try another.' });
    } else if (!slug) {
      // First time on: make a name from the business name, adding a few letters if it is already used.
      const base = slugify(current.name);
      slug = base.length >= 3 && !RESERVED.has(base) ? base : `shop-${base}`.replace(/-+$/, '');
      while (slug.length < 3 || (await taken(slug, req.user.bid))) slug = `${base || 'shop'}-${randomBytes(2).toString('hex')}`;
    }
    const { rows } = await db.query('UPDATE businesses SET shop_on = $2, shop_slug = $3 WHERE id = $1 RETURNING *', [req.user.bid, parsed.data.on, slug]);
    return { business: businessView(rows[0]) };
  });

  app.get('/shop/:slug', async (req, reply) => {
    const slug = String((req.params as { slug: string }).slug ?? '').toLowerCase();
    if (!/^[a-z0-9-]{1,40}$/.test(slug)) return reply.code(404).send({ error: 'This shop link is not open.' });
    const { rows } = await db.query<{ id: string; name: string; business_type: string; phone: string; address: string | null; logo: string | null; shop_on: boolean; suspended_at: string | null; plan: string; plan_until: string | null }>(
      'SELECT id, name, business_type, phone, address, logo, shop_on, suspended_at, plan, plan_until FROM businesses WHERE shop_slug = $1',
      [slug],
    );
    const b = rows[0];
    if (!b || !b.shop_on || b.suspended_at) return reply.code(404).send({ error: 'This shop link is not open.' });
    const items = await withTenant(db, b.id, async (tx) => {
      const { rows: list } = await tx.query<{ id: string; name: string; unit: string; sell_price: string; category: string; photo: string | null; left: string | null; promo_price: string; promo_until: string | null }>(
        `SELECT i.id, i.name, i.unit, i.sell_price, i.category, i.photo, i.promo_price, i.promo_until,
                (SELECT COALESCE(SUM(m.qty_change), 0) FROM stock_moves m WHERE m.item_id = i.id AND NOT m.deleted) AS left
           FROM items i
          WHERE NOT i.deleted AND NOT i.archived AND i.sell_price > 0
          ORDER BY i.category, i.name
          LIMIT 1000`,
      );
      return list;
    });
    reply.header('cache-control', 'public, max-age=60');
    return {
      shop: { name: b.name, business_type: b.business_type, phone: b.phone, address: b.address ?? '', logo: b.logo ?? '', ordering: hasFeature(effectivePlan(b), 'online_shop') },
      items: items.map((i) => ({
        id: i.id, name: i.name, unit: i.unit, price: priceOf(i), was: priceOf(i) < Number(i.sell_price) ? Number(i.sell_price) : null,
        category: i.category, photo: i.photo ?? '', available: Number(i.left ?? 0) > 0,
      })),
    };
  });

  /**
   * A customer orders from the shop page. Prices and the discount are worked out here from the business's own
   * records, never taken from the page. The order waits for the owner to accept it and record the sale.
   */
  app.post('/shop/:slug/order', async (req, reply) => {
    const slug = String((req.params as { slug: string }).slug ?? '').toLowerCase();
    const body = orderBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? 'Check the order' });
    const phone = normalisePhone(body.data.phone);
    if (!phone) return reply.code(400).send({ error: 'Enter a Nigerian phone number like 08031234567' });
    const { rows } = await db.query<any>('SELECT id, shop_on, suspended_at, plan, plan_until FROM businesses WHERE shop_slug = $1', [slug]);
    const b = rows[0];
    if (!/^[a-z0-9-]{1,40}$/.test(slug) || !b || !b.shop_on || b.suspended_at) return reply.code(404).send({ error: 'This shop link is not open.' });
    if (!hasFeature(effectivePlan(b), 'online_shop')) return reply.code(403).send({ error: 'This shop takes orders on WhatsApp. Tap the WhatsApp button.' });
    const now = Date.now();
    const result = await withTenant(db, b.id, async (tx) => {
      const recent = await tx.query<{ n: string }>("SELECT count(*) AS n FROM online_orders WHERE phone = $1 AND created_at > $2", [phone, now - 3_600_000]);
      if (Number(recent.rows[0]?.n ?? 0) >= 5) return { error: 'You have sent several orders this hour. The shop will call you.', status: 429 };
      const ids = body.data.lines.map((l) => l.id);
      const found = await tx.query<any>('SELECT id, name, sell_price, promo_price, promo_until FROM items WHERE id = ANY($1::uuid[]) AND NOT deleted AND NOT archived', [ids]);
      const byId = new Map(found.rows.map((i) => [i.id, i]));
      const lines = body.data.lines.filter((l) => byId.has(l.id)).map((l) => {
        const i = byId.get(l.id);
        return { item_id: i.id, name: i.name, qty: l.qty, unit_price: priceOf(i) };
      });
      if (!lines.length) return { error: 'These products are no longer on sale.', status: 400 };
      const subtotal = lines.reduce((s, l) => s + Math.round(l.qty * l.unit_price), 0);
      let discount = 0;
      let code = '';
      if (body.data.code) {
        const c = (await tx.query<any>(
          'SELECT code, kind, value, min_total, ends_on FROM discount_codes WHERE upper(code) = upper($1) AND active AND online AND NOT deleted LIMIT 1',
          [body.data.code],
        )).rows[0];
        if (!c || (c.ends_on != null && Number(c.ends_on) < now)) return { error: 'That discount code is not open.', status: 400 };
        if (subtotal < Number(c.min_total)) return { error: `That code needs an order of at least ₦${(Number(c.min_total) / 100).toLocaleString('en-NG')}.`, status: 400 };
        discount = Math.min(subtotal, c.kind === 'percent' ? Math.round((subtotal * Math.min(Number(c.value), 100)) / 100) : Number(c.value));
        code = c.code;
      }
      const n = await tx.query<{ n: string }>('SELECT count(*) AS n FROM online_orders');
      const number = 'W-' + String(Number(n.rows[0]?.n ?? 0) + 1).padStart(4, '0');
      const id = randomUUID();
      await tx.query(
        `INSERT INTO online_orders (id, business_id, number, name, phone, address, note, lines, subtotal, discount, total, code, status, created_at, updated_at, server_seq)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'new', $13, $13, nextval('sync_seq'))`,
        [id, b.id, number, body.data.name, phone, body.data.address, body.data.note, JSON.stringify(lines), subtotal, discount, subtotal - discount, code, now],
      );
      return { order: { number, subtotal, discount, total: subtotal - discount } };
    });
    if ('error' in result) return reply.code(result.status ?? 400).send({ error: result.error });
    return reply.code(201).send(result);
  });
}

const orderBody = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(100),
  phone: z.string().max(20),
  address: z.string().trim().max(300).default(''),
  note: z.string().trim().max(500).default(''),
  code: z.string().trim().max(30).default(''),
  lines: z.array(z.object({ id: z.string().uuid(), qty: z.number().positive().max(10000) })).min(1, 'Add a product').max(50),
});

/** The price today: the sale price while it runs, otherwise the normal selling price. */
function priceOf(i: { sell_price: string | number; promo_price?: string | number | null; promo_until?: string | number | null }): number {
  const promo = Number(i.promo_price ?? 0);
  const until = i.promo_until == null ? null : Number(i.promo_until);
  return promo > 0 && (until === null || until > Date.now()) ? promo : Number(i.sell_price);
}
