import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import type { Db } from './db.js';

/** The demo shop's login. It is public on purpose: it only ever holds sample data. */
export const DEMO_LOGIN = { phone: '08000000001', pin: '1234' };

/** Sample staff, so the preview shows what a cashier and a storekeeper see. Same PIN as the owner. */
export const DEMO_STAFF = [
  { phone: '08000000002', name: 'Musa Ibrahim', role: 'cashier' },
  { phone: '08000000003', name: 'Hauwa Sani', role: 'storekeeper' },
] as const;

async function seedDemoStaff(call: Call, ownerToken: string): Promise<void> {
  for (const s of DEMO_STAFF) {
    const res = await call({
      method: 'POST',
      url: '/staff',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { ...s, pin: DEMO_LOGIN.pin },
    });
    if (res.statusCode !== 201 && res.statusCode !== 409) throw new Error(`demo staff failed: ${res.body}`);
  }
}

interface CallOptions { method: string; url: string; payload?: unknown; headers?: Record<string, string> }
interface CallResult { statusCode: number; body: string; json: () => any }
type Call = (opts: CallOptions) => Promise<CallResult>;

/**
 * Sends requests to the app over a real local connection, the same way a phone does.
 * Fastify's built-in inject() is not used here: on Vercel it fails to load one of its packages,
 * which stopped the sample shop from being added.
 */
