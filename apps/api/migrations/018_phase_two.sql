-- Phase 2: shifts and the cash drawer, manager approval, an activity log, variants, stock counts, batches with
-- expiry dates, sales orders, recurring invoices, credit notes, proof of payment, purchase orders and returns,
-- customer groups and credit limits, staff records, attendance, payslips and salary advances, VAT, a document
-- vault, loans, branches and transfers, online orders, discount codes, several shops on one phone number,
-- an accountant role and support access that the owner turns on.

-- Several shops on one phone number: a person can own or work in more than one business.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_phone_key;
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_business ON users (phone, business_id);
CREATE INDEX IF NOT EXISTS users_phone_idx ON users (phone);

-- The accountant reads the books and changes nothing.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('owner', 'manager', 'cashier', 'storekeeper', 'accountant'));

-- Support can look at the business only until this time, and only when the owner turns it on.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS support_until BIGINT;
-- VAT: off, prices include VAT, or VAT added on top. The rate is a percentage such as 7.5.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS vat_mode TEXT NOT NULL DEFAULT 'off';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS vat_rate NUMERIC NOT NULL DEFAULT 7.5;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS tin TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses DROP CONSTRAINT IF EXISTS businesses_vat_mode_check;
ALTER TABLE businesses ADD CONSTRAINT businesses_vat_mode_check CHECK (vat_mode IN ('off', 'inclusive', 'exclusive'));
-- A weekly summary for the owner, on top of the daily one.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS weekly_summary BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS weekly_sent_on TEXT;

-- Products: variants (a parent product with sizes or colours), the usual supplier, expiry tracking and a sale price.
ALTER TABLE items ADD COLUMN IF NOT EXISTS parent_id UUID;
ALTER TABLE items ADD COLUMN IF NOT EXISTS variant TEXT NOT NULL DEFAULT '';
ALTER TABLE items ADD COLUMN IF NOT EXISTS supplier_id UUID;
ALTER TABLE items ADD COLUMN IF NOT EXISTS track_expiry BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE items ADD COLUMN IF NOT EXISTS promo_price BIGINT NOT NULL DEFAULT 0 CHECK (promo_price >= 0);
ALTER TABLE items ADD COLUMN IF NOT EXISTS promo_until BIGINT;

-- New reasons for a stock change: a stock count, a move between branches and goods sent back to a supplier.
ALTER TABLE stock_moves DROP CONSTRAINT IF EXISTS stock_moves_reason_check;
ALTER TABLE stock_moves ADD CONSTRAINT stock_moves_reason_check
  CHECK (reason IN ('restock', 'sale', 'adjust', 'damage', 'return', 'purchase', 'expired', 'theft', 'gift', 'other', 'count', 'transfer', 'supplier_return'));
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS branch_id UUID;
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS count_id UUID;
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS transfer_id UUID;

-- Sales: the branch, the shift, VAT inside the total, and who allowed a cashier's discount or cancel.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS branch_id UUID;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS shift_id UUID;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS vat BIGINT NOT NULL DEFAULT 0 CHECK (vat >= 0);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS code_id UUID;
ALTER TABLE sale_returns ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS branch_id UUID;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS vat BIGINT NOT NULL DEFAULT 0 CHECK (vat >= 0);
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS order_id UUID;

-- Customers: a credit limit and a group with its own discount.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS credit_limit BIGINT NOT NULL DEFAULT 0 CHECK (credit_limit >= 0);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS group_id UUID;

-- Invoices: sales orders, and invoices that repeat every week or month.
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_kind_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_kind_check CHECK (kind IN ('invoice', 'quote', 'order'));
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS repeat TEXT NOT NULL DEFAULT 'none';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS next_on BIGINT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS repeat_of UUID;
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_repeat_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_repeat_check CHECK (repeat IN ('none', 'weekly', 'monthly'));

-- What the business did, for the owner and managers to look back on. Written by the server only.
CREATE TABLE IF NOT EXISTS activity_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id),
  user_id     UUID,
  at          BIGINT NOT NULL,
  table_name  TEXT NOT NULL,
  row_id      TEXT NOT NULL DEFAULT '',
  action      TEXT NOT NULL,
  summary     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS activity_log_idx ON activity_log (business_id, at DESC);

-- Platform news and learning notes that the Kirgasolve team posts for every business.
CREATE TABLE IF NOT EXISTS announcements (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  link       TEXT NOT NULL DEFAULT '',
  kind       TEXT NOT NULL DEFAULT 'news',
  created_at BIGINT NOT NULL
);

