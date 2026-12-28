import {
  isExpenseHead,
  type MaritalStatus,
  type NonDeductibleReason,
  type TaxAsset,
  type TaxForm,
  type UsageProfile,
} from "@yisuan/tax";
import { BROWSER_KEYS } from "./localDataTypes";
import {
  NON_DEDUCTIBLE_REASONS,
  normalizeAsset,
  normalizeUsageProfile,
} from "./taxAssetRecords";
import { schedulePersist } from "./localDataSync";
import { isSupabaseConfigured, supabase } from "./supabase";

export type TaxDependentRecord = {
  name: string;
  relationship: "child" | "parent" | "grandparent";
  date_of_birth: string;
  unmarried: boolean;
  studying: boolean;
  study_level: "none" | "pre_u" | "tertiary";
  disabled: boolean;
};

export type TaxProfile = {
  full_name: string;
  mykad_or_passport: string;
  tin: string;
  resident: boolean;
  marital_status: MaritalStatus;
  assessment_type: "separate";
  spouse_name: string;
  spouse_tin: string;
  spouse_has_income: boolean;
  spouse_disabled: boolean;
  alimony_paid: number;
  disabled_self: boolean;
  dependents: TaxDependentRecord[];
  bank_name: string;
  bank_account: string;
};

export type TaxYearStatus = "draft" | "in_progress" | "pack_ready";

export type TaxYearFile = {
  ya: number;
  has_employment: boolean;
  has_business: boolean;
  has_other_income: boolean;
  form: TaxForm;
  ea_gross: number | null;
  ea_pcb: number | null;
  ea_epf_employee: number | null;
  ea_socso: number | null;
  other_income: number;
  rental_income?: number;
  dividend_from_resident_companies: number;
  zakat_fitrah: number;
  approved_donations: number;
  /** Capital allowance typed in before the asset register; used only while the register is empty. */
  capital_allowance_manual_override: number;
  unabsorbed_ca_brought_forward: number;
  zero_business_confirmed: boolean;
  breastfeeding_eligible: boolean;
  childcare_eligible: boolean;
  housing_first_home: boolean;
  housing_spa_eligible: boolean;
  housing_first_three_yas: boolean;
  status: TaxYearStatus;
};

export type TaxLedgerKind =
  | "employment"
  | "business_income"
  | "business_expense"
  | "other_income"
  | "relief"
  | "personal"
  | "donation"
  | "zakat"
  | "pcb"
  | "capital_purchase"
  | "hp_instalment"
  | "drawing"
  | "capital_introduced"
  | "investment";

export type TaxTreatment = "taxable" | "exempt" | "relief" | "non_claimable";

export type TaxLedgerSource = "manual" | "upload" | "invoice_import" | "bank_statement";

export type TaxLedgerLine = {
  id: string;
  ya: number;
  date: string;
  description: string;
  amount: number;
  kind: TaxLedgerKind;
  tax_treatment: TaxTreatment;
  relief_type?: string | null;
  source: TaxLedgerSource;
  vault_file_id?: string | null;
  source_document_id?: string | null;
  expense_head?: string;
  statement_description?: string;
  claimed?: boolean;
  claimed_at?: string | null;
  usage_profile_id?: string | null;
  business_pct_override?: number | null;
  asset_id?: string | null;
  non_deductible_reason?: NonDeductibleReason | null;
  /** Bank statement line this record was posted from or reconciled to. */
  bank_line_id?: string | null;
};

export type TaxVaultFile = {
  id: string;
  ya: number;
  original_filename: string;
  mime_type: string;
  category: string;
  relief_type: string | null;
  date: string | null;
  amount: number | null;
  description: string;
  storage_path: string;
  expense_head?: string;
};

export type TaxBooks = {
  ya: number;
  opening_cash: number;
  opening_receivables: number;
  opening_payables: number;
  opening_assets: number;
  opening_capital: number;
  closing_receivables: number;
  closing_payables: number;
  /** Balance on the 31 December bank statement; null when not entered. */
  closing_bank_balance?: number | null;
};

