-- Stock and suppliers: product code and category, packs (carton to pieces), wholesale price,
-- more reasons for changing stock, suppliers, purchases from suppliers and payments to suppliers.

-- A product code (printed on the pack or the shop's own) and a category such as Drinks or Provisions.
ALTER TABLE items ADD COLUMN IF NOT EXISTS code TEXT NOT NULL DEFAULT '';
ALTER TABLE items ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '';
-- A bigger pack the item comes in, for example a carton of 24 tins. Stock is always counted in the item's own unit.
ALTER TABLE items ADD COLUMN IF NOT EXISTS pack_unit TEXT NOT NULL DEFAULT '';
ALTER TABLE items ADD COLUMN IF NOT EXISTS pack_size NUMERIC NOT NULL DEFAULT 0 CHECK (pack_size >= 0);
-- A lower price for buying in bulk, used when a customer buys at least wholesale_min of the item.
ALTER TABLE items ADD COLUMN IF NOT EXISTS wholesale_price BIGINT NOT NULL DEFAULT 0 CHECK (wholesale_price >= 0);
ALTER TABLE items ADD COLUMN IF NOT EXISTS wholesale_min NUMERIC NOT NULL DEFAULT 0 CHECK (wholesale_min >= 0);

-- More reasons for a stock change. 'purchase' is goods bought from a supplier, with what one unit cost.
ALTER TABLE stock_moves DROP CONSTRAINT IF EXISTS stock_moves_reason_check;
ALTER TABLE stock_moves ADD CONSTRAINT stock_moves_reason_check
  CHECK (reason IN ('restock', 'sale', 'adjust', 'damage', 'return', 'purchase', 'expired', 'theft', 'gift', 'other'));
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS purchase_id UUID;
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS unit_cost BIGINT;

-- The people and companies the business buys from. opening_balance is what the business already owed them.
CREATE TABLE IF NOT EXISTS suppliers (
  id              UUID PRIMARY KEY,
  business_id     UUID NOT NULL REFERENCES businesses(id),
  name            TEXT NOT NULL,
  phone           TEXT NOT NULL DEFAULT '',
  note            TEXT NOT NULL DEFAULT '',
  opening_balance BIGINT NOT NULL DEFAULT 0 CHECK (opening_balance >= 0),
  created_at      BIGINT NOT NULL,
  updated_at      BIGINT NOT NULL,
  deleted         BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq      BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS suppliers_sync_idx ON suppliers (business_id, server_seq);

-- Goods bought. The goods come in as stock moves with reason 'purchase'. What is not paid now is owed to the supplier.
CREATE TABLE IF NOT EXISTS purchases (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id),
  supplier_id UUID,
  total       BIGINT NOT NULL CHECK (total >= 0),
  paid        BIGINT NOT NULL CHECK (paid >= 0),
  method      TEXT NOT NULL CHECK (method IN ('cash', 'transfer', 'pos')),
  account_id  UUID,
  ref         TEXT NOT NULL DEFAULT '',
  note        TEXT NOT NULL DEFAULT '',
  bought_on   BIGINT NOT NULL,
  created_by  UUID,
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  deleted     BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq  BIGINT NOT NULL,
  CHECK (paid <= total)
);
CREATE INDEX IF NOT EXISTS purchases_sync_idx ON purchases (business_id, server_seq);

-- Money paid to a supplier against what the business owes them.
CREATE TABLE IF NOT EXISTS supplier_payments (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id),
  supplier_id UUID NOT NULL,
  amount      BIGINT NOT NULL CHECK (amount > 0),
  method      TEXT NOT NULL CHECK (method IN ('cash', 'transfer', 'pos')),
  account_id  UUID,
  note        TEXT NOT NULL DEFAULT '',
  paid_on     BIGINT NOT NULL,
  created_by  UUID,
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  deleted     BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq  BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS supplier_payments_sync_idx ON supplier_payments (business_id, server_seq);

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['suppliers', 'purchases', 'supplier_payments'] LOOP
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
