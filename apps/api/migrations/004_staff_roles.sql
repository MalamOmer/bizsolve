-- Staff and roles.
-- Four roles: owner, manager, cashier and storekeeper. Older 'staff' rows become cashiers.
-- A staff member who leaves is switched off (active = false) rather than deleted, so their sales keep a name.

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
UPDATE users SET role = 'cashier' WHERE role = 'staff';
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('owner', 'manager', 'cashier', 'storekeeper'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at BIGINT;
CREATE INDEX IF NOT EXISTS users_business_idx ON users (business_id);

-- Who recorded each sale, payment, expense and stock change. Set by the server from the login token.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS created_by UUID;
