-- Self-billed invoices and suppliers, separate from ordinary documents.

ALTER TABLE organization_settings
  ADD COLUMN IF NOT EXISTS seller_tin text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seller_registration_no text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seller_sst_no text NOT NULL DEFAULT 'NA',
  ADD COLUMN IF NOT EXISTS seller_city text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seller_postcode text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seller_state text NOT NULL DEFAULT '14',
  ADD COLUMN IF NOT EXISTS seller_country text NOT NULL DEFAULT 'MYS',
  ADD COLUMN IF NOT EXISTS self_billed_prefix text NOT NULL DEFAULT 'SBI',
  ADD COLUMN IF NOT EXISTS next_self_billed_number int NOT NULL DEFAULT 1;

CREATE TABLE self_billed_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  business_id text,
  number text NOT NULL DEFAULT '',
  issue_date date NOT NULL DEFAULT CURRENT_DATE,
  currency text NOT NULL DEFAULT 'MYR',
  exchange_rate numeric NOT NULL DEFAULT 1,
  scenario text NOT NULL DEFAULT 'other',
  supplier_reference text NOT NULL DEFAULT '',
  payment_mode text NOT NULL DEFAULT '',
  payment_terms text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft',
  buyer jsonb NOT NULL DEFAULT '{}'::jsonb,
  supplier jsonb NOT NULL DEFAULT '{}'::jsonb,
  line_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_excluding_tax numeric NOT NULL DEFAULT 0,
  total_tax_amount numeric NOT NULL DEFAULT 0,
  total_including_tax numeric NOT NULL DEFAULT 0,
  total_payable_amount numeric NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX self_billed_invoices_org_idx ON self_billed_invoices(organization_id);
CREATE INDEX suppliers_org_idx ON suppliers(organization_id);

ALTER TABLE self_billed_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read self-billed invoices"
  ON self_billed_invoices FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members insert self-billed invoices"
  ON self_billed_invoices FOR INSERT
  WITH CHECK (
    organization_id IN (SELECT user_org_ids())
    AND created_by = auth.uid()
  );

CREATE POLICY "Members update self-billed invoices"
  ON self_billed_invoices FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members delete self-billed invoices"
  ON self_billed_invoices FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members read suppliers"
  ON suppliers FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members insert suppliers"
  ON suppliers FOR INSERT
  WITH CHECK (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members update suppliers"
  ON suppliers FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members delete suppliers"
  ON suppliers FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE TRIGGER self_billed_invoices_updated_at
  BEFORE UPDATE ON self_billed_invoices
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER suppliers_updated_at
  BEFORE UPDATE ON suppliers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
