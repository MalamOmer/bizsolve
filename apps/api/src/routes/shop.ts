import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import type { Db } from '../db.js';
import { withTenant } from '../tenant.js';
import { businessView } from './auth.js';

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
    const { rows } = await db.query<{ id: string; name: string; business_type: string; phone: string; address: string | null; logo: string | null; shop_on: boolean; suspended_at: string | null }>(
      'SELECT id, name, business_type, phone, address, logo, shop_on, suspended_at FROM businesses WHERE shop_slug = $1',
      [slug],
    );
    const b = rows[0];
    if (!b || !b.shop_on || b.suspended_at) return reply.code(404).send({ error: 'This shop link is not open.' });
    const items = await withTenant(db, b.id, async (tx) => {
      const { rows: list } = await tx.query<{ id: string; name: string; unit: string; sell_price: string; category: string; photo: string | null; left: string | null }>(
        `SELECT i.id, i.name, i.unit, i.sell_price, i.category, i.photo,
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
      shop: { name: b.name, business_type: b.business_type, phone: b.phone, address: b.address ?? '', logo: b.logo ?? '' },
      items: items.map((i) => ({ id: i.id, name: i.name, unit: i.unit, price: Number(i.sell_price), category: i.category, photo: i.photo ?? '', available: Number(i.left ?? 0) > 0 })),
    };
  });
}