export type TaxState = {
  profile: TaxProfile | null;
  years: TaxYearFile[];
  ledger: TaxLedgerLine[];
  vault: TaxVaultFile[];
  books: TaxBooks[];
  assets: TaxAsset[];
  usageProfiles: UsageProfile[];
};

export type TaxStorageBackend = "local" | "cloud";

export function taxStorageBackend(
  configured: boolean,
  orgId?: string | null,
): TaxStorageBackend {
  if (!configured) return "local";
  if (orgId !== undefined && (!orgId || orgId === "local")) return "local";
  return "cloud";
}

function emptyTaxState(): TaxState {
  return {
    profile: null,
    years: [],
    ledger: [],
    vault: [],
    books: [],
    assets: [],
    usageProfiles: [],
  };
}

function parseJson(raw: string | null): unknown {
  if (raw == null || raw === "") return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function readArray<T>(key: string): T[] {
  const parsed = parseJson(localStorage.getItem(key));
  return Array.isArray(parsed) ? (parsed as T[]) : [];
}

export const TAX_STATE_EVENT = "easy-invoice-tax-state";

export function notifyTaxStateChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(TAX_STATE_EVENT));
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
  schedulePersist();
  notifyTaxStateChanged();
}

let taxOrganizationId: string | null = null;
let cloudCache: TaxState = emptyTaxState();
let hydrateGeneration = 0;

export function setTaxOrganizationId(orgId: string | null): void {
  taxOrganizationId = orgId && orgId !== "local" ? orgId : null;
}

export function getTaxOrganizationId(): string | null {
  return taxOrganizationId;
}

function usingCloudTaxStorage(): boolean {
  return (
    taxStorageBackend(isSupabaseConfigured, taxOrganizationId ?? "local") ===
    "cloud"
  );
}

export function isCloudTaxStorage(): boolean {
  return usingCloudTaxStorage();
}

function cloudWriteError(error: unknown): Error {
  if (error instanceof Error) return error;
  if (error && typeof error === "object" && "message" in error) {
    return new Error(String((error as { message: unknown }).message));
  }
  return new Error(String(error));
}

function asNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asNullableNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function mapProfile(row: Record<string, unknown>): TaxProfile {
  return {
    full_name: asString(row.full_name),
    mykad_or_passport: asString(row.mykad_or_passport),
    tin: asString(row.tin),
    resident: Boolean(row.resident),
    marital_status: asString(row.marital_status, "single") as MaritalStatus,
    assessment_type: "separate",
    spouse_name: asString(row.spouse_name),
    spouse_tin: asString(row.spouse_tin),
    spouse_has_income: Boolean(row.spouse_has_income),
    spouse_disabled: Boolean(row.spouse_disabled),
    alimony_paid: asNumber(row.alimony_paid),
    disabled_self: Boolean(row.disabled_self),
    dependents: Array.isArray(row.dependents)
      ? (row.dependents as TaxDependentRecord[])
      : [],
    bank_name: asString(row.bank_name),
    bank_account: asString(row.bank_account),
  };
}

function mapYear(row: Record<string, unknown>): TaxYearFile {
  return {
    ya: asNumber(row.ya),
    has_employment: Boolean(row.has_employment),
    has_business: Boolean(row.has_business),
    has_other_income: Boolean(row.has_other_income),
    form: asString(row.form, "BE") as TaxForm,
    ea_gross: asNullableNumber(row.ea_gross),
    ea_pcb: asNullableNumber(row.ea_pcb),
    ea_epf_employee: asNullableNumber(row.ea_epf_employee),
    ea_socso: asNullableNumber(row.ea_socso),
    other_income: asNumber(row.other_income),
    rental_income: asNumber(row.rental_income),
    dividend_from_resident_companies: asNumber(row.dividend_from_resident_companies),
    zakat_fitrah: asNumber(row.zakat_fitrah),
    approved_donations: asNumber(row.approved_donations),
    capital_allowance_manual_override: asNumber(
      row.capital_allowance_manual_override ?? row.capital_allowance,
    ),
    unabsorbed_ca_brought_forward: asNumber(row.unabsorbed_ca_brought_forward),
    zero_business_confirmed: Boolean(row.zero_business_confirmed),
    breastfeeding_eligible: Boolean(row.breastfeeding_eligible),
    childcare_eligible: Boolean(row.childcare_eligible),
    housing_first_home: Boolean(row.housing_first_home),
    housing_spa_eligible: Boolean(row.housing_spa_eligible),
    housing_first_three_yas: Boolean(row.housing_first_three_yas),
    status: asString(row.status, "draft") as TaxYearStatus,
  };
}

