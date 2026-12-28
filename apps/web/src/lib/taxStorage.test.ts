import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BROWSER_KEYS } from "./localDataTypes";
import { normalizeBusiness, upsertBusiness } from "./localCatalog";
import { OTHER_PARTY_IMPORT_BLOCKED, importDocumentAsBusinessIncome } from "./taxImport";
import {
  deleteTaxAsset,
  deleteUsageProfile,
  loadTaxState,
  saveTaxAsset,
  saveUsageProfile,
  saveLedgerLine,
  saveTaxProfile,
  saveTaxYear,
  taxStorageBackend,
  type TaxProfile,
  type TaxYearFile,
} from "./taxStorage";

const sampleProfile: TaxProfile = {
  full_name: "Amina",
  mykad_or_passport: "900101015555",
  tin: "IG123",
  resident: true,
  marital_status: "single",
  assessment_type: "separate",
  spouse_name: "",
  spouse_tin: "",
  spouse_has_income: false,
  spouse_disabled: false,
  alimony_paid: 0,
  disabled_self: false,
  dependents: [],
  bank_name: "",
  bank_account: "",
};

function sampleYear(
  overrides: Partial<TaxYearFile> & Pick<TaxYearFile, "form" | "status">,
): TaxYearFile {
  return {
    ya: 2026,
    has_employment: true,
    has_business: overrides.form === "B",
    has_other_income: false,
    ea_gross: null,
    ea_pcb: null,
    ea_epf_employee: null,
    ea_socso: null,
    other_income: 0,
    dividend_from_resident_companies: 0,
    zakat_fitrah: 0,
    approved_donations: 0,
    capital_allowance_manual_override: 0,
    unabsorbed_ca_brought_forward: 0,
    zero_business_confirmed: false,
    breastfeeding_eligible: false,
    childcare_eligible: false,
    housing_first_home: false,
    housing_spa_eligible: false,
    housing_first_three_yas: false,
    ...overrides,
  };
}

function installMemoryStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  });
}

describe("taxStorageBackend", () => {
  it("uses local storage when Supabase is not configured", () => {
    expect(taxStorageBackend(false)).toBe("local");
  });

  it("uses cloud storage when Supabase is configured", () => {
    expect(taxStorageBackend(true)).toBe("cloud");
  });
});

describe("taxStorage", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves, reloads, and deletes assets and usage profiles", async () => {
    await saveTaxAsset({
      id: "car",
      name: "Honda City",
      asset_class: "motor_vehicle",
      acquired_on: "2026-03-01",
      cost: 120000,
      ownership: "own_name",
      paid_from: "personal",
      vehicle: { commercial_licensed: false, condition: "new", registration_no: "VKM1" },
      financing: {
        type: "hire_purchase",
        deposit: 12000,
        amount_financed: 108000,
        total_interest: 9600,
        instalments: 48,
        first_instalment_on: "2026-04-01",
        interest_method: "straight_line",
        actual_interest_by_ya: [],
      },
      small_value_claim: false,
      depreciation: { method: "straight_line", useful_life_years: 5 },
      opening_position: null,
      disposal: null,
      notes: "",
    });
    await saveUsageProfile({
      id: "car-use",
      name: "Honda City",
      kind: "vehicle",
      asset_id: "car",
      years: [
        {
          ya: 2026,
          method: "odometer",
          business_pct: 70,
          odometer_start: 10000,
          odometer_end: 30000,
          business_km: 14000,
          basis_note: "",
          vault_file_id: null,
        },
      ],
    });
    await saveLedgerLine({
      id: "petrol",
      ya: 2026,
      date: "2026-05-01",
      description: "Petrol",
      amount: 300,
      kind: "business_expense",
      tax_treatment: "taxable",
      source: "manual",
      usage_profile_id: "car-use",
      non_deductible_reason: null,
    });

    const state = loadTaxState();
    expect(state.assets[0]).toMatchObject({ id: "car", financing: { amount_financed: 108000 } });
    expect(state.usageProfiles[0].years[0]).toMatchObject({ method: "odometer", business_km: 14000 });
    expect(state.ledger[0].usage_profile_id).toBe("car-use");
    expect(JSON.parse(localStorage.getItem(BROWSER_KEYS.taxAssets) ?? "[]")).toHaveLength(1);

    await deleteTaxAsset("car");
    await deleteUsageProfile("car-use");
    expect(loadTaxState().assets).toEqual([]);
    expect(loadTaxState().usageProfiles).toEqual([]);
  });

  it("reads a pre-register year file's capital allowance as the manual override", () => {
    localStorage.setItem(
      BROWSER_KEYS.taxYears,
      JSON.stringify([{ ...sampleYear({ form: "B", status: "draft" }), capital_allowance: 2500, capital_allowance_manual_override: undefined }]),
    );
    expect(loadTaxState().years[0].capital_allowance_manual_override).toBe(2500);
  });

  it("loads empty tax state when keys are missing", () => {
    expect(loadTaxState()).toEqual({
      profile: null,
      years: [],
      ledger: [],
      vault: [],
      books: [],
      assets: [],
      usageProfiles: [],
    });
  });

  it("saves a tax profile to the profile browser key", () => {
    saveTaxProfile(sampleProfile);
    expect(loadTaxState().profile).toEqual(sampleProfile);
    expect(JSON.parse(localStorage.getItem(BROWSER_KEYS.taxProfile)!)).toEqual(
      sampleProfile,
    );
  });

  it("upserts a tax year by ya", () => {
    saveTaxYear(sampleYear({ form: "BE", status: "draft" }));
    saveTaxYear(sampleYear({ form: "B", status: "in_progress" }));
    expect(loadTaxState().years).toHaveLength(1);
    expect(loadTaxState().years[0]?.form).toBe("B");
  });

  it("loads older ledger JSON without expense head fields as blank", () => {
    localStorage.setItem(
      BROWSER_KEYS.taxLedger,
      JSON.stringify([
        {
          id: "line-old",
          ya: 2026,
          date: "2026-03-29",
          description: "self-billed SBI-0001",
          amount: 53000,
          kind: "business_expense",
          tax_treatment: "taxable",
          source: "invoice_import",
        },
      ]),
    );
    expect(loadTaxState().ledger[0]).toMatchObject({
      id: "line-old",
      expense_head: "",
      statement_description: "",
      claimed: false,
      claimed_at: null,
    });
  });

  it("saves whether an expense has been claimed and paid to the payer", async () => {
    await saveLedgerLine({
      id: "line-claimed",
      ya: 2026,
      date: "2026-12-17",
      description: "Laptop screen",
      amount: 215.22,
      kind: "business_expense",
      tax_treatment: "taxable",
      source: "manual",
      claimed: true,
      claimed_at: "2026-12-23T02:15:00.000Z",
    });
    expect(loadTaxState().ledger[0]).toMatchObject({
      id: "line-claimed",
      claimed: true,
      claimed_at: "2026-12-23T02:15:00.000Z",
    });
  });

  it("upserts a ledger line by id", () => {
    saveLedgerLine({
      id: "line-1",
      ya: 2026,
      date: "2026-01-01",
      description: "Sale",
      amount: 100,
      kind: "business_income",
      tax_treatment: "taxable",
      source: "manual",
    });
    saveLedgerLine({
      id: "line-1",
      ya: 2026,
      date: "2026-01-01",
      description: "Sale updated",
      amount: 120,
      kind: "business_income",
      tax_treatment: "taxable",
      source: "manual",
    });
    expect(loadTaxState().ledger).toHaveLength(1);
    expect(loadTaxState().ledger[0]?.amount).toBe(120);
  });
});

