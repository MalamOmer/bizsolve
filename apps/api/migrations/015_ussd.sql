-- USSD as a way a customer pays for a sale (for example *737# or *894#). The money lands in a bank account.
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_payment_method_check;
ALTER TABLE sales ADD CONSTRAINT sales_payment_method_check
  CHECK (payment_method IN ('cash', 'transfer', 'pos', 'ussd', 'credit', 'split'));
