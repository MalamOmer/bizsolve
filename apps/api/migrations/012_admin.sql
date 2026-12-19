-- The Bizsolve team can pause a business (for example for abuse or a payment dispute). Its records stay.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS suspended_at BIGINT;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS suspend_reason TEXT;
