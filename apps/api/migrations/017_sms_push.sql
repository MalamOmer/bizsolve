-- Text messages through Termii, phone notifications when the app is closed, and the daily jobs.

-- Codes texted to a phone number to check it at sign-up, or to set a new PIN.
-- Only a hash of the code is kept. These rows are read by the server alone, never synced.
CREATE TABLE IF NOT EXISTS phone_codes (
  phone        TEXT NOT NULL,
  purpose      TEXT NOT NULL CHECK (purpose IN ('signup', 'pin')),
  code_hash    TEXT NOT NULL,
  expires_at   BIGINT NOT NULL,
  tries        INTEGER NOT NULL DEFAULT 0,
  sent_count   INTEGER NOT NULL DEFAULT 1,
  window_start BIGINT NOT NULL,
  PRIMARY KEY (phone, purpose)
);

-- Every text the server sends, so the owner can see how many were used and none goes twice.
CREATE TABLE IF NOT EXISTS sms_log (
  id          UUID PRIMARY KEY,
  business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  ref_id      UUID,
  phone       TEXT NOT NULL,
  ok          BOOLEAN NOT NULL,
  error       TEXT NOT NULL DEFAULT '',
  created_at  BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS sms_log_business_idx ON sms_log (business_id, created_at);
CREATE INDEX IF NOT EXISTS sms_log_day_idx ON sms_log (created_at);

-- Phones that asked for notifications when Kirgasolve is closed (Web Push).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint    TEXT PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  created_at  BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS push_subscriptions_business_idx ON push_subscriptions (business_id);

-- Settings the server makes for itself, such as the Web Push keys when none are set on the host.
CREATE TABLE IF NOT EXISTS app_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- One row per business, job and day, so a daily job run twice sends nothing twice.
CREATE TABLE IF NOT EXISTS job_runs (
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  job         TEXT NOT NULL,
  day         TEXT NOT NULL,
  created_at  BIGINT NOT NULL,
  PRIMARY KEY (business_id, job, day)
);

-- The owner's choices: text invoice reminders to customers by themselves, and text the owner the day's summary.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS auto_reminders BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS summary_sms BOOLEAN NOT NULL DEFAULT FALSE;
