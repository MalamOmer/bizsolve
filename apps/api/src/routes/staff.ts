import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Db } from '../db.js';
import { phone, pin } from './auth.js';

const staffRole = z.enum(['manager', 'cashier', 'storekeeper'], { message: 'Pick manager, cashier or storekeeper' });
const addBody = z.object({ name: z.string().trim().min(1, 'Enter a name').max(100), phone, role: staffRole, pin });
const changeBody = z
  .object({ name: z.string().trim().min(1).max(100), role: staffRole, active: z.boolean(), pin })
  .partial();

const COLUMNS = 'id, name, phone, role, active, created_at';

/** The owner adds staff, gives each a role and a starting PIN, and can switch anyone off. */
export async function staffRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts;
  const guard = { onRequest: [app.authenticate, app.ownerOnly] };

  app.get('/staff', guard, async (req) => {
    const { rows } = await db.query(
      `SELECT ${COLUMNS} FROM users WHERE business_id = $1 ORDER BY role = 'owner' DESC, active DESC, name`,
      [req.user.bid],
    );
    return { staff: rows };
  });

  app.post('/staff', guard, async (req, reply) => {
    const body = addBody.parse(req.body);
    const taken = await db.query('SELECT 1 FROM users WHERE phone = $1', [body.phone]);
    if (taken.rows.length) return reply.code(409).send({ error: 'This phone number already has a Bizsolve account. Use another number.' });
    const now = Date.now();
    const id = randomUUID();
    await db.query(
      'INSERT INTO users (id, business_id, phone, email, name, pin_hash, role, active, created_at, updated_at) VALUES ($1, $2, $3, NULL, $4, $5, $6, TRUE, $7, $7)',
      [id, req.user.bid, body.phone, body.name, await bcrypt.hash(body.pin, 10), body.role, now],
    );
    const { rows } = await db.query(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
    return reply.code(201).send({ staff: rows[0] });
  });

  app.patch('/staff/:id', guard, async (req, reply) => {
    const id = z.string().uuid().parse((req.params as { id: string }).id);
    const body = changeBody.parse(req.body);
    const found = await db.query<{ role: string }>('SELECT role FROM users WHERE id = $1 AND business_id = $2', [id, req.user.bid]);
    const target = found.rows[0];
    if (!target) return reply.code(404).send({ error: 'Staff member not found.' });
    if (target.role === 'owner' && (body.role !== undefined || body.active !== undefined)) {
      return reply.code(400).send({ error: "The owner's role cannot be changed or switched off." });
    }

    const sets: string[] = [];
    const values: unknown[] = [];
    const add = (col: string, v: unknown) => {
      values.push(v);
      sets.push(col + ' = $' + values.length);
    };
    if (body.name !== undefined) add('name', body.name);
    if (body.role !== undefined) add('role', body.role);
    if (body.active !== undefined) add('active', body.active);
    if (body.pin !== undefined) add('pin_hash', await bcrypt.hash(body.pin, 10));
    if (!sets.length) return reply.code(400).send({ error: 'Nothing to change.' });
    add('updated_at', Date.now());
    values.push(id, req.user.bid);
    const n = values.length;
    await db.query('UPDATE users SET ' + sets.join(', ') + ' WHERE id = $' + (n - 1) + ' AND business_id = $' + n, values);
    const { rows } = await db.query(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
    return { staff: rows[0] };
  });
}
