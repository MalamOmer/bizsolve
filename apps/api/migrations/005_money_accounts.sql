-- Money accounts and money moves.
-- A money account is a place the business keeps money: the cash drawer, a bank account, a POS terminal or a mobile wallet.
-- A money move is anything that is not a sale, debt payment or expense: a move between accounts,
-- money the owner puts in or takes out, and other income.
-- The phone works out a full double entry ledger from these records and the sales, payments, expenses and stock records.

CREATE TABLE IF NOT EXISTS money_accounts (
  id              UUID PRIMARY KEY,
  business_id     UUID NOT NULL REFERENCES businesses(id),
  name            TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('cash', 'bank', 'pos', 'mobile')),
  opening_balance BIGINT NOT NULL DEFAULT 0,
  archived        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      BIGINT NOT NULL,
  updated_at      BIGINT NOT NULL,
  deleted         BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq      BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS money_accounts_sync_idx ON money_accounts (business_id, server_seq);

CREATE TABLE IF NOT EXISTS money_moves (
  id            UUID PRIMARY KEY,
  business_id   UUID NOT NULL REFERENCES businesses(id),
  kind          TEXT NOT NULL CHECK (kind IN ('transfer', 'owner_in', 'owner_out', 'other_income')),
  account_id    UUID NOT NULL,
  to_account_id UUID,
  amount        BIGINT NOT NULL CHECK (amount > 0),
  category      TEXT NOT NULL DEFAULT '',
  note          TEXT NOT NULL DEFAULT '',
  happened_on   BIGINT NOT NULL,
  created_by    UUID,
  created_at    BIGINT NOT NULL,
  updated_at    BIGINT NOT NULL,
  deleted       BOOLEAN NOT NULL DEFAULT FALSE,
  server_seq    BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS money_moves_sync_idx ON money_moves (business_id, server_seq);

-- Which account a sale, debt payment or expense went through. Empty means the first account of the matching kind.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS account_id UUID;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS account_id UUID;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS account_id UUID;

-- Every business starts with a cash drawer, a bank account and a POS terminal.
INSERT INTO money_accounts (id, business_id, name, kind, created_at, updated_at, server_seq)
SELECT gen_random_uuid(), b.id, d.name, d.kind, b.created_at, b.created_at, nextval('sync_seq')
FROM businesses b
CROSS JOIN (VALUES ('Cash', 'cash'), ('Bank', 'bank'), ('POS', 'pos')) AS d(name, kind)
WHERE NOT EXISTS (SELECT 1 FROM money_accounts m WHERE m.business_id = b.id);

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['money_accounts', 'money_moves'] LOOP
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
