-- Closing balance per the 31 December bank statement, used to reconcile cash at bank.

ALTER TABLE tax_books
  ADD COLUMN IF NOT EXISTS closing_bank_balance numeric;