function mapLedger(row: Record<string, unknown>): TaxLedgerLine {
  const expenseHead = asString(row.expense_head);
  return {
    id: asString(row.id),
    ya: asNumber(row.ya),
    date: asString(row.date),
    description: asString(row.description),
    amount: asNumber(row.amount),
    kind: asString(row.kind) as TaxLedgerKind,
    tax_treatment: asString(row.tax_treatment) as TaxTreatment,
    relief_type: row.relief_type == null ? null : asString(row.relief_type),
    source: asString(row.source, "manual") as TaxLedgerSource,
    vault_file_id: row.vault_file_id == null ? null : asString(row.vault_file_id),
    source_document_id:
      row.source_document_id == null ? null : asString(row.source_document_id),
    expense_head:
      asString(row.kind) === "capital_purchase"
        ? "capital_purchase"
        : asString(row.kind) === "personal"
          ? ""
          : isExpenseHead(expenseHead)
            ? expenseHead
            : "",
    statement_description: asString(row.statement_description).slice(0, 200),
    claimed: Boolean(row.claimed),
    claimed_at:
      Boolean(row.claimed) && asString(row.claimed_at)
        ? asString(row.claimed_at)
        : null,
    usage_profile_id: asString(row.usage_profile_id) || null,
    business_pct_override:
      asNullableNumber(row.business_pct_override) == null
        ? null
        : Math.min(Math.max(asNumber(row.business_pct_override), 0), 100),
    asset_id: asString(row.asset_id) || null,
    non_deductible_reason: NON_DEDUCTIBLE_REASONS.includes(
      row.non_deductible_reason as NonDeductibleReason,
    )
      ? (row.non_deductible_reason as NonDeductibleReason)
      : null,
    bank_line_id: asString(row.bank_line_id) || null,
  };
}

function mapVault(row: Record<string, unknown>): TaxVaultFile {
  return {
    id: asString(row.id),
    ya: asNumber(row.ya),
    original_filename: asString(row.original_filename),
    mime_type: asString(row.mime_type),
    category: asString(row.category),
    relief_type: row.relief_type == null ? null : asString(row.relief_type),
    date: row.date == null ? null : asString(row.date),
    amount: asNullableNumber(row.amount),
    description: asString(row.description),
    storage_path: asString(row.storage_path),
    expense_head: isExpenseHead(asString(row.expense_head))
      ? asString(row.expense_head)
      : "",
  };
}

