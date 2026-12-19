-- A photo of the receipt for an expense, kept small (a JPEG data URL of about 100 KB at most).
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS photo TEXT;
