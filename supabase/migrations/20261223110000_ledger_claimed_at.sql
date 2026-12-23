-- Record when an expense was marked as paid to the payer.

ALTER TABLE tax_ledger_lines
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz;