function mapBooks(row: Record<string, unknown>): TaxBooks {
  return {
    ya: asNumber(row.ya),
    opening_cash: asNumber(row.opening_cash),
    opening_receivables: asNumber(row.opening_receivables),
    opening_payables: asNumber(row.opening_payables),
    opening_assets: asNumber(row.opening_assets),
    opening_capital: asNumber(row.opening_capital),
    closing_receivables: asNumber(row.closing_receivables),
    closing_payables: asNumber(row.closing_payables),
    closing_bank_balance: asNullableNumber(row.closing_bank_balance),
  };
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

async function writeCloudProfile(profile: TaxProfile): Promise<void> {
  const orgId = taxOrganizationId;
  if (!orgId) throw new Error("Tax organisation is not ready");
  const createdBy = await currentUserId();
  const { error } = await supabase.from("tax_profiles").upsert(
    {
      organization_id: orgId,
      ...profile,
      created_by: createdBy,
    },
    { onConflict: "organization_id" },
  );
  if (error) throw cloudWriteError(error);
}

async function writeCloudYear(year: TaxYearFile): Promise<void> {
  const orgId = taxOrganizationId;
  if (!orgId) throw new Error("Tax organisation is not ready");
  const createdBy = await currentUserId();
  const { error } = await supabase.from("tax_years").upsert(
    {
      organization_id: orgId,
      ya: year.ya,
      has_employment: year.has_employment,
      has_business: year.has_business,
      has_other_income: year.has_other_income,
      form: year.form,
      ea_gross: year.ea_gross,
      ea_pcb: year.ea_pcb,
      ea_epf_employee: year.ea_epf_employee,
      ea_socso: year.ea_socso,
      other_income: year.other_income,
      rental_income: year.rental_income ?? 0,
      dividend_from_resident_companies: year.dividend_from_resident_companies,
      zakat_fitrah: year.zakat_fitrah,
      approved_donations: year.approved_donations,
      capital_allowance: year.capital_allowance_manual_override,
      capital_allowance_manual_override: year.capital_allowance_manual_override,
      unabsorbed_ca_brought_forward: year.unabsorbed_ca_brought_forward,
      zero_business_confirmed: year.zero_business_confirmed,
      breastfeeding_eligible: year.breastfeeding_eligible,
      childcare_eligible: year.childcare_eligible,
      housing_first_home: year.housing_first_home,
      housing_spa_eligible: year.housing_spa_eligible,
      housing_first_three_yas: year.housing_first_three_yas,
      status: year.status,
      created_by: createdBy,
    },
    { onConflict: "organization_id,ya" },
  );
  if (error) throw cloudWriteError(error);
}

async function writeCloudLedgerLine(line: TaxLedgerLine): Promise<void> {
  const orgId = taxOrganizationId;
  if (!orgId) throw new Error("Tax organisation is not ready");
  const createdBy = await currentUserId();
  const { error } = await supabase.from("tax_ledger_lines").upsert(
    {
      organization_id: orgId,
      id: line.id,
      ya: line.ya,
      date: line.date,
      description: line.description,
      amount: line.amount,
      kind: line.kind,
      tax_treatment: line.tax_treatment,
      relief_type: line.relief_type ?? null,
      source: line.source,
      vault_file_id: line.vault_file_id ?? null,
      source_document_id: line.source_document_id ?? null,
      expense_head: line.expense_head ?? "",
      statement_description: line.statement_description ?? "",
      claimed: Boolean(line.claimed),
      claimed_at: line.claimed ? line.claimed_at ?? null : null,
      usage_profile_id: line.usage_profile_id ?? null,
      business_pct_override: line.business_pct_override ?? null,
      asset_id: line.asset_id ?? null,
      non_deductible_reason: line.non_deductible_reason ?? null,
      bank_line_id: line.bank_line_id ?? null,
      created_by: createdBy,
    },
    { onConflict: "organization_id,id" },
  );
  if (error) throw cloudWriteError(error);
}

async function deleteCloudLedgerLine(id: string): Promise<void> {
  const orgId = taxOrganizationId;
  if (!orgId) throw new Error("Tax organisation is not ready");
  const { error } = await supabase
    .from("tax_ledger_lines")
    .delete()
    .eq("organization_id", orgId)
    .eq("id", id);
  if (error) throw cloudWriteError(error);
}

async function writeCloudVaultFile(file: TaxVaultFile): Promise<void> {
  const orgId = taxOrganizationId;
  if (!orgId) throw new Error("Tax organisation is not ready");
  const createdBy = await currentUserId();
  const { error } = await supabase.from("tax_vault_files").upsert(
    {
      organization_id: orgId,
      id: file.id,
      ya: file.ya,
      original_filename: file.original_filename,
      mime_type: file.mime_type,
      category: file.category,
      relief_type: file.relief_type,
      date: file.date,
      amount: file.amount,
      description: file.description,
      storage_path: file.storage_path,
      expense_head: file.expense_head ?? "",
      created_by: createdBy,
    },
    { onConflict: "organization_id,id" },
  );
  if (error) throw cloudWriteError(error);
}

async function writeCloudBooks(books: TaxBooks): Promise<void> {
  const orgId = taxOrganizationId;
  if (!orgId) throw new Error("Tax organisation is not ready");
  const createdBy = await currentUserId();
  const { error } = await supabase.from("tax_books").upsert(
    {
      organization_id: orgId,
      ...books,
      created_by: createdBy,
    },
    { onConflict: "organization_id,ya" },
  );
  if (error) throw cloudWriteError(error);
}

async function writeCloudAsset(asset: TaxAsset): Promise<void> {
  const orgId = taxOrganizationId;
  if (!orgId) throw new Error("Tax organisation is not ready");
  const createdBy = await currentUserId();
  const { error } = await supabase.from("tax_assets").upsert(
    { organization_id: orgId, ...asset, created_by: createdBy },
    { onConflict: "organization_id,id" },
  );
  if (error) throw cloudWriteError(error);
}

async function writeCloudUsageProfile(profile: UsageProfile): Promise<void> {
  const orgId = taxOrganizationId;
  if (!orgId) throw new Error("Tax organisation is not ready");
  const createdBy = await currentUserId();
  const { error } = await supabase.from("tax_usage_profiles").upsert(
    { organization_id: orgId, ...profile, created_by: createdBy },
    { onConflict: "organization_id,id" },
  );
  if (error) throw cloudWriteError(error);
}

async function deleteCloudRow(
  table: "tax_assets" | "tax_usage_profiles",
  id: string,
): Promise<void> {
  const orgId = taxOrganizationId;
  if (!orgId) throw new Error("Tax organisation is not ready");
  const { error } = await supabase
    .from(table)
    .delete()
    .eq("organization_id", orgId)
    .eq("id", id);
  if (error) throw cloudWriteError(error);
}

function writeCloudCache(next: TaxState): void {
  cloudCache = next;
  notifyTaxStateChanged();
}

export async function hydrateTaxCloudState(orgId: string): Promise<TaxState> {
  const generation = ++hydrateGeneration;
  const requestedOrgId = orgId && orgId !== "local" ? orgId : null;
  setTaxOrganizationId(orgId);
  if (!usingCloudTaxStorage() || !requestedOrgId) {
    return loadTaxState();
  }

  const [
    profileRes,
    yearsRes,
    ledgerRes,
    vaultRes,
    booksRes,
    assetsRes,
    usageRes,
  ] = await Promise.all([
    supabase
      .from("tax_profiles")
      .select("*")
      .eq("organization_id", requestedOrgId)
      .maybeSingle(),
    supabase.from("tax_years").select("*").eq("organization_id", requestedOrgId),
    supabase
      .from("tax_ledger_lines")
      .select("*")
      .eq("organization_id", requestedOrgId),
    supabase
      .from("tax_vault_files")
      .select("*")
      .eq("organization_id", requestedOrgId),
    supabase.from("tax_books").select("*").eq("organization_id", requestedOrgId),
    supabase.from("tax_assets").select("*").eq("organization_id", requestedOrgId),
    supabase
      .from("tax_usage_profiles")
      .select("*")
      .eq("organization_id", requestedOrgId),
  ]);

  if (generation !== hydrateGeneration || taxOrganizationId !== requestedOrgId) {
    return loadTaxState();
  }

  const firstError =
    profileRes.error ??
    yearsRes.error ??
    ledgerRes.error ??
    vaultRes.error ??
    booksRes.error ??
    assetsRes.error ??
    usageRes.error;
  if (firstError) throw cloudWriteError(firstError);

  cloudCache = {
    profile: profileRes.data
      ? mapProfile(profileRes.data as Record<string, unknown>)
      : null,
    years: ((yearsRes.data ?? []) as Record<string, unknown>[]).map(mapYear),
    ledger: ((ledgerRes.data ?? []) as Record<string, unknown>[]).map(mapLedger),
    vault: ((vaultRes.data ?? []) as Record<string, unknown>[]).map(mapVault),
    books: ((booksRes.data ?? []) as Record<string, unknown>[]).map(mapBooks),
    assets: ((assetsRes.data ?? []) as Record<string, unknown>[]).map(normalizeAsset),
    usageProfiles: ((usageRes.data ?? []) as Record<string, unknown>[]).map(
      normalizeUsageProfile,
    ),
  };
  notifyTaxStateChanged();
  return cloudCache;
}

export function loadTaxState(): TaxState {
  if (usingCloudTaxStorage()) {
    return {
      profile: cloudCache.profile,
      years: [...cloudCache.years],
      ledger: [...cloudCache.ledger],
      vault: [...cloudCache.vault],
      books: [...cloudCache.books],
      assets: [...cloudCache.assets],
      usageProfiles: [...cloudCache.usageProfiles],
    };
  }

  const profileRaw = parseJson(localStorage.getItem(BROWSER_KEYS.taxProfile));
  return {
    profile:
      profileRaw && typeof profileRaw === "object"
        ? (profileRaw as TaxProfile)
        : null,
    years: readArray<Record<string, unknown>>(BROWSER_KEYS.taxYears).map(mapYear),
    ledger: readArray<Record<string, unknown>>(BROWSER_KEYS.taxLedger).map(mapLedger),
    vault: readArray<Record<string, unknown>>(BROWSER_KEYS.taxVault).map(mapVault),
    books: readArray<TaxBooks>(BROWSER_KEYS.taxBooks),
    assets: readArray<Record<string, unknown>>(BROWSER_KEYS.taxAssets).map(normalizeAsset),
    usageProfiles: readArray<Record<string, unknown>>(BROWSER_KEYS.taxUsageProfiles).map(
      normalizeUsageProfile,
    ),
  };
}

function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  const next = items.filter((existing) => existing.id !== item.id);
  next.push(item);
  return next;
}

