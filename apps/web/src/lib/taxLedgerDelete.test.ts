import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteLedgerRecord } from "./taxLedgerDelete";
import { listIncomeImportDocuments, listSelfBilledExpenseImportDocuments } from "./taxLedgerPage";
import {
  loadTaxState,
  saveLedgerLine,
  saveTaxVaultFile,
  type TaxLedgerLine,
  type TaxVaultFile,
} from "./taxStorage";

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

const manualLine: TaxLedgerLine = {
  id: "manual-1",
  ya: 2026,
  date: "2026-06-10",
  description: "Office supplies",
  amount: 45.5,
  kind: "business_expense",
  tax_treatment: "taxable",
  source: "manual",
};

const importedInvoiceLine: TaxLedgerLine = {
  id: "import-1",
  ya: 2026,
  date: "2026-03-15",
  description: "invoice INV-0001",
  amount: 1500,
  kind: "business_income",
  tax_treatment: "taxable",
  source: "invoice_import",
  source_document_id: "inv-1",
};

const selfBilledLine: TaxLedgerLine = {
  id: "sbi-line-1",
  ya: 2026,
  date: "2026-03-29",
  description: "self-billed SBI-0001",
  amount: 53000,
  kind: "business_expense",
  tax_treatment: "taxable",
  source: "invoice_import",
  source_document_id: "sbi-1",
  vault_file_id: "vault-sbi-1",
};

const selfBilledVault: TaxVaultFile = {
  id: "vault-sbi-1",
  ya: 2026,
  original_filename: "SBI-0001-2026-03-29.pdf",
  mime_type: "application/pdf",
  category: "business-expense",
  relief_type: null,
  date: "2026-03-29",
  amount: 53000,
  description: "self-billed SBI-0001",
  storage_path: "data/tax-uploads/2026/business-expense/vault-sbi-1-SBI-0001-2026-03-29.pdf",
};

const uploadLine: TaxLedgerLine = {
  id: "upload-vault-1",
  ya: 2026,
  date: "2026-12-22",
  description: "Lifestyle books receipt",
  amount: 200,
  kind: "relief",
  tax_treatment: "relief",
  relief_type: "lifestyle",
  source: "upload",
  vault_file_id: "vault-1",
};

const uploadVault: TaxVaultFile = {
  id: "vault-1",
  ya: 2026,
  original_filename: "lifestyle-receipt.pdf",
  mime_type: "application/pdf",
  category: "tax-relief",
  relief_type: "lifestyle",
  date: "2026-12-22",
  amount: 200,
  description: "Lifestyle books receipt",
  storage_path: "data/tax-uploads/2026/tax-relief/vault-1-lifestyle-receipt.pdf",
};

describe("deleteLedgerRecord", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("removes a manual ledger line", async () => {
    await saveLedgerLine(manualLine);
    await deleteLedgerRecord(manualLine);
    expect(loadTaxState().ledger).toEqual([]);
  });

  it("lets an imported invoice be imported again after its ledger line is deleted", async () => {
    await saveLedgerLine(importedInvoiceLine);
    await deleteLedgerRecord(importedInvoiceLine);
    const items = listIncomeImportDocuments(
      [
        {
          id: "inv-1",
          kind: "invoice",
          number: "INV-0001",
          issue_date: "2026-03-15",
          grand_total: 1500,
          amount_paid: null,
        },
      ],
      loadTaxState().ledger,
    );
    expect(items.map((item) => item.doc.id)).toEqual(["inv-1"]);
  });

  it("removes the generated vault PDF when a self-billed expense line is deleted", async () => {
    await saveLedgerLine(selfBilledLine);
    await saveTaxVaultFile(selfBilledVault);
    const deletedUploads: string[] = [];
    await deleteLedgerRecord(selfBilledLine, {
      deleteUpload: async (id) => {
        deletedUploads.push(id);
      },
    });
    expect(loadTaxState().ledger).toEqual([]);
    expect(loadTaxState().vault).toEqual([]);
    expect(deletedUploads).toEqual(["vault-sbi-1"]);
    const items = listSelfBilledExpenseImportDocuments(
      [
        {
          id: "sbi-1",
          number: "SBI-0001",
          issue_date: "2026-03-29",
          status: "ready",
          total_payable_amount: 53000,
        },
      ],
      loadTaxState().ledger,
    );
    expect(items.map((item) => item.invoice.id)).toEqual(["sbi-1"]);
  });

  it("keeps a manual line attachment and marks it unclassified when the line is deleted", async () => {
    const attachedLine: TaxLedgerLine = {
      ...manualLine,
      vault_file_id: "vault-manual-1",
    };
    await saveLedgerLine(attachedLine);
    await saveTaxVaultFile({
      id: "vault-manual-1",
      ya: 2026,
      original_filename: "supplies.pdf",
      mime_type: "application/pdf",
      category: "business-expense",
      relief_type: null,
      date: "2026-06-10",
      amount: 45.5,
      description: "Office supplies",
      storage_path: "data/tax-uploads/2026/business-expense/vault-manual-1-supplies.pdf",
    });
    await deleteLedgerRecord(attachedLine, {
      unclassifyVaultFile: async (file) => {
        await saveTaxVaultFile({
          ...file,
          category: "",
          relief_type: null,
          date: null,
          amount: null,
          description: "",
        });
      },
    });
    expect(loadTaxState().ledger).toEqual([]);
    expect(loadTaxState().vault).toEqual([
      expect.objectContaining({
        id: "vault-manual-1",
        original_filename: "supplies.pdf",
        category: "",
        amount: null,
        description: "",
      }),
    ]);
  });

  it("keeps an uploaded receipt and marks it unclassified when its ledger line is deleted", async () => {
    await saveLedgerLine(uploadLine);
    await saveTaxVaultFile(uploadVault);
    await deleteLedgerRecord(uploadLine, {
      unclassifyVaultFile: async (file) => {
        await saveTaxVaultFile({
          ...file,
          category: "",
          relief_type: null,
          date: null,
          amount: null,
          description: "",
        });
      },
    });
    expect(loadTaxState().ledger).toEqual([]);
    expect(loadTaxState().vault).toEqual([
      expect.objectContaining({
        id: "vault-1",
        original_filename: "lifestyle-receipt.pdf",
        category: "",
        amount: null,
        description: "",
      }),
    ]);
  });
});