async function withLocalServer<T>(app: FastifyInstance, fn: (call: Call) => Promise<T>): Promise<T> {
  await app.ready();
  const server = app.server;
  const opened = !server.listening;
  if (opened) await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const call: Call = async ({ method, url, payload, headers }) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, {
      method,
      headers: { ...(payload === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    const body = await res.text();
    return { statusCode: res.status, body, json: () => JSON.parse(body) };
  };
  try {
    return await fn(call);
  } finally {
    if (opened) await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const DAY = 24 * 60 * 60 * 1000;
const naira = (n: number) => Math.round(n * 100);

/**
 * Adds "Mama Aisha Provisions", a sample shop with a week of sales, stock, credit customers and expenses,
 * so a fresh deployment has something to show. It goes through the real sign up and sync endpoints,
 * so the data follows the same rules as data from a phone. Runs once: it does nothing if the demo login exists.
 */
export async function seedDemo(app: FastifyInstance, db: Db): Promise<void> {
  await withLocalServer(app, (call) => seed(call, db));
}

async function seed(call: Call, db: Db): Promise<void> {
  const phone = '+234' + DEMO_LOGIN.phone.slice(1);
  const exists = await db.query('SELECT 1 FROM users WHERE phone = $1', [phone]);
  if (exists.rows.length) {
    // Shops seeded before staff logins existed get their sample staff now.
    const staff = await db.query('SELECT 1 FROM users WHERE phone = $1', ['+234' + DEMO_STAFF[0]!.phone.slice(1)]);
    if (!staff.rows.length) {
      await db.query("UPDATE businesses SET plan = 'premium' WHERE id = (SELECT business_id FROM users WHERE phone = $1)", [phone]);
      const login = await call({ method: 'POST', url: '/auth/login', payload: DEMO_LOGIN });
      if (login.statusCode === 200) await seedDemoStaff(call, login.json().token);
    }
    return;
  }

  const reg = await call({
    method: 'POST',
    url: '/auth/register',
    payload: {
      phone: DEMO_LOGIN.phone,
      pin: DEMO_LOGIN.pin,
      email: 'demo@bizsolve.example',
      ownerName: 'Aisha Bello',
      businessName: 'Mama Aisha Provisions',
      businessType: 'provisions',
    },
  });
  if (reg.statusCode === 409) return; // another server added it at the same moment
  if (reg.statusCode !== 201) throw new Error(`demo sign up failed: ${reg.body}`);
  const token = reg.json().token as string;
  // The sample shop shows everything, so it is on BizPremium.
  await db.query("UPDATE businesses SET plan = 'premium' WHERE id = $1", [reg.json().business.id]);
  await seedDemoStaff(call, token);
  await call({
    method: 'PATCH',
    url: '/business',
    headers: { authorization: `Bearer ${token}` },
    payload: {
      address: 'Shop 14, Central Market, Katsina', receipt_note: 'Thank you for your patronage. Come again.', bank_name: 'Moniepoint',
      bank_account_name: 'Mama Aisha Provisions', bank_account_no: '6012345678', cac: 'BN 3456789', invoice_prefix: 'MA',
      invoice_terms: 'Goods once delivered are not returnable after 7 days.', invoice_due_days: 7,
    },
  });

  const now = Date.now();
  const changes: { table: string; row: Record<string, unknown> }[] = [];
  const add = (table: string, row: Record<string, unknown>, at: number) =>
    changes.push({ table, row: { id: randomUUID(), created_at: at, updated_at: at, deleted: false, ...row } });

  const catalogue = [
    { name: 'Peak Milk (tin)', unit: 'tin', cost: 450, sell: 550, low: 12, left: 48 },
    { name: 'Golden Penny Spaghetti', unit: 'pack', cost: 1050, sell: 1250, low: 10, left: 35 },
    { name: 'Indomie Chicken (carton)', unit: 'carton', cost: 9800, sell: 11000, low: 3, left: 2 },
    { name: 'Dangote Sugar 1kg', unit: 'pack', cost: 1500, sell: 1800, low: 8, left: 20 },
    { name: 'Kings Oil 1L', unit: 'bottle', cost: 2600, sell: 3000, low: 6, left: 15 },
    { name: 'Rice 5kg bag', unit: 'bag', cost: 8200, sell: 9500, low: 4, left: 9 },
    { name: 'Bournvita 500g', unit: 'pack', cost: 2900, sell: 3400, low: 5, left: 3 },
    { name: 'Sachet water (bag)', unit: 'bag', cost: 250, sell: 350, low: 20, left: 60 },
  ];
  // `left` is what each item has in stock after the week, so the opening stock is worked out below.
  // Indomie and Bournvita end below their low stock level, to show the low stock warning.
  const items = catalogue.map((c) => ({ ...c, id: randomUUID() }));
  const start = now - 7 * DAY;
  const sold = new Map<string, number>();
  const bought = new Map<string, number>();
  const category: Record<string, string> = { 'Sachet water (bag)': 'Drinks', 'Peak Milk (tin)': 'Provisions', 'Bournvita 500g': 'Provisions' };
  const opening = () => {
    for (const i of items) {
      changes.unshift(
        {
          table: 'items',
          row: {
            id: i.id, name: i.name, unit: i.unit, cost_price: naira(i.cost), sell_price: naira(i.sell), low_stock_at: i.low, archived: false,
            category: category[i.name] ?? 'Food', created_at: start, updated_at: start, deleted: false,
            // Peak Milk shows packs and a wholesale price.
            ...(i.name === 'Peak Milk (tin)' ? { pack_unit: 'carton', pack_size: 24, wholesale_price: naira(520), wholesale_min: 12 } : {}),
          },
        },
        {
          table: 'stock_moves',
          row: { id: randomUUID(), item_id: i.id, qty_change: i.left + (sold.get(i.id) ?? 0) - (bought.get(i.id) ?? 0), reason: 'restock', sale_id: null, note: 'Opening stock', created_at: start, updated_at: start, deleted: false },
        },
      );
    }
  };

  const customers = [
    { name: 'Malam Sani', phone: '08031112233' },
    { name: 'Hajiya Zainab', phone: '08064445566' },
    { name: 'Musa Tailor', phone: '' },
    { name: 'Al-Amin Primary School', phone: '08097778899', address: 'Kofar Kaura, Katsina', email: 'bursar@alamin.example' },
  ].map((c) => ({ ...c, id: randomUUID() }));
  for (const c of customers) changes.push({ table: 'customers', row: { ...c, note: '', created_at: start, updated_at: start, deleted: false } });
  const walkIns = customers.slice(0, 3);

  // A steady pattern of sales over the last 7 days, including today.
  const methods = ['cash', 'transfer', 'pos', 'cash', 'transfer'] as const;
  let n = 0;
  let credits = 0;
  const owed = new Map<string, number>();
  for (let d = 6; d >= 0; d--) {
    const salesToday = 4 + ((d * 3) % 4);
    for (let s = 0; s < salesToday; s++) {
      n++;
      const at = Math.min(now - 5 * 60 * 1000, now - d * DAY - (9 - s) * 60 * 60 * 1000);
      const picks = [items[(n + s) % items.length], items[(n * 3 + d) % items.length]];
      const lines = picks.map((it, k) => ({ it, qty: 1 + ((n + k) % 3) }));
      const total = lines.reduce((a, l) => a + naira(l.it.sell) * l.qty, 0);
      const onCredit = n % 9 === 0;
      const customer = onCredit ? walkIns[credits++ % walkIns.length] : null;
      const paid = onCredit ? Math.round(total / 2 / 100) * 100 : total;
      if (customer) owed.set(customer.id, (owed.get(customer.id) ?? 0) + total - paid);
      const saleId = randomUUID();
      const day = new Date(at);
      const receipt = `DM${String(day.getFullYear()).slice(2)}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}-${String(s + 1).padStart(3, '0')}`;
      changes.push({
        table: 'sales',
        row: { id: saleId, receipt_no: receipt, customer_id: customer?.id ?? null, total, paid, payment_method: onCredit ? 'credit' : methods[n % methods.length], note: '', created_at: at, updated_at: at, deleted: false },
      });
      for (const l of lines) {
        add('sale_items', { sale_id: saleId, item_id: l.it.id, name: l.it.name, qty: l.qty, unit_price: naira(l.it.sell), unit_cost: naira(l.it.cost) }, at);
        add('stock_moves', { item_id: l.it.id, qty_change: -l.qty, reason: 'sale', sale_id: saleId, note: '' }, at);
        sold.set(l.it.id, (sold.get(l.it.id) ?? 0) + l.qty);
      }
    }
  }

  // The first credit customer pays back part of what they owe.
  const firstOwed = owed.get(customers[0].id) ?? 0;
  if (firstOwed >= naira(200)) {
    const amount = Math.floor(firstOwed / 2 / naira(100)) * naira(100);
    add('payments', { customer_id: customers[0].id, sale_id: null, amount, method: 'transfer', note: 'Part payment' }, now - DAY);
  }

  const expenses: [string, number, string, number][] = [
    ['Transport', 3500, 'cash', 6],
    ['Diesel', 12000, 'cash', 5],
    ['Shop rent', 50000, 'transfer', 4],
    ['Electricity', 8000, 'transfer', 2],
    ['Transport', 2500, 'cash', 0],
  ];
  for (const [category, amount, method, d] of expenses) {
    const at = now - d * DAY - 2 * 60 * 60 * 1000;
    add('expenses', { category, amount: naira(amount), method, note: '', spent_on: at }, at);
  }

  // Goods bought from a supplier on part credit, and a payment towards it.
  const supplierId = randomUUID();
  changes.push({ table: 'suppliers', row: { id: supplierId, name: 'Alhaji Bello Wholesale', phone: '08035556677', note: '', opening_balance: 0, created_at: start, updated_at: start, deleted: false } });
  const water = items.find((i) => i.name === 'Sachet water (bag)')!;
  const purchaseAt = now - 3 * DAY;
  const purchaseId = randomUUID();
  add('purchases', { id: purchaseId, supplier_id: supplierId, total: naira(240 * 20), paid: naira(3000), method: 'cash', ref: 'AB-0412', note: '', bought_on: purchaseAt }, purchaseAt);
  add('stock_moves', { item_id: water.id, qty_change: 20, reason: 'purchase', sale_id: null, purchase_id: purchaseId, unit_cost: naira(240), note: '' }, purchaseAt);
  bought.set(water.id, 20);
  add('supplier_payments', { supplier_id: supplierId, amount: naira(1000), method: 'transfer', note: '', paid_on: now - DAY }, now - DAY);

  // An invoice to a school, part paid and past its date, and a quote for the next term.
  const school = customers[3];
  const rice = items.find((i) => i.name === 'Rice 5kg bag')!;
  const sugar = items.find((i) => i.name === 'Dangote Sugar 1kg')!;
  const invAt = now - 10 * DAY;
  const invoiceId = randomUUID();
  const invSale = randomUUID();
  const invTotal = naira(9500) * 2 + naira(1800) * 5;
  add('invoices', {
    id: invoiceId, kind: 'invoice', number: 'MA-0001', customer_id: school.id, issued_on: invAt, due_on: invAt + 7 * DAY, discount: 0, total: invTotal,
    note: 'For the staff room.', terms: 'Goods once delivered are not returnable after 7 days.', status: 'sent', sent_at: invAt, sale_id: invSale,
    quote_id: null, remind_on: invAt + 7 * DAY, reminded_at: null,
  }, invAt);
  add('invoice_items', { invoice_id: invoiceId, item_id: rice.id, name: rice.name, qty: 2, unit_price: naira(9500) }, invAt);
  add('invoice_items', { invoice_id: invoiceId, item_id: sugar.id, name: sugar.name, qty: 5, unit_price: naira(1800) }, invAt);
  add('sales', { id: invSale, receipt_no: 'MA-0001', customer_id: school.id, total: invTotal, paid: 0, payment_method: 'credit', note: 'For the staff room.', channel: 'other', invoice_id: invoiceId }, invAt);
  for (const [it, qty] of [[rice, 2], [sugar, 5]] as const) {
    add('sale_items', { sale_id: invSale, item_id: it.id, name: it.name, qty, unit_price: naira(it.sell), unit_cost: naira(it.cost) }, invAt);
    add('stock_moves', { item_id: it.id, qty_change: -qty, reason: 'sale', sale_id: invSale, note: '' }, invAt);
    sold.set(it.id, (sold.get(it.id) ?? 0) + qty);
  }
  add('payments', { customer_id: school.id, sale_id: invSale, amount: naira(15000), method: 'transfer', note: 'Invoice MA-0001' }, now - 4 * DAY);
  add('invoices', {
    kind: 'quote', number: 'QT-0001', customer_id: school.id, issued_on: now - DAY, due_on: now + 13 * DAY, discount: naira(1000), total: naira(9500) * 4 - naira(1000),
    note: 'Price for next term.', terms: '', status: 'sent', sent_at: now - DAY, sale_id: null, quote_id: null, remind_on: null, reminded_at: null,
  }, now - DAY);
  const quoteId = changes[changes.length - 1]!.row.id;
  add('invoice_items', { invoice_id: quoteId, item_id: rice.id, name: rice.name, qty: 4, unit_price: naira(9500) }, now - DAY);

  opening();

  for (let i = 0; i < changes.length; i += 200) {
    const res = await call({
      method: 'POST',
      url: '/sync/push',
      headers: { authorization: `Bearer ${token}` },
      payload: { changes: changes.slice(i, i + 200) },
    });
    if (res.statusCode !== 200) throw new Error(`demo data failed: ${res.body}`);
    const { rejected } = res.json();
    if (rejected.length) throw new Error(`demo data refused: ${JSON.stringify(rejected[0])}`);
  }
}