export async function saveTaxAsset(asset: TaxAsset): Promise<void> {
  const normalised = normalizeAsset(asset as unknown as Record<string, unknown>);
  if (usingCloudTaxStorage()) {
    await writeCloudAsset(normalised);
    writeCloudCache({ ...cloudCache, assets: upsertById(cloudCache.assets, normalised) });
    return;
  }
  const assets = readArray<Record<string, unknown>>(BROWSER_KEYS.taxAssets).map(normalizeAsset);
  writeJson(BROWSER_KEYS.taxAssets, upsertById(assets, normalised));
}

export async function deleteTaxAsset(id: string): Promise<void> {
  if (usingCloudTaxStorage()) {
    await deleteCloudRow("tax_assets", id);
    writeCloudCache({
      ...cloudCache,
      assets: cloudCache.assets.filter((item) => item.id !== id),
    });
    return;
  }
  const assets = readArray<Record<string, unknown>>(BROWSER_KEYS.taxAssets)
    .map(normalizeAsset)
    .filter((item) => item.id !== id);
  writeJson(BROWSER_KEYS.taxAssets, assets);
}

export async function saveUsageProfile(profile: UsageProfile): Promise<void> {
  const normalised = normalizeUsageProfile(profile as unknown as Record<string, unknown>);
  if (usingCloudTaxStorage()) {
    await writeCloudUsageProfile(normalised);
    writeCloudCache({
      ...cloudCache,
      usageProfiles: upsertById(cloudCache.usageProfiles, normalised),
    });
    return;
  }
  const profiles = readArray<Record<string, unknown>>(BROWSER_KEYS.taxUsageProfiles).map(
    normalizeUsageProfile,
  );
  writeJson(BROWSER_KEYS.taxUsageProfiles, upsertById(profiles, normalised));
}