-- The synced tables below all have the same sync columns.
CREATE OR REPLACE FUNCTION pg_temp.synced(t TEXT, cols TEXT) RETURNS void AS $f$
BEGIN
  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS %I (
       id UUID PRIMARY KEY,
       business_id UUID NOT NULL REFERENCES businesses(id),
       %s,
       created_by UUID,
       created_at BIGINT NOT NULL,
       updated_at BIGINT NOT NULL,
       deleted BOOLEAN NOT NULL DEFAULT FALSE,
       server_seq BIGINT NOT NULL)', t, cols);
  EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (business_id, server_seq)', t || '_sync_idx', t);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO bizsolve_app', t);
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
  EXECUTE format(
    'CREATE POLICY tenant_isolation ON %I
       USING (business_id = NULLIF(current_setting(''app.business_id'', true), '''')::uuid)
       WITH CHECK (business_id = NULLIF(current_setting(''app.business_id'', true), '''')::uuid)', t);
END
$f$ LANGUAGE plpgsql;

-- A till session: cash at the start, cash counted at the end and what the records say should be there.
SELECT pg_temp.synced('shifts', $c$
  account_id UUID, branch_id UUID, opened_at BIGINT NOT NULL, closed_at BIGINT,
  opening_cash BIGINT NOT NULL DEFAULT 0 CHECK (opening_cash >= 0),
  counted_cash BIGINT, expected_cash BIGINT, note TEXT NOT NULL DEFAULT ''$c$);
-- Cash put into or taken out of the drawer during a shift.
SELECT pg_temp.synced('drawer_moves', $c$
  shift_id UUID, account_id UUID, kind TEXT NOT NULL CHECK (kind IN ('in', 'out')),
  amount BIGINT NOT NULL CHECK (amount > 0), reason TEXT NOT NULL DEFAULT '', happened_on BIGINT NOT NULL$c$);
-- A full or partial stock count. lines: [{item_id, expected, counted}].
SELECT pg_temp.synced('stock_counts', $c$
  branch_id UUID, counted_on BIGINT NOT NULL, lines JSONB NOT NULL DEFAULT '[]', note TEXT NOT NULL DEFAULT ''$c$);
-- A batch of a product with its expiry date.
SELECT pg_temp.synced('batches', $c$
  item_id UUID NOT NULL, batch_no TEXT NOT NULL DEFAULT '', qty NUMERIC NOT NULL DEFAULT 0 CHECK (qty >= 0),
  expires_on BIGINT, cleared BOOLEAN NOT NULL DEFAULT FALSE, note TEXT NOT NULL DEFAULT ''$c$);
-- A credit note: money taken off what a customer owes, with a reason.
SELECT pg_temp.synced('credit_notes', $c$
  number TEXT NOT NULL, customer_id UUID NOT NULL, invoice_id UUID, sale_id UUID,
  amount BIGINT NOT NULL CHECK (amount > 0), reason TEXT NOT NULL DEFAULT '', issued_on BIGINT NOT NULL$c$);
-- A customer's proof of payment sent from the invoice link. The owner confirms or rejects it.
SELECT pg_temp.synced('payment_proofs', $c$
  invoice_id UUID NOT NULL, amount BIGINT NOT NULL DEFAULT 0 CHECK (amount >= 0), payer TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '', photo TEXT, status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'rejected')),
  payment_id UUID$c$);
-- An order to a supplier. lines: [{item_id, name, qty, unit_cost, received}].
SELECT pg_temp.synced('purchase_orders', $c$
  number TEXT NOT NULL, supplier_id UUID, ordered_on BIGINT NOT NULL, expected_on BIGINT,
  lines JSONB NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'part', 'received', 'cancelled')),
  note TEXT NOT NULL DEFAULT ''$c$);
-- Goods sent back to a supplier, which takes the amount off what the business owes them.
SELECT pg_temp.synced('purchase_returns', $c$
  supplier_id UUID NOT NULL, purchase_id UUID, amount BIGINT NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '', returned_on BIGINT NOT NULL$c$);
-- Groups of customers, such as Wholesale or Staff, each with its own discount.
SELECT pg_temp.synced('customer_groups', $c$
  name TEXT NOT NULL, discount_pct NUMERIC NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct <= 100)$c$);
