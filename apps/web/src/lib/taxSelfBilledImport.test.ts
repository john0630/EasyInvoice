import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeBusiness, upsertBusiness } from "./localCatalog";
import { OTHER_PARTY_IMPORT_BLOCKED } from "./taxImport";
import {
  FORM_BE_SELF_BILLED_IMPORT_BLOCKED,
  buildImportedSelfBilledExpenseLine,
  canImportSelfBilledExpense,
  importSelfBilledAsBusinessExpense,
} from "./taxSelfBilledImport";
import {
  loadTaxState,
  saveTaxYear,
  type TaxYearFile,
} from "./taxStorage";

const readyInvoice = {
  id: "sbi-1",
  number: "SBI-0001",
  issue_date: "2026-05-01",
  status: "ready" as const,
  total_payable_amount: 244.4,
  currency: "MYR",
  exchange_rate: 1,
  scenario: "other" as const,
  supplier_reference: "",
  payment_mode: "",
  payment_terms: "",
  buyer: {
    name: "Amina",
    tin: "IG123",
    registration_no: "",
    sst_no: "",
    email: "",
    contact_number: "",
    address_line: "",
    city: "",
    postcode: "",
    state: "",
    country: "MYS",
  },
  supplier: {
    supplier_type: "malaysian_business" as const,
    name: "Supplier",
    tin: "C123",
    id_type: "BRN" as const,
    id_number: "201901000001",
    sst_no: "",
    ttx_no: "",
    msic_code: "",
    business_activity: "",
    email: "",
    contact_number: "",
    address_line: "",
    city: "",
    postcode: "",
    state: "",
    country: "MYS",
  },
  line_items: [],
  totals: {
    total_excluding_tax: 230,
    total_tax_amount: 14.4,
    total_including_tax: 244.4,
    total_payable_amount: 244.4,
  },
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

describe("canImportSelfBilledExpense", () => {
  it("allows a ready self-billed invoice that is not imported", () => {
    expect(canImportSelfBilledExpense(readyInvoice, [])).toEqual({ ok: true });
  });

  it("blocks a draft self-billed invoice", () => {
    expect(
      canImportSelfBilledExpense({ ...readyInvoice, status: "draft" }, []),
    ).toEqual({
      ok: false,
      reason: "Only ready self-billed invoices can be imported",
    });
  });

  it("blocks a duplicate import", () => {
    expect(
      canImportSelfBilledExpense(readyInvoice, [
        { id: "line-9", source_document_id: "sbi-1" },
      ]),
    ).toEqual({
      ok: false,
      reason: "Already imported",
      existingLineId: "line-9",
    });
  });
});

describe("buildImportedSelfBilledExpenseLine", () => {
  it("builds a taxable business expense line linked to the vault PDF", () => {
    const line = buildImportedSelfBilledExpenseLine(
      readyInvoice,
      2026,
      "vault-1",
    );
    expect(line).toMatchObject({
      ya: 2026,
      date: "2026-05-01",
      description: "self-billed SBI-0001",
      amount: 244.4,
      kind: "business_expense",
      tax_treatment: "taxable",
      source: "invoice_import",
      source_document_id: "sbi-1",
      vault_file_id: "vault-1",
    });
    expect(line.id.length).toBeGreaterThan(0);
  });

  it("copies a chosen expense head onto the imported line", () => {
    const line = buildImportedSelfBilledExpenseLine(
      { ...readyInvoice, expense_head: "office_expenses" },
      2026,
      "vault-1",
    );
    expect(line).toMatchObject({
      kind: "business_expense",
      expense_head: "office_expenses",
    });
  });

  it("imports a capital purchase head as a capital purchase line", () => {
    const line = buildImportedSelfBilledExpenseLine(
      { ...readyInvoice, expense_head: "capital_purchase" },
      2026,
      "vault-1",
    );
    expect(line).toMatchObject({
      kind: "capital_purchase",
      expense_head: "capital_purchase",
      tax_treatment: "taxable",
    });
  });
});

describe("importSelfBilledAsBusinessExpense", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves the expense line and classified vault PDF", async () => {
    await saveTaxYear(sampleYear({ form: "B", status: "in_progress" }));
    const result = await importSelfBilledAsBusinessExpense(readyInvoice, 2026, {
      renderPdf: async () =>
        new Blob(["pdf"], { type: "application/pdf" }),
      uploadPdf: async () => ({
        id: "vault-1",
        relativePath: "2026/business-expense/vault-1-SBI-0001-2026-05-01.pdf",
      }),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.line).toMatchObject({
      kind: "business_expense",
      amount: 244.4,
      source_document_id: "sbi-1",
      vault_file_id: "vault-1",
    });
    expect(loadTaxState().ledger).toHaveLength(1);
    expect(loadTaxState().vault).toEqual([
      expect.objectContaining({
        id: "vault-1",
        ya: 2026,
        category: "business-expense",
        date: "2026-05-01",
        amount: 244.4,
        description: "self-billed SBI-0001",
        original_filename: "SBI-0001-2026-05-01.pdf",
      }),
    ]);
  });

  it("blocks import on a Form BE file", async () => {
    await saveTaxYear(sampleYear({ form: "BE", status: "in_progress" }));
    const result = await importSelfBilledAsBusinessExpense(readyInvoice, 2026, {
      renderPdf: async () => new Blob(["pdf"], { type: "application/pdf" }),
      uploadPdf: async () => ({
        id: "vault-1",
        relativePath: "2026/business-expense/vault-1.pdf",
      }),
    });
    expect(result).toEqual({
      ok: false,
      reason: FORM_BE_SELF_BILLED_IMPORT_BLOCKED,
    });
    expect(loadTaxState().ledger).toHaveLength(0);
    expect(loadTaxState().vault).toHaveLength(0);
  });

  it("blocks a self-billed invoice issued for a business that belongs to someone else", async () => {
    await saveTaxYear(sampleYear({ form: "B", status: "in_progress" }));
    upsertBusiness(normalizeBusiness({ id: "friend", name: "Friend", owned_by_me: false }));
    const result = await importSelfBilledAsBusinessExpense(
      { ...readyInvoice, business_id: "friend" },
      2026,
      {
        renderPdf: async () => new Blob(["pdf"], { type: "application/pdf" }),
        uploadPdf: async () => ({
          id: "vault-1",
          relativePath: "2026/business-expense/vault-1.pdf",
        }),
      },
    );
    expect(result).toEqual({ ok: false, reason: OTHER_PARTY_IMPORT_BLOCKED });
    expect(loadTaxState().ledger).toHaveLength(0);
    expect(loadTaxState().vault).toHaveLength(0);
  });

  it("blocks a YA other than 2026", async () => {
    await saveTaxYear(sampleYear({ form: "B", status: "in_progress" }));
    const result = await importSelfBilledAsBusinessExpense(
      { ...readyInvoice, issue_date: "2025-11-02" },
      2026,
      {
        renderPdf: async () => new Blob(["pdf"], { type: "application/pdf" }),
        uploadPdf: async () => ({
          id: "vault-1",
          relativePath: "2026/business-expense/vault-1.pdf",
        }),
      },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toMatch(/2026/);
    expect(loadTaxState().ledger).toHaveLength(0);
  });

  it("leaves no ledger line when PDF generation fails", async () => {
    await saveTaxYear(sampleYear({ form: "B", status: "in_progress" }));
    await expect(
      importSelfBilledAsBusinessExpense(readyInvoice, 2026, {
        renderPdf: async () => {
          throw new Error("PDF failed");
        },
        uploadPdf: async () => ({
          id: "vault-1",
          relativePath: "2026/business-expense/vault-1.pdf",
        }),
      }),
    ).rejects.toThrow("PDF failed");
    expect(loadTaxState().ledger).toHaveLength(0);
    expect(loadTaxState().vault).toHaveLength(0);
  });

  it("deletes the vault file when the ledger save fails", async () => {
    await saveTaxYear(sampleYear({ form: "B", status: "in_progress" }));
    const deleted: string[] = [];
    await expect(
      importSelfBilledAsBusinessExpense(readyInvoice, 2026, {
        renderPdf: async () => new Blob(["pdf"], { type: "application/pdf" }),
        uploadPdf: async () => ({
          id: "vault-1",
          relativePath: "2026/business-expense/vault-1.pdf",
        }),
        saveLedgerLine: async () => {
          throw new Error("Ledger save failed");
        },
        deleteVaultFile: async (id) => {
          deleted.push(id);
        },
      }),
    ).rejects.toThrow("Ledger save failed");
    expect(deleted).toEqual(["vault-1"]);
    expect(loadTaxState().ledger).toHaveLength(0);
  });
});