export async function deleteUsageProfile(id: string): Promise<void> {
  if (usingCloudTaxStorage()) {
    await deleteCloudRow("tax_usage_profiles", id);
    writeCloudCache({
      ...cloudCache,
      usageProfiles: cloudCache.usageProfiles.filter((item) => item.id !== id),
    });
    return;
  }
  const profiles = readArray<Record<string, unknown>>(BROWSER_KEYS.taxUsageProfiles)
    .map(normalizeUsageProfile)
    .filter((item) => item.id !== id);
  writeJson(BROWSER_KEYS.taxUsageProfiles, profiles);
}

export async function saveTaxProfile(profile: TaxProfile): Promise<void> {
  if (usingCloudTaxStorage()) {
    await writeCloudProfile(profile);
    writeCloudCache({ ...cloudCache, profile });
    return;
  }
  writeJson(BROWSER_KEYS.taxProfile, profile);
}

export async function saveTaxYear(year: TaxYearFile): Promise<void> {
  if (usingCloudTaxStorage()) {
    await writeCloudYear(year);
    const years = [...cloudCache.years];
    const idx = years.findIndex((item) => item.ya === year.ya);
    if (idx >= 0) years[idx] = year;
    else years.push(year);
    writeCloudCache({ ...cloudCache, years });
    return;
  }
  const years = readArray<TaxYearFile>(BROWSER_KEYS.taxYears);
  const idx = years.findIndex((item) => item.ya === year.ya);
  if (idx >= 0) years[idx] = year;
  else years.push(year);
  writeJson(BROWSER_KEYS.taxYears, years);
}

