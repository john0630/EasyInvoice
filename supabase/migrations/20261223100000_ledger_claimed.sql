-- Track whether an expense has been paid to the payer.

ALTER TABLE tax_ledger_lines
  ADD COLUMN IF NOT EXISTS claimed boolean NOT NULL DEFAULT false;
