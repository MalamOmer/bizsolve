-- Selling: discounts, sales channel, split payment, cancelled sales and returns.

-- A discount taken off the whole sale. total is what the customer pays after the discount.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS discount BIGINT NOT NULL DEFAULT 0;
-- Where the sale came from: the shop, WhatsApp, Instagram, a phone call or somewhere else.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'shop';
-- A split payment: each part with its method, account and amount, for example part cash and part transfer.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS parts JSONB;
-- When the sale was cancelled. A cancelled sale stays on record but counts for nothing.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancelled_at BIGINT;

ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_payment_method_check;
ALTER TABLE sales ADD CONSTRAINT sales_payment_method_check
  CHECK (payment_method IN ('cash', 'transfer', 'pos', 'credit', 'split'));
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_channel_check;
ALTER TABLE sales ADD CONSTRAINT sales_channel_check
  CHECK (channel IN ('shop', 'whatsapp', 'instagram', 'phone', 'market', 'other'));

-- A return: goods brought back from a sale. The goods go back into stock as stock moves with reason 'return'.
-- refund is money paid back; with method 'credit' it comes off what the customer owes instead.
CREATE TABLE IF NOT EXISTS sale_returns (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id),
  sale_id     UUID NOT NULL,
  refund      BIGINT NOT NULL CHECK (refund >= 0),
  method      TEXT NOT NULL CHECK (method IN ('cash', 'transfer', 'pos', 'credit')),
  account_id  UUID,
  note        TEXT NOT NULL DEFAULT '',
  returned_on BIGINT NOT NULL,
  created_by  UUID,
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  deleted     BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq  BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS sale_returns_sync_idx ON sale_returns (business_id, server_seq);
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS return_id UUID;

DO $$
BEGIN
  EXECUTE 'GRANT SELECT, INSERT, UPDATE ON sale_returns TO bizsolve_app';
  EXECUTE 'ALTER TABLE sale_returns ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE sale_returns FORCE ROW LEVEL SECURITY';
  EXECUTE 'DROP POLICY IF EXISTS tenant_isolation ON sale_returns';
  EXECUTE 'CREATE POLICY tenant_isolation ON sale_returns
     USING (business_id = NULLIF(current_setting(''app.business_id'', true), '''')::uuid)
     WITH CHECK (business_id = NULLIF(current_setting(''app.business_id'', true), '''')::uuid)';
END
$$;
