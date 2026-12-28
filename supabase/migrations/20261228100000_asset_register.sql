-- Asset register, usage profiles, and business-use apportionment.

CREATE TABLE tax_assets (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  id text NOT NULL,
  name text NOT NULL DEFAULT '',
  asset_class text NOT NULL DEFAULT 'other',
  acquired_on date,
  cost numeric NOT NULL DEFAULT 0,
  ownership text NOT NULL DEFAULT 'own_name',
  paid_from text NOT NULL DEFAULT 'business',
  vehicle jsonb,
  financing jsonb NOT NULL DEFAULT '{"type":"cash"}'::jsonb,
  small_value_claim boolean NOT NULL DEFAULT false,
  depreciation jsonb NOT NULL DEFAULT '{"method":"straight_line","useful_life_years":5}'::jsonb,
  opening_position jsonb,
  disposal jsonb,
  vault_file_id text,
  source_ledger_line_id text,
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id)
);

CREATE TABLE tax_usage_profiles (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  id text NOT NULL,
  name text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'other',
  asset_id text,
  years jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id)
);

CREATE INDEX tax_assets_org_idx ON tax_assets(organization_id);
CREATE INDEX tax_usage_profiles_org_idx ON tax_usage_profiles(organization_id);

CREATE TRIGGER tax_assets_updated_at
  BEFORE UPDATE ON tax_assets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER tax_usage_profiles_updated_at
  BEFORE UPDATE ON tax_usage_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE tax_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_usage_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read tax assets"
  ON tax_assets FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members insert tax assets"
  ON tax_assets FOR INSERT
  WITH CHECK (
    organization_id IN (SELECT user_org_ids())
    AND created_by = auth.uid()
  );

CREATE POLICY "Members update tax assets"
  ON tax_assets FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members delete tax assets"
  ON tax_assets FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members read tax usage profiles"
  ON tax_usage_profiles FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members insert tax usage profiles"
  ON tax_usage_profiles FOR INSERT
  WITH CHECK (
    organization_id IN (SELECT user_org_ids())
    AND created_by = auth.uid()
  );

CREATE POLICY "Members update tax usage profiles"
  ON tax_usage_profiles FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members delete tax usage profiles"
  ON tax_usage_profiles FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

ALTER TABLE tax_ledger_lines
  ADD COLUMN IF NOT EXISTS usage_profile_id text,
  ADD COLUMN IF NOT EXISTS business_pct_override numeric,
  ADD COLUMN IF NOT EXISTS asset_id text,
  ADD COLUMN IF NOT EXISTS non_deductible_reason text;

ALTER TABLE tax_years
  ADD COLUMN IF NOT EXISTS unabsorbed_ca_brought_forward numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS capital_allowance_manual_override numeric;

UPDATE tax_years
  SET capital_allowance_manual_override = capital_allowance
  WHERE capital_allowance_manual_override IS NULL;