-- People who work for the business, with or without a Kirgasolve login.
SELECT pg_temp.synced('staff_members', $c$
  name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', job TEXT NOT NULL DEFAULT '', user_id UUID,
  pay BIGINT NOT NULL DEFAULT 0 CHECK (pay >= 0), pay_period TEXT NOT NULL DEFAULT 'month' CHECK (pay_period IN ('month', 'week', 'day')),
  commission_pct NUMERIC NOT NULL DEFAULT 0 CHECK (commission_pct >= 0 AND commission_pct <= 100),
  started_on BIGINT, active BOOLEAN NOT NULL DEFAULT TRUE, note TEXT NOT NULL DEFAULT ''$c$);
SELECT pg_temp.synced('attendance', $c$
  staff_id UUID NOT NULL, day BIGINT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'late', 'absent', 'leave')), note TEXT NOT NULL DEFAULT ''$c$);
-- A month's pay. net = gross + commission - advance.
SELECT pg_temp.synced('payslips', $c$
  staff_id UUID NOT NULL, period TEXT NOT NULL, gross BIGINT NOT NULL DEFAULT 0 CHECK (gross >= 0),
  commission BIGINT NOT NULL DEFAULT 0 CHECK (commission >= 0), advance BIGINT NOT NULL DEFAULT 0 CHECK (advance >= 0),
  net BIGINT NOT NULL CHECK (net >= 0), method TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash', 'transfer', 'pos')),
  account_id UUID, paid_on BIGINT NOT NULL, note TEXT NOT NULL DEFAULT ''$c$);
SELECT pg_temp.synced('salary_advances', $c$
  staff_id UUID NOT NULL, amount BIGINT NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash', 'transfer', 'pos')), account_id UUID,
  given_on BIGINT NOT NULL, note TEXT NOT NULL DEFAULT ''$c$);
-- Papers the business keeps: CAC certificate, TIN, permits, leases, with the date each runs out.
SELECT pg_temp.synced('documents', $c$
  name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'other', expires_on BIGINT, photo TEXT, note TEXT NOT NULL DEFAULT ''$c$);
-- Money borrowed and paid back.
SELECT pg_temp.synced('loans', $c$
  lender TEXT NOT NULL, amount BIGINT NOT NULL CHECK (amount > 0), account_id UUID, received_on BIGINT NOT NULL,
  due_on BIGINT, terms TEXT NOT NULL DEFAULT ''$c$);
SELECT pg_temp.synced('loan_repayments', $c$
  loan_id UUID NOT NULL, principal BIGINT NOT NULL DEFAULT 0 CHECK (principal >= 0),
  interest BIGINT NOT NULL DEFAULT 0 CHECK (interest >= 0), account_id UUID, paid_on BIGINT NOT NULL, note TEXT NOT NULL DEFAULT ''$c$);
SELECT pg_temp.synced('branches', $c$
  name TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', archived BOOLEAN NOT NULL DEFAULT FALSE$c$);
-- Goods moved from one branch to another. lines: [{item_id, name, qty}].
SELECT pg_temp.synced('stock_transfers', $c$
  from_branch UUID, to_branch UUID, lines JSONB NOT NULL DEFAULT '[]', sent_on BIGINT NOT NULL, note TEXT NOT NULL DEFAULT ''$c$);
-- Orders customers place from the shop page. lines: [{item_id, name, qty, unit_price}].
SELECT pg_temp.synced('online_orders', $c$
  number TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  lines JSONB NOT NULL DEFAULT '[]', subtotal BIGINT NOT NULL DEFAULT 0, discount BIGINT NOT NULL DEFAULT 0, total BIGINT NOT NULL DEFAULT 0,
  code TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'accepted', 'done', 'cancelled')),
  sale_id UUID$c$);
-- Discount codes for the counter and the shop page.
SELECT pg_temp.synced('discount_codes', $c$
  code TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'percent' CHECK (kind IN ('percent', 'amount')),
  value BIGINT NOT NULL CHECK (value > 0), min_total BIGINT NOT NULL DEFAULT 0, ends_on BIGINT,
  active BOOLEAN NOT NULL DEFAULT TRUE, online BOOLEAN NOT NULL DEFAULT TRUE$c$);

-- The server writes the activity log inside each business's own transaction, so it needs the same guard.
GRANT SELECT, INSERT ON activity_log TO bizsolve_app;
ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_log FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON activity_log;
CREATE POLICY tenant_isolation ON activity_log
  USING (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);
