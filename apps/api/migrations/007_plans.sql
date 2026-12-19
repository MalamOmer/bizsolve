-- Bizsolve plans: Free, BizBasic, BizSuper and BizPremium.
-- plan_until is when a paid plan runs out; after it the business works on Free. Nothing is ever deleted.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS plan_until BIGINT;
ALTER TABLE businesses DROP CONSTRAINT IF EXISTS businesses_plan_check;
ALTER TABLE businesses ADD CONSTRAINT businesses_plan_check CHECK (plan IN ('free', 'basic', 'super', 'premium'));
