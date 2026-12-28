-- Bank statement import, AI accountant review queue, and remembered payee decisions.

CREATE TABLE tax_bank_statements (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  id text NOT NULL,
  bank text NOT NULL DEFAULT '',
  account_name text NOT NULL DEFAULT '',
  account_number text NOT NULL DEFAULT '',
  currency text NOT NULL DEFAULT 'MYR',
  period_start date,
  period_end date,
  statement_date date,
  opening_balance numeric NOT NULL DEFAULT 0,
  closing_balance numeric NOT NULL DEFAULT 0,
  footer jsonb,
  vault_file_id text,
  original_filename text NOT NULL DEFAULT '',
  parse_method text NOT NULL DEFAULT 'parser',
  proof jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id)
);

CREATE TABLE tax_bank_lines (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  id text NOT NULL,
  statement_id text NOT NULL,
  seq integer NOT NULL DEFAULT 0,
  date date,
  type_text text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '[]'::jsonb,
  direction text NOT NULL DEFAULT 'out',
  amount numeric NOT NULL DEFAULT 0,
  balance numeric,
  reference text,
  counterparty text,
  status text NOT NULL DEFAULT 'pending',
  proposal jsonb,
  ledger_line_id text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, statement_id)
    REFERENCES tax_bank_statements(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE tax_payee_rules (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  id text NOT NULL,
  counterparty_key text NOT NULL DEFAULT '',
  direction text NOT NULL DEFAULT 'out',
  contains text NOT NULL DEFAULT '',
  decision jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id)
);

CREATE INDEX tax_bank_statements_org_idx ON tax_bank_statements(organization_id);
CREATE INDEX tax_bank_lines_statement_idx ON tax_bank_lines(organization_id, statement_id);
CREATE INDEX tax_payee_rules_org_idx ON tax_payee_rules(organization_id);

CREATE TRIGGER tax_bank_statements_updated_at
  BEFORE UPDATE ON tax_bank_statements
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER tax_bank_lines_updated_at
  BEFORE UPDATE ON tax_bank_lines
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER tax_payee_rules_updated_at
  BEFORE UPDATE ON tax_payee_rules
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE tax_bank_statements ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_bank_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_payee_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read bank statements"
  ON tax_bank_statements FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));
CREATE POLICY "Members insert bank statements"
  ON tax_bank_statements FOR INSERT
  WITH CHECK (organization_id IN (SELECT user_org_ids()) AND created_by = auth.uid());
CREATE POLICY "Members update bank statements"
  ON tax_bank_statements FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));
CREATE POLICY "Members delete bank statements"
  ON tax_bank_statements FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members read bank lines"
  ON tax_bank_lines FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));
CREATE POLICY "Members insert bank lines"
  ON tax_bank_lines FOR INSERT
  WITH CHECK (organization_id IN (SELECT user_org_ids()) AND created_by = auth.uid());
CREATE POLICY "Members update bank lines"
  ON tax_bank_lines FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));
CREATE POLICY "Members delete bank lines"
  ON tax_bank_lines FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members read payee rules"
  ON tax_payee_rules FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));
CREATE POLICY "Members insert payee rules"
  ON tax_payee_rules FOR INSERT
  WITH CHECK (organization_id IN (SELECT user_org_ids()) AND created_by = auth.uid());
CREATE POLICY "Members update payee rules"
  ON tax_payee_rules FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));
CREATE POLICY "Members delete payee rules"
  ON tax_payee_rules FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

ALTER TABLE tax_ledger_lines
  ADD COLUMN IF NOT EXISTS bank_line_id text;
