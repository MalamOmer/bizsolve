-- When the customer first opened the online copy of an invoice or quote. Set by the server only.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS viewed_at BIGINT;
