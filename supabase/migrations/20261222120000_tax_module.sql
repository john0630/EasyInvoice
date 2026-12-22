-- Malaysia individual tax module: org-scoped tables, RLS, and private uploads.

CREATE TABLE tax_profiles (
  organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  mykad_or_passport text NOT NULL DEFAULT '',
  tin text NOT NULL DEFAULT '',
  resident boolean NOT NULL DEFAULT true,
  marital_status text NOT NULL DEFAULT 'single',
  assessment_type text NOT NULL DEFAULT 'separate',
  spouse_name text NOT NULL DEFAULT '',
  spouse_tin text NOT NULL DEFAULT '',
  spouse_has_income boolean NOT NULL DEFAULT false,
  spouse_disabled boolean NOT NULL DEFAULT false,
  alimony_paid numeric NOT NULL DEFAULT 0,
  disabled_self boolean NOT NULL DEFAULT false,
  dependents jsonb NOT NULL DEFAULT '[]'::jsonb,
  bank_name text NOT NULL DEFAULT '',
  bank_account text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tax_years (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  ya int NOT NULL,
  has_employment boolean NOT NULL DEFAULT false,
  has_business boolean NOT NULL DEFAULT false,
  has_other_income boolean NOT NULL DEFAULT false,
  form text NOT NULL DEFAULT 'BE',
  ea_gross numeric,
  ea_pcb numeric,
  ea_epf_employee numeric,
  ea_socso numeric,
  other_income numeric NOT NULL DEFAULT 0,
  rental_income numeric NOT NULL DEFAULT 0,
  dividend_from_resident_companies numeric NOT NULL DEFAULT 0,
  zakat_fitrah numeric NOT NULL DEFAULT 0,
  approved_donations numeric NOT NULL DEFAULT 0,
  capital_allowance numeric NOT NULL DEFAULT 0,
  zero_business_confirmed boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, ya)
);

CREATE TABLE tax_ledger_lines (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  id text NOT NULL,
  ya int NOT NULL,
  date date NOT NULL,
  description text NOT NULL DEFAULT '',
  amount numeric NOT NULL DEFAULT 0,
  kind text NOT NULL,
  tax_treatment text NOT NULL,
  relief_type text,
  source text NOT NULL DEFAULT 'manual',
  vault_file_id text,
  source_document_id text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id)
);

CREATE TABLE tax_vault_files (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  id text NOT NULL,
  ya int NOT NULL,
  original_filename text NOT NULL DEFAULT '',
  mime_type text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  relief_type text,
  date date,
  amount numeric,
  description text NOT NULL DEFAULT '',
  storage_path text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id)
);

CREATE TABLE tax_books (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  ya int NOT NULL,
  opening_cash numeric NOT NULL DEFAULT 0,
  opening_receivables numeric NOT NULL DEFAULT 0,
  opening_payables numeric NOT NULL DEFAULT 0,
  opening_assets numeric NOT NULL DEFAULT 0,
  opening_capital numeric NOT NULL DEFAULT 0,
  closing_receivables numeric NOT NULL DEFAULT 0,
  closing_payables numeric NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, ya)
);

CREATE INDEX tax_years_org_idx ON tax_years(organization_id);
CREATE INDEX tax_ledger_lines_org_idx ON tax_ledger_lines(organization_id);
CREATE INDEX tax_vault_files_org_idx ON tax_vault_files(organization_id);
CREATE INDEX tax_books_org_idx ON tax_books(organization_id);

CREATE TRIGGER tax_profiles_updated_at
  BEFORE UPDATE ON tax_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER tax_years_updated_at
  BEFORE UPDATE ON tax_years
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER tax_ledger_lines_updated_at
  BEFORE UPDATE ON tax_ledger_lines
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER tax_vault_files_updated_at
  BEFORE UPDATE ON tax_vault_files
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER tax_books_updated_at
  BEFORE UPDATE ON tax_books
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE tax_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_ledger_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_vault_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_books ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read tax profiles"
  ON tax_profiles FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members insert tax profiles"
  ON tax_profiles FOR INSERT
  WITH CHECK (
    organization_id IN (SELECT user_org_ids())
    AND created_by = auth.uid()
  );

CREATE POLICY "Members update tax profiles"
  ON tax_profiles FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members delete tax profiles"
  ON tax_profiles FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members read tax years"
  ON tax_years FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members insert tax years"
  ON tax_years FOR INSERT
  WITH CHECK (
    organization_id IN (SELECT user_org_ids())
    AND created_by = auth.uid()
  );

CREATE POLICY "Members update tax years"
  ON tax_years FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members delete tax years"
  ON tax_years FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members read tax ledger lines"
  ON tax_ledger_lines FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members insert tax ledger lines"
  ON tax_ledger_lines FOR INSERT
  WITH CHECK (
    organization_id IN (SELECT user_org_ids())
    AND created_by = auth.uid()
  );

CREATE POLICY "Members update tax ledger lines"
  ON tax_ledger_lines FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members delete tax ledger lines"
  ON tax_ledger_lines FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members read tax vault files"
  ON tax_vault_files FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members insert tax vault files"
  ON tax_vault_files FOR INSERT
  WITH CHECK (
    organization_id IN (SELECT user_org_ids())
    AND created_by = auth.uid()
  );

CREATE POLICY "Members update tax vault files"
  ON tax_vault_files FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members delete tax vault files"
  ON tax_vault_files FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members read tax books"
  ON tax_books FOR SELECT
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members insert tax books"
  ON tax_books FOR INSERT
  WITH CHECK (
    organization_id IN (SELECT user_org_ids())
    AND created_by = auth.uid()
  );

CREATE POLICY "Members update tax books"
  ON tax_books FOR UPDATE
  USING (organization_id IN (SELECT user_org_ids()));

CREATE POLICY "Members delete tax books"
  ON tax_books FOR DELETE
  USING (organization_id IN (SELECT user_org_ids()));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'tax-uploads',
  'tax-uploads',
  false,
  10485760,
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp'
  ]
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Members read tax uploads"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'tax-uploads'
    AND (storage.foldername(name))[1]::uuid IN (SELECT user_org_ids())
  );

CREATE POLICY "Members upload tax uploads"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'tax-uploads'
    AND (storage.foldername(name))[1]::uuid IN (SELECT user_org_ids())
  );

CREATE POLICY "Members update tax uploads"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'tax-uploads'
    AND (storage.foldername(name))[1]::uuid IN (SELECT user_org_ids())
  )
  WITH CHECK (
    bucket_id = 'tax-uploads'
    AND (storage.foldername(name))[1]::uuid IN (SELECT user_org_ids())
  );

CREATE POLICY "Members delete tax uploads"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'tax-uploads'
    AND (storage.foldername(name))[1]::uuid IN (SELECT user_org_ids())
  );
