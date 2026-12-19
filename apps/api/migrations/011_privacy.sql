-- When the owner agreed to the terms and privacy notice at sign up.
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_agreed_at BIGINT;
