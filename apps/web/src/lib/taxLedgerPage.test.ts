import { describe, expect, it } from "vitest";
import {
  LEDGER_PAGE_SIZES,
  LEDGER_YA,
  buildManualLedgerLine,
  ledgerAttachmentForLine,
  ledgerLinesForYa,
  ledgerPageForLineId,
  listIncomeImportDocuments,
  listSelfBilledExpenseImportDocuments,
  paginateLedgerLines,
  taxTreatmentForKind,
} from "./taxLedgerPage";

const invoice = {
  id: "inv-1",
  kind: "invoice",
  number: "INV-0001",
  issue_date: "2026-03-15",
  grand_total: 1500,
  amount_paid: null,
};

const invoice2025 = {
  id: "inv-2025",
  kind: "invoice",
  number: "INV-2025",
  issue_date: "2025-12-29",
  grand_total: 18.7,
  amount_paid: null,
};

const receipt = {
  id: "rec-1",
  kind: "receipt",
  number: "RCP-0001",
  issue_date: "2026-04-01",
  grand_total: 800,
  amount_paid: 750,
};

const proforma = {
  id: "pro-1",
  kind: "proforma",
  number: "PRO-0001",
  issue_date: "2026-02-01",
  grand_total: 400,
  amount_paid: null,
};

const selfBilled = {
  id: "sb-1",
  kind: "self_billed",
  number: "SB-0001",
  issue_date: "2026-05-01",
  grand_total: 200,
  amount_paid: null,
};

const readySelfBilled = {
  id: "sbi-1",
  number: "SBI-0001",
  issue_date: "2026-05-01",
  status: "ready" as const,
  total_payable_amount: 244.4,
};

const draftSelfBilled = {
  id: "sbi-draft",
  number: "SBI-0002",
  issue_date: "2026-06-01",
  status: "draft" as const,
  total_payable_amount: 80,
};

const readySelfBilled2025 = {
  id: "sbi-2025",
  number: "SBI-2025",
  issue_date: "2025-11-02",
  status: "ready" as const,
  total_payable_amount: 50,
};

describe("listIncomeImportDocuments", () => {
  it("lists saved invoices and receipts", () => {
    const items = listIncomeImportDocuments([invoice, receipt, proforma], []);
    expect(items.map((item) => item.doc.id)).toEqual(["inv-1", "rec-1"]);
    expect(items.every((item) => item.canImport)).toBe(true);
  });

  it("hides proformas", () => {
    const items = listIncomeImportDocuments([proforma], []);
    expect(items).toEqual([]);
  });

  it("does not list self-billed invoices for income import", () => {
    const items = listIncomeImportDocuments([invoice, selfBilled], []);
    expect(items.map((item) => item.doc.id)).toEqual(["inv-1"]);
  });

  it("omits invoices and receipts that are already imported", () => {
    const items = listIncomeImportDocuments(
      [invoice, receipt],
      [{ id: "line-9", source_document_id: "inv-1" }],
    );
    expect(items.map((item) => item.doc.id)).toEqual(["rec-1"]);
  });

  it("lists only invoices and receipts whose issue_date year is 2026", () => {
    const items = listIncomeImportDocuments([invoice, invoice2025, receipt], []);
    expect(items.map((item) => item.doc.id)).toEqual(["inv-1", "rec-1"]);
  });
});

describe("listSelfBilledExpenseImportDocuments", () => {
  it("lists ready YA 2026 self-billed invoices", () => {
    const items = listSelfBilledExpenseImportDocuments(
      [readySelfBilled, draftSelfBilled, readySelfBilled2025],
      [],
    );
    expect(items.map((item) => item.invoice.id)).toEqual(["sbi-1"]);
    expect(items[0]?.invoice.total_payable_amount).toBe(244.4);
  });

  it("omits drafts", () => {
    const items = listSelfBilledExpenseImportDocuments([draftSelfBilled], []);
    expect(items).toEqual([]);
  });

  it("omits self-billed invoices from another year", () => {
    const items = listSelfBilledExpenseImportDocuments(
      [readySelfBilled2025],
      [],
    );
    expect(items).toEqual([]);
  });

  it("omits self-billed invoices that are already imported", () => {
    const items = listSelfBilledExpenseImportDocuments(
      [readySelfBilled],
      [{ id: "line-9", source_document_id: "sbi-1" }],
    );
    expect(items).toEqual([]);
  });
});

