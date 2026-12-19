-- Business details, invoices and quotes, and fuller customer records.

-- Details printed on receipts, invoices and statements.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
-- The logo as a small image (a data URL of a few kilobytes), so it works offline.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS logo TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS receipt_note TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS bank_name TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS bank_account_name TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS bank_account_no TEXT NOT NULL DEFAULT '';
-- Tax ID and Corporate Affairs Commission registration number.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS tin TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS cac TEXT NOT NULL DEFAULT '';
-- Invoice settings: number prefixes, default terms, days to pay, design and colour.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS invoice_prefix TEXT NOT NULL DEFAULT 'INV';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS quote_prefix TEXT NOT NULL DEFAULT 'QT';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS invoice_terms TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS invoice_due_days INTEGER NOT NULL DEFAULT 7;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS invoice_style TEXT NOT NULL DEFAULT 'simple';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS invoice_color TEXT NOT NULL DEFAULT '#1f7a4d';

ALTER TABLE customers ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';

-- An invoice, once sent, is also kept as a sale on credit (sales.invoice_id), so stock, debts,
-- money and reports count it like any other sale. Payments on it are payments with that sale_id.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS invoice_id UUID;

-- Invoices and quotes. status: draft, sent, accepted (a quote turned into an invoice) or cancelled.
-- Paid, part paid and overdue are worked out from the payments and the due date.
CREATE TABLE IF NOT EXISTS invoices (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id),
  kind        TEXT NOT NULL CHECK (kind IN ('invoice', 'quote')),
  number      TEXT NOT NULL,
  customer_id UUID NOT NULL,
  issued_on   BIGINT NOT NULL,
  due_on      BIGINT,
  discount    BIGINT NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total       BIGINT NOT NULL CHECK (total >= 0),
  note        TEXT NOT NULL DEFAULT '',
  terms       TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL CHECK (status IN ('draft', 'sent', 'accepted', 'cancelled')),
  sent_at     BIGINT,
  sale_id     UUID,
  quote_id    UUID,
  remind_on   BIGINT,
  reminded_at BIGINT,
  created_by  UUID,
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  deleted     BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq  BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS invoices_sync_idx ON invoices (business_id, server_seq);

CREATE TABLE IF NOT EXISTS invoice_items (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id),
  invoice_id  UUID NOT NULL,
  item_id     UUID,
  name        TEXT NOT NULL,
  qty         NUMERIC NOT NULL CHECK (qty > 0),
  unit_price  BIGINT NOT NULL CHECK (unit_price >= 0),
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  deleted     BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq  BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS invoice_items_sync_idx ON invoice_items (business_id, server_seq);

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['invoices', 'invoice_items'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO bizsolve_app', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (business_id = NULLIF(current_setting(''app.business_id'', true), '''')::uuid)
         WITH CHECK (business_id = NULLIF(current_setting(''app.business_id'', true), '''')::uuid)',
      t);
  END LOOP;
END
$$;
