import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BROWSER_KEYS } from "./localDataTypes";

const ORG_ID = "11111111-1111-4111-8111-111111111111";

const mock = vi.hoisted(() => ({
  tables: {
    tax_profiles: { data: null as unknown, error: null as { message: string } | null },
    tax_years: { data: [] as unknown[], error: null as { message: string } | null },
    tax_ledger_lines: { data: [] as unknown[], error: null as { message: string } | null },
    tax_vault_files: { data: [] as unknown[], error: null as { message: string } | null },
    tax_books: { data: [] as unknown[], error: null as { message: string } | null },
  },
  upsertError: null as { message: string } | null,
  eqs: [] as Array<{ table: string; column: string; value: string }>,
  hold: false,
  waiters: [] as Array<() => void>,
  profilesByOrg: {} as Record<string, unknown>,
}));

vi.mock("./supabase", () => {
  const waitIfHeld = async () => {
    if (!mock.hold) return;
    await new Promise<void>((resolve) => {
      mock.waiters.push(resolve);
    });
  };
  const from = (table: string) => {
    let orgId: string | null = null;
    const builder = {
      select: () => builder,
      eq: (column: string, value: string) => {
        mock.eqs.push({ table, column, value });
        if (column === "organization_id") orgId = value;
        return builder;
      },
      maybeSingle: async () => {
        await waitIfHeld();
        if (table === "tax_profiles" && orgId && mock.profilesByOrg[orgId]) {
          return { data: mock.profilesByOrg[orgId], error: null };
        }
        const row = mock.tables[table as keyof typeof mock.tables];
        return { data: row?.data ?? null, error: row?.error ?? null };
      },
      upsert: async () => ({ error: mock.upsertError }),
      delete: () => builder,
      then: (
        resolve: (value: { data: unknown; error: { message: string } | null }) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => {
        return waitIfHeld()
          .then(() => {
            const row = mock.tables[table as keyof typeof mock.tables] ?? {
              data: [],
              error: null,
            };
            return {
              data: Array.isArray(row.data) ? row.data : [],
              error: row.error,
            };
          })
          .then(resolve, reject);
      },
    };
    return builder;
  };

  return {
    isSupabaseConfigured: true,
    supabase: {
      from,
      auth: {
        getUser: async () => ({ data: { user: { id: "user-1" } } }),
      },
    },
  };
});

import {
  hydrateTaxCloudState,
  loadTaxState,
  saveTaxProfile,
  setTaxOrganizationId,
  taxStorageBackend,
  type TaxProfile,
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

describe("cloud tax storage", () => {
  beforeEach(() => {
    installMemoryStorage();
    mock.upsertError = null;
    mock.eqs = [];
    mock.hold = false;
    mock.waiters = [];
    mock.profilesByOrg = {};
    mock.tables.tax_profiles = { data: null, error: null };
    mock.tables.tax_years = { data: [], error: null };
    mock.tables.tax_ledger_lines = { data: [], error: null };
    mock.tables.tax_vault_files = { data: [], error: null };
    mock.tables.tax_books = { data: [], error: null };
    setTaxOrganizationId(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("falls back to local storage when the organisation id is local", async () => {
    expect(taxStorageBackend(true, "local")).toBe("local");
    setTaxOrganizationId("local");
    await saveTaxProfile(sampleProfile);
    expect(JSON.parse(localStorage.getItem(BROWSER_KEYS.taxProfile)!)).toEqual(
      sampleProfile,
    );
    expect(loadTaxState().profile).toEqual(sampleProfile);
  });

  it("hydrates mapped cloud rows for the current organisation", async () => {
    mock.tables.tax_profiles = {
      data: {
        organization_id: ORG_ID,
        ...sampleProfile,
        alimony_paid: "0",
      },
      error: null,
    };
    mock.tables.tax_years = {
      data: [
        {
          organization_id: ORG_ID,
          ya: 2026,
          has_employment: true,
          has_business: false,
          has_other_income: false,
          form: "BE",
          ea_gross: "60000",
          ea_pcb: "1000",
          ea_epf_employee: null,
          ea_socso: null,
          other_income: "0",
          rental_income: "0",
          dividend_from_resident_companies: "0",
          zakat_fitrah: "0",
          approved_donations: "0",
          capital_allowance: "0",
          zero_business_confirmed: false,
          status: "pack_ready",
        },
      ],
      error: null,
    };
    mock.tables.tax_ledger_lines = {
      data: [
        {
          organization_id: ORG_ID,
          id: "wizard-2026-relief-lifestyle",
          ya: 2026,
          date: "2026-12-22",
          description: "Lifestyle",
          amount: "200",
          kind: "relief",
          tax_treatment: "relief",
          relief_type: "lifestyle",
          source: "manual",
          vault_file_id: null,
          source_document_id: null,
        },
      ],
      error: null,
    };

    const state = await hydrateTaxCloudState(ORG_ID);

    expect(mock.eqs).toContainEqual({
      table: "tax_profiles",
      column: "organization_id",
      value: ORG_ID,
    });
    expect(state.profile?.full_name).toBe("Amina");
    expect(state.years[0]).toMatchObject({
      ya: 2026,
      form: "BE",
      ea_gross: 60000,
      ea_pcb: 1000,
      status: "pack_ready",
    });
    expect(state.ledger[0]).toMatchObject({
      id: "wizard-2026-relief-lifestyle",
      amount: 200,
      kind: "relief",
    });
    expect(loadTaxState().profile?.tin).toBe("IG123");
  });

  it("maps the closing bank balance and keeps a missing one as null", async () => {
    const booksRow = {
      organization_id: ORG_ID,
      opening_cash: "0",
      opening_receivables: "0",
      opening_payables: "0",
      opening_assets: "0",
      opening_capital: "0",
      closing_receivables: "0",
      closing_payables: "0",
    };
    mock.tables.tax_books = {
      data: [
        { ...booksRow, ya: 2026, closing_bank_balance: "22571.32" },
        { ...booksRow, ya: 2025, closing_bank_balance: null },
      ],
      error: null,
    };

    const state = await hydrateTaxCloudState(ORG_ID);

    expect(state.books.find((item) => item.ya === 2026)?.closing_bank_balance).toBe(22571.32);
    expect(state.books.find((item) => item.ya === 2025)?.closing_bank_balance).toBeNull();
  });

  it("throws and leaves the cache unchanged when a cloud save fails", async () => {
    await hydrateTaxCloudState(ORG_ID);
    mock.upsertError = { message: "write failed" };

    await expect(saveTaxProfile(sampleProfile)).rejects.toThrow(/write failed/);
    expect(loadTaxState().profile).toBeNull();
  });

  it("ignores a stale hydrate after the active organisation changes", async () => {
    const otherOrg = "22222222-2222-4222-8222-222222222222";
    mock.profilesByOrg = {
      [ORG_ID]: { organization_id: ORG_ID, ...sampleProfile },
      [otherOrg]: {
        organization_id: otherOrg,
        ...sampleProfile,
        full_name: "Other Org",
        tin: "IG999",
      },
    };
    mock.hold = true;
    const stale = hydrateTaxCloudState(ORG_ID);
    await Promise.resolve();
    expect(mock.waiters.length).toBeGreaterThan(0);

    mock.hold = false;
    await hydrateTaxCloudState(otherOrg);
    mock.waiters.splice(0).forEach((release) => release());
    await stale;

    expect(loadTaxState().profile?.full_name).toBe("Other Org");
    expect(loadTaxState().profile?.tin).toBe("IG999");
  });
});