describe("ledgerAttachmentForLine", () => {
  const vaultFile = {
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

  it("returns the vault file when the ledger line has an attachment", () => {
    expect(
      ledgerAttachmentForLine({ vault_file_id: "vault-1" }, [vaultFile]),
    ).toEqual(vaultFile);
  });

  it("returns null when the ledger line has no attachment", () => {
    expect(
      ledgerAttachmentForLine({ vault_file_id: null }, [vaultFile]),
    ).toBeNull();
  });

  it("returns null when the linked vault file is missing", () => {
    expect(
      ledgerAttachmentForLine({ vault_file_id: "missing-file" }, [vaultFile]),
    ).toBeNull();
  });
});

describe("ledgerLinesForYa", () => {
  it("returns YA 2026 lines only", () => {
    const lines = ledgerLinesForYa(
      [
        {
          id: "a",
          ya: 2026,
          date: "2026-12-22",
          description: "Lifestyle books receipt",
          amount: 200,
          kind: "relief",
          tax_treatment: "relief",
          source: "upload",
        },
        {
          id: "b",
          ya: 2025,
          date: "2025-01-01",
          description: "Old year",
          amount: 10,
          kind: "personal",
          tax_treatment: "non_claimable",
          source: "manual",
        },
      ],
      LEDGER_YA,
    );
    expect(lines.map((line) => line.id)).toEqual(["a"]);
  });
});

describe("buildManualLedgerLine", () => {
  it("creates a manual YA 2026 line from date, description, amount, and kind", () => {
    const result = buildManualLedgerLine({
      date: "2026-06-10",
      description: "Office supplies",
      amount: "45.50",
      kind: "business_expense",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.line).toMatchObject({
      ya: 2026,
      date: "2026-06-10",
      description: "Office supplies",
      amount: 45.5,
      kind: "business_expense",
      tax_treatment: "taxable",
      source: "manual",
    });
    expect(result.line.id.length).toBeGreaterThan(0);
  });

  it("requires a relief type for relief lines", () => {
    expect(
      buildManualLedgerLine({
        date: "2026-06-10",
        description: "Books",
        amount: "200",
        kind: "relief",
      }),
    ).toEqual({ ok: false, error: "Relief type is required" });
  });

  it("saves a relief line with its relief type", () => {
    const result = buildManualLedgerLine({
      date: "2026-06-10",
      description: "Books",
      amount: "200",
      kind: "relief",
      relief_type: "lifestyle",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.line).toMatchObject({
      kind: "relief",
      tax_treatment: "relief",
      relief_type: "lifestyle",
      amount: 200,
    });
  });

  it("rejects wizard-owned kinds on the ledger form", () => {
    expect(
      buildManualLedgerLine({
        date: "2026-06-10",
        description: "Salary",
        amount: "60000",
        kind: "employment",
      }),
    ).toEqual({
      ok: false,
      error:
        "Employment, other income, donations, zakat, and PCB belong on the tax wizard.",
    });
  });

  it("saves a business expense with a blank expense head", () => {
    const result = buildManualLedgerLine({
      date: "2026-06-10",
      description: "Office supplies",
      amount: "45.50",
      kind: "business_expense",
      expense_head: "",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.line.expense_head).toBe("");
  });

  it("sets kind to capital purchase when that head is chosen", () => {
    const result = buildManualLedgerLine({
      date: "2026-03-29",
      description: "Yamaha Tracer 9 GT",
      amount: "53000",
      kind: "business_expense",
      expense_head: "capital_purchase",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.line).toMatchObject({
      kind: "capital_purchase",
      expense_head: "capital_purchase",
      tax_treatment: "taxable",
    });
  });

  it("rejects an unknown expense head", () => {
    expect(
      buildManualLedgerLine({
        date: "2026-06-10",
        description: "Office supplies",
        amount: "45.50",
        kind: "business_expense",
        expense_head: "supplies",
      }),
    ).toEqual({ ok: false, error: "Unknown expense head" });
  });

  it("rejects a missing description", () => {
    expect(
      buildManualLedgerLine({
        date: "2026-06-10",
        description: "  ",
        amount: "10",
        kind: "business_income",
      }),
    ).toEqual({ ok: false, error: "Description is required" });
  });
});

describe("taxTreatmentForKind", () => {
  it("maps relief and personal kinds", () => {
    expect(taxTreatmentForKind("relief")).toBe("relief");
    expect(taxTreatmentForKind("personal")).toBe("non_claimable");
    expect(taxTreatmentForKind("business_income")).toBe("taxable");
  });
});

describe("paginateLedgerLines", () => {
  const lines = Array.from({ length: 25 }, (_, index) => ({
    id: `line-${index + 1}`,
  }));

  it("returns the requested page of lines", () => {
    expect(paginateLedgerLines(lines, 2, 10)).toEqual({
      items: lines.slice(10, 20),
      page: 2,
      pageCount: 3,
      total: 25,
      pageSize: 10,
    });
  });

  it("clamps a page past the last page", () => {
    expect(paginateLedgerLines(lines, 9, 10).page).toBe(3);
    expect(paginateLedgerLines(lines, 9, 10).items).toEqual(lines.slice(20));
  });

  it("keeps an empty ledger on page 1", () => {
    expect(paginateLedgerLines([], 4, 20)).toEqual({
      items: [],
      page: 1,
      pageCount: 1,
      total: 0,
      pageSize: 20,
    });
  });

  it("allows 10, 20, 50, and 100 lines per page", () => {
    expect(LEDGER_PAGE_SIZES).toEqual([10, 20, 50, 100]);
  });
});

describe("ledgerPageForLineId", () => {
  const lines = Array.from({ length: 25 }, (_, index) => ({
    id: `line-${index + 1}`,
  }));

  it("finds the page that contains a ledger line", () => {
    expect(ledgerPageForLineId(lines, "line-1", 10)).toBe(1);
    expect(ledgerPageForLineId(lines, "line-11", 10)).toBe(2);
    expect(ledgerPageForLineId(lines, "line-25", 10)).toBe(3);
  });

  it("returns null when the line is missing", () => {
    expect(ledgerPageForLineId(lines, "missing", 10)).toBeNull();
  });
});