export async function saveLedgerLine(line: TaxLedgerLine): Promise<void> {
  const normalised = mapLedger(line as unknown as Record<string, unknown>);
  if (usingCloudTaxStorage()) {
    await writeCloudLedgerLine(normalised);
    const ledger = [...cloudCache.ledger];
    const idx = ledger.findIndex((item) => item.id === normalised.id);
    if (idx >= 0) ledger[idx] = normalised;
    else ledger.push(normalised);
    writeCloudCache({ ...cloudCache, ledger });
    return;
  }
  const ledger = readArray<Record<string, unknown>>(BROWSER_KEYS.taxLedger).map(
    mapLedger,
  );
  const idx = ledger.findIndex((item) => item.id === normalised.id);
  if (idx >= 0) ledger[idx] = normalised;
  else ledger.push(normalised);
  writeJson(BROWSER_KEYS.taxLedger, ledger);
}

export async function deleteLedgerLine(id: string): Promise<void> {
  if (usingCloudTaxStorage()) {
    await deleteCloudLedgerLine(id);
    writeCloudCache({
      ...cloudCache,
      ledger: cloudCache.ledger.filter((item) => item.id !== id),
    });
    return;
  }
  const ledger = readArray<TaxLedgerLine>(BROWSER_KEYS.taxLedger).filter(
    (item) => item.id !== id,
  );
  writeJson(BROWSER_KEYS.taxLedger, ledger);
}

async function deleteCloudVaultFile(id: string): Promise<void> {
  const orgId = taxOrganizationId;
  if (!orgId) throw new Error("Tax organisation is not ready");
  const { error } = await supabase
    .from("tax_vault_files")
    .delete()
    .eq("organization_id", orgId)
    .eq("id", id);
  if (error) throw cloudWriteError(error);
}

export async function deleteTaxVaultFile(id: string): Promise<void> {
  if (usingCloudTaxStorage()) {
    await deleteCloudVaultFile(id);
    writeCloudCache({
      ...cloudCache,
      vault: cloudCache.vault.filter((item) => item.id !== id),
    });
    return;
  }
  const vault = readArray<TaxVaultFile>(BROWSER_KEYS.taxVault).filter(
    (item) => item.id !== id,
  );
  writeJson(BROWSER_KEYS.taxVault, vault);
}

export async function saveTaxVaultFile(file: TaxVaultFile): Promise<void> {
  const normalised = mapVault(file as unknown as Record<string, unknown>);
  if (usingCloudTaxStorage()) {
    await writeCloudVaultFile(normalised);
    const vault = [...cloudCache.vault];
    const idx = vault.findIndex((item) => item.id === normalised.id);
    if (idx >= 0) vault[idx] = normalised;
    else vault.push(normalised);
    writeCloudCache({ ...cloudCache, vault });
    return;
  }
  const vault = readArray<Record<string, unknown>>(BROWSER_KEYS.taxVault).map(
    mapVault,
  );
  const idx = vault.findIndex((item) => item.id === normalised.id);
  if (idx >= 0) vault[idx] = normalised;
  else vault.push(normalised);
  writeJson(BROWSER_KEYS.taxVault, vault);
}

export async function saveTaxBooks(books: TaxBooks): Promise<void> {
  if (usingCloudTaxStorage()) {
    await writeCloudBooks(books);
    const all = [...cloudCache.books];
    const idx = all.findIndex((item) => item.ya === books.ya);
    if (idx >= 0) all[idx] = books;
    else all.push(books);
    writeCloudCache({ ...cloudCache, books: all });
    return;
  }
  const all = readArray<TaxBooks>(BROWSER_KEYS.taxBooks);
  const idx = all.findIndex((item) => item.ya === books.ya);
  if (idx >= 0) all[idx] = books;
  else all.push(books);
  writeJson(BROWSER_KEYS.taxBooks, all);
}
