-- Bizsolve schema, version 1.
-- Money is stored in kobo (BIGINT). Times are Unix milliseconds (BIGINT).
-- Synced tables carry updated_at, deleted and server_seq for offline sync.

CREATE SEQUENCE IF NOT EXISTS sync_seq;

CREATE TABLE IF NOT EXISTS businesses (
  id            UUID PRIMARY KEY,
  name          TEXT NOT NULL,
  business_type TEXT NOT NULL DEFAULT 'shop',
  phone         TEXT NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'NGN',
  created_at    BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id),
  phone       TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  pin_hash    TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'staff')),
  created_at  BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id           UUID PRIMARY KEY,
  business_id  UUID NOT NULL REFERENCES businesses(id),
  name         TEXT NOT NULL,
  unit         TEXT NOT NULL DEFAULT 'pcs',
  cost_price   BIGINT NOT NULL DEFAULT 0,
  sell_price   BIGINT NOT NULL DEFAULT 0,
  low_stock_at INTEGER NOT NULL DEFAULT 0,
  archived     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   BIGINT NOT NULL,
  updated_at   BIGINT NOT NULL,
  deleted      BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq   BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_moves (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id),
  item_id     UUID NOT NULL,
  qty_change  NUMERIC NOT NULL,
  reason      TEXT NOT NULL CHECK (reason IN ('restock', 'sale', 'adjust', 'damage', 'return')),
  sale_id     UUID,
  note        TEXT NOT NULL DEFAULT '',
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  deleted     BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq  BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id),
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL DEFAULT '',
  note        TEXT NOT NULL DEFAULT '',
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  deleted     BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq  BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales (
  id             UUID PRIMARY KEY,
  business_id    UUID NOT NULL REFERENCES businesses(id),
  receipt_no     TEXT NOT NULL,
  customer_id    UUID,
  total          BIGINT NOT NULL,
  paid           BIGINT NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'transfer', 'pos', 'credit')),
  note           TEXT NOT NULL DEFAULT '',
  created_at     BIGINT NOT NULL,
  updated_at     BIGINT NOT NULL,
  deleted        BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq     BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS sale_items (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id),
  sale_id     UUID NOT NULL,
  item_id     UUID,
  name        TEXT NOT NULL,
  qty         NUMERIC NOT NULL,
  unit_price  BIGINT NOT NULL,
  unit_cost   BIGINT NOT NULL DEFAULT 0,
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  deleted     BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq  BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id),
  customer_id UUID NOT NULL,
  sale_id     UUID,
  amount      BIGINT NOT NULL,
  method      TEXT NOT NULL CHECK (method IN ('cash', 'transfer', 'pos')),
  note        TEXT NOT NULL DEFAULT '',
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  deleted     BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq  BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id),
  category    TEXT NOT NULL,
  amount      BIGINT NOT NULL,
  method      TEXT NOT NULL CHECK (method IN ('cash', 'transfer', 'pos')),
  note        TEXT NOT NULL DEFAULT '',
  spent_on    BIGINT NOT NULL,
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  deleted     BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq  BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS items_sync       ON items (business_id, server_seq);
CREATE INDEX IF NOT EXISTS stock_moves_sync ON stock_moves (business_id, server_seq);
CREATE INDEX IF NOT EXISTS customers_sync   ON customers (business_id, server_seq);
CREATE INDEX IF NOT EXISTS sales_sync       ON sales (business_id, server_seq);
CREATE INDEX IF NOT EXISTS sale_items_sync  ON sale_items (business_id, server_seq);
CREATE INDEX IF NOT EXISTS payments_sync    ON payments (business_id, server_seq);
CREATE INDEX IF NOT EXISTS expenses_sync    ON expenses (business_id, server_seq);