describe("importDocumentAsBusinessIncome", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves an imported invoice as business income", async () => {
    await saveTaxYear(sampleYear({ form: "B", status: "in_progress" }));
    const result = await importDocumentAsBusinessIncome(
      {
        id: "inv-1",
        kind: "invoice",
        number: "INV-0001",
        issue_date: "2026-03-15",
        grand_total: 1500,
        amount_paid: null,
      },
      2026,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.line).toMatchObject({
      kind: "business_income",
      tax_treatment: "taxable",
      source: "invoice_import",
      source_document_id: "inv-1",
      amount: 1500,
      description: "invoice INV-0001",
      date: "2026-03-15",
    });
    expect(loadTaxState().ledger).toHaveLength(1);
  });

  it("blocks a duplicate import and returns the existing line id", async () => {
    await saveTaxYear(sampleYear({ form: "B", status: "in_progress" }));
    await importDocumentAsBusinessIncome(
      {
        id: "inv-1",
        kind: "invoice",
        number: "INV-0001",
        issue_date: "2026-03-15",
        grand_total: 1500,
        amount_paid: null,
      },
      2026,
    );
    const existingId = loadTaxState().ledger[0]?.id;
    const result = await importDocumentAsBusinessIncome(
      {
        id: "inv-1",
        kind: "invoice",
        number: "INV-0001",
        issue_date: "2026-03-15",
        grand_total: 1500,
        amount_paid: null,
      },
      2026,
    );
    expect(result).toEqual({
      ok: false,
      reason: "Already imported",
      existingLineId: existingId,
    });
    expect(loadTaxState().ledger).toHaveLength(1);
  });

  it("blocks import when issue_date year is not the YA", async () => {
    const result = await importDocumentAsBusinessIncome(
      {
        id: "inv-2025",
        kind: "invoice",
        number: "INV-2025",
        issue_date: "2025-12-29",
        grand_total: 18.7,
        amount_paid: null,
      },
      2026,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toMatch(/2026/);
    expect(loadTaxState().ledger).toHaveLength(0);
  });

  it("imports a receipt using grand_total when amount_paid is 0", async () => {
    await saveTaxYear(sampleYear({ form: "B", status: "in_progress" }));
    const result = await importDocumentAsBusinessIncome(
      {
        id: "rec-1",
        kind: "receipt",
        number: "RCP-0001",
        issue_date: "2026-04-01",
        grand_total: 800,
        amount_paid: 0,
      },
      2026,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.line.amount).toBe(800);
  });

  it("blocks an invoice issued for a business that belongs to someone else", async () => {
    await saveTaxYear(sampleYear({ form: "B", status: "in_progress" }));
    upsertBusiness(normalizeBusiness({ id: "friend", name: "Friend", owned_by_me: false }));
    const result = await importDocumentAsBusinessIncome(
      {
        id: "inv-1",
        kind: "invoice",
        number: "INV-0001",
        issue_date: "2026-03-15",
        grand_total: 1500,
        amount_paid: null,
        business_id: "friend",
      },
      2026,
    );
    expect(result).toEqual({ ok: false, reason: OTHER_PARTY_IMPORT_BLOCKED });
    expect(loadTaxState().ledger).toHaveLength(0);
  });

  it("blocks invoice import on a Form BE file", async () => {
    await saveTaxYear(sampleYear({ form: "BE", status: "in_progress" }));
    const result = await importDocumentAsBusinessIncome(
      {
        id: "inv-1",
        kind: "invoice",
        number: "INV-0001",
        issue_date: "2026-03-15",
        grand_total: 1500,
        amount_paid: null,
      },
      2026,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toMatch(/Form B/);
    expect(loadTaxState().ledger).toHaveLength(0);
  });
});
