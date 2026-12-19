-- Email is collected at sign up. Phone number and PIN stay the way to log in.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (lower(email));
