-- Optional Form B expense heads for ledger categorisation.

ALTER TABLE tax_ledger_lines
  ADD COLUMN IF NOT EXISTS expense_head text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS statement_description text NOT NULL DEFAULT '';

ALTER TABLE self_billed_invoices
  ADD COLUMN IF NOT EXISTS expense_head text NOT NULL DEFAULT '';

ALTER TABLE tax_vault_files
  ADD COLUMN IF NOT EXISTS expense_head text NOT NULL DEFAULT '';
