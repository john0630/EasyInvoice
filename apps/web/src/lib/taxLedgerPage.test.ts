import { describe, expect, it } from "vitest";
import type { UsageProfile } from "@yisuan/tax";
import {
  LEDGER_PAGE_SIZES,
  LEDGER_YA,
  buildManualLedgerLine,
  buildUpdatedLedgerLine,
  ledgerAttachmentForLine,
  ledgerDocumentPreviewPath,
  ledgerLineShare,
  filterLedgerLines,
  filterLedgerLinesByMonth,
  formatClaimedAt,
  setLedgerLineClaimed,
  ledgerLinesForYa,
  ledgerMonthRange,
  summariseLedgerLines,
  ledgerPageForLineId,
  listIncomeImportDocuments,
  listSelfBilledExpenseImportDocuments,
  otherPartyLedgerLines,
  paginateLedgerLines,
  searchLedgerLines,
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

  it("omits documents issued for a business that belongs to someone else", () => {
    const items = listIncomeImportDocuments(
      [
        { ...invoice, business_id: "mine" },
        { ...receipt, business_id: "friend" },
      ],
      [],
      LEDGER_YA,
      new Set(["friend"]),
    );
    expect(items.map((item) => item.doc.id)).toEqual(["inv-1"]);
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

  it("omits self-billed invoices issued for a business that belongs to someone else", () => {
    const items = listSelfBilledExpenseImportDocuments(
      [{ ...readySelfBilled, business_id: "friend" }],
      [],
      LEDGER_YA,
      new Set(["friend"]),
    );
    expect(items).toEqual([]);
  });
});

describe("otherPartyLedgerLines", () => {
  const importedLine = (id: string, sourceId: string | null) => ({
    id,
    ya: LEDGER_YA,
    date: "2026-03-15",
    description: id,
    amount: 100,
    kind: "business_income" as const,
    tax_treatment: "taxable" as const,
    source: "invoice_import" as const,
    source_document_id: sourceId,
  });

  it("finds imported lines whose source document belongs to someone else's business", () => {
    const lines = otherPartyLedgerLines(
      [
        importedLine("line-mine", "inv-1"),
        importedLine("line-friend", "rec-1"),
        importedLine("line-friend-sb", "sbi-1"),
        { ...importedLine("line-manual", null), source: "manual" as const },
      ],
      [
        { id: "inv-1", business_id: "mine" },
        { id: "rec-1", business_id: "friend" },
        { id: "sbi-1", business_id: "friend" },
      ],
      new Set(["friend"]),
    );
    expect(lines.map((line) => line.id)).toEqual(["line-friend", "line-friend-sb"]);
  });

  it("returns nothing when every business is mine", () => {
    const lines = otherPartyLedgerLines(
      [importedLine("line-1", "rec-1")],
      [{ id: "rec-1", business_id: "friend" }],
      new Set(),
    );
    expect(lines).toEqual([]);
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

describe("ledgerDocumentPreviewPath", () => {
  it("returns the document page for an imported invoice", () => {
    expect(
      ledgerDocumentPreviewPath({
        source: "invoice_import",
        kind: "business_income",
        source_document_id: "inv-1",
        vault_file_id: null,
      }),
    ).toBe("/documents/inv-1");
  });

  it("returns the document page for an imported receipt", () => {
    expect(
      ledgerDocumentPreviewPath({
        source: "invoice_import",
        kind: "business_income",
        source_document_id: "rcp-1",
        vault_file_id: null,
      }),
    ).toBe("/documents/rcp-1");
  });

  it("returns null when a vault attachment already provides the preview", () => {
    expect(
      ledgerDocumentPreviewPath({
        source: "invoice_import",
        kind: "capital_purchase",
        source_document_id: "sbi-1",
        vault_file_id: "vault-1",
      }),
    ).toBeNull();
  });

  it("returns null for a manual ledger line", () => {
    expect(
      ledgerDocumentPreviewPath({
        source: "manual",
        kind: "business_income",
        source_document_id: null,
        vault_file_id: null,
      }),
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

describe("ledger usage and asset links", () => {
  const base = { date: "2026-06-10", description: "Petrol", amount: "100" };
  const car: UsageProfile = {
    id: "car",
    name: "Honda City",
    kind: "vehicle",
    asset_id: null,
    years: [
      {
        ya: 2026,
        method: "declared",
        business_pct: 70,
        odometer_start: null,
        odometer_end: null,
        business_km: null,
        basis_note: "",
        vault_file_id: null,
      },
    ],
  };

  it("requires an asset for a financing instalment", () => {
    expect(buildManualLedgerLine({ ...base, kind: "hp_instalment" })).toEqual({
      ok: false,
      error: "Choose the asset this instalment pays for",
    });
    const result = buildManualLedgerLine({ ...base, kind: "hp_instalment", asset_id: "asset-1" });
    expect(result.ok && result.line).toMatchObject({ kind: "hp_instalment", asset_id: "asset-1" });
  });

  it("saves a profile link, a share override and a non-deductible reason on expenses", () => {
    const result = buildManualLedgerLine({
      ...base,
      kind: "business_expense",
      expense_head: "motor_vehicle_expenses",
      usage_profile_id: "car",
      business_pct_override: "60",
      non_deductible_reason: "fine",
    });
    expect(result.ok && result.line).toMatchObject({
      usage_profile_id: "car",
      business_pct_override: 60,
      non_deductible_reason: "fine",
      asset_id: null,
    });
  });

  it("rejects a share outside 0 to 100 and unknown reasons", () => {
    expect(
      buildManualLedgerLine({ ...base, kind: "business_expense", business_pct_override: "120" }),
    ).toEqual({ ok: false, error: "Business share must be between 0 and 100" });
    expect(
      buildManualLedgerLine({ ...base, kind: "business_expense", non_deductible_reason: "gift" }),
    ).toEqual({ ok: false, error: "Unknown reason" });
  });

  it("clears links when an expense becomes another kind", () => {
    const existing = {
      id: "line-2",
      ya: 2026,
      date: "2026-06-10",
      description: "Petrol",
      amount: 100,
      kind: "business_expense" as const,
      tax_treatment: "taxable" as const,
      source: "manual" as const,
      expense_head: "motor_vehicle_expenses",
      usage_profile_id: "car",
      business_pct_override: 60,
    };
    const result = buildUpdatedLedgerLine(existing, { ...base, kind: "personal" });
    expect(result.ok && result.line).toMatchObject({
      usage_profile_id: null,
      business_pct_override: null,
    });
    const kept = buildUpdatedLedgerLine(existing, { ...base, kind: "business_expense", expense_head: "motor_vehicle_expenses" });
    expect(kept.ok && kept.line).toMatchObject({ usage_profile_id: "car", business_pct_override: 60 });
  });

  it("shows the business and private split, including automatic links", () => {
    const line = {
      id: "line-3",
      ya: 2026,
      date: "2026-06-10",
      description: "Petrol",
      amount: 100,
      kind: "business_expense" as const,
      tax_treatment: "taxable" as const,
      source: "manual" as const,
      expense_head: "motor_vehicle_expenses",
    };
    expect(ledgerLineShare(line, [car])).toMatchObject({
      pct: 70,
      business: 70,
      personal: 30,
      profileName: "Honda City",
      linkedAutomatically: true,
      confirmed: true,
      needsProfile: false,
    });
    expect(ledgerLineShare(line, [])).toMatchObject({ needsProfile: true, business: 100 });
    expect(ledgerLineShare({ ...line, business_pct_override: 100 }, [car])).toMatchObject({
      pct: 100,
      linkedAutomatically: false,
    });
    expect(ledgerLineShare({ ...line, expense_head: "rental" }, [car])).toBeNull();
  });
});

describe("buildUpdatedLedgerLine", () => {
  const existing = {
    id: "line-1",
    ya: 2026,
    date: "2026-06-10",
    description: "Office supplies",
    amount: 45.5,
    kind: "business_expense" as const,
    tax_treatment: "taxable" as const,
    source: "manual" as const,
    vault_file_id: "vault-1",
    source_document_id: null,
    expense_head: "",
    statement_description: "",
  };

  it("keeps the line identity and updates editable fields", () => {
    const result = buildUpdatedLedgerLine(existing, {
      date: "2026-06-11",
      description: "Laptop screens for customer repairs",
      amount: "180",
      kind: "business_expense",
      expense_head: "purchases",
      statement_description: "Repair parts purchased for customer laptops",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.line).toMatchObject({
      id: "line-1",
      source: "manual",
      vault_file_id: "vault-1",
      date: "2026-06-11",
      description: "Laptop screens for customer repairs",
      amount: 180,
      kind: "business_expense",
      expense_head: "purchases",
      statement_description: "Repair parts purchased for customer laptops",
    });
  });

  it("keeps the claimed datetime when editing a claimed expense", () => {
    const result = buildUpdatedLedgerLine(
      {
        ...existing,
        claimed: true,
        claimed_at: "2026-12-23T02:15:00.000Z",
      },
      {
        date: "2026-06-11",
        description: "Laptop screens for customer repairs",
        amount: "180",
        kind: "business_expense",
        expense_head: "purchases",
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.line).toMatchObject({
      claimed: true,
      claimed_at: "2026-12-23T02:15:00.000Z",
    });
  });

  it("keeps a wizard-owned kind when editing amount and description", () => {
    const result = buildUpdatedLedgerLine(
      {
        ...existing,
        kind: "employment",
        description: "EPF",
        amount: 4000,
        source: "manual",
        vault_file_id: null,
      },
      {
        date: "2026-12-31",
        description: "EPF contribution",
        amount: "4100",
        kind: "employment",
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.line).toMatchObject({
      kind: "employment",
      description: "EPF contribution",
      amount: 4100,
    });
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

describe("filterLedgerLines", () => {
  const lines = [
    {
      id: "income-1",
      kind: "business_income" as const,
      expense_head: "",
    },
    {
      id: "purchase-1",
      kind: "business_expense" as const,
      expense_head: "purchases",
      claimed: true,
    },
    {
      id: "blank-expense",
      kind: "business_expense" as const,
      expense_head: "",
      claimed: false,
    },
    {
      id: "capital-1",
      kind: "capital_purchase" as const,
      expense_head: "capital_purchase",
    },
    {
      id: "relief-1",
      kind: "relief" as const,
      expense_head: "",
    },
  ];

  it("returns every line when kind and category are all", () => {
    expect(filterLedgerLines(lines, { kind: "all", category: "all" })).toEqual(
      lines,
    );
  });

  it("keeps only the selected kind", () => {
    expect(
      filterLedgerLines(lines, { kind: "business_expense", category: "all" }).map(
        (line) => line.id,
      ),
    ).toEqual(["purchase-1", "blank-expense"]);
  });

  it("keeps only the selected expense category", () => {
    expect(
      filterLedgerLines(lines, { kind: "all", category: "purchases" }).map(
        (line) => line.id,
      ),
    ).toEqual(["purchase-1"]);
  });

  it("keeps uncategorised expense-like lines", () => {
    expect(
      filterLedgerLines(lines, { kind: "all", category: "uncategorised" }).map(
        (line) => line.id,
      ),
    ).toEqual(["blank-expense"]);
  });

  it("applies kind and category together", () => {
    expect(
      filterLedgerLines(lines, {
        kind: "business_expense",
        category: "purchases",
      }).map((line) => line.id),
    ).toEqual(["purchase-1"]);
  });

  it("keeps only claimed expenses", () => {
    expect(
      filterLedgerLines(lines, {
        kind: "all",
        category: "all",
        claimed: "claimed",
      }).map((line) => line.id),
    ).toEqual(["purchase-1"]);
  });

  it("keeps only unclaimed expenses", () => {
    expect(
      filterLedgerLines(lines, {
        kind: "all",
        category: "all",
        claimed: "unclaimed",
      }).map((line) => line.id),
    ).toEqual(["blank-expense", "capital-1"]);
  });
});

describe("setLedgerLineClaimed", () => {
  const expense = {
    id: "line-1",
    ya: 2026,
    date: "2026-12-17",
    description: "Laptop screen",
    amount: 215.22,
    kind: "business_expense" as const,
    tax_treatment: "taxable" as const,
    source: "manual" as const,
    claimed: false,
  };

  it("marks an expense as claimed after the payer is paid", () => {
    expect(
      setLedgerLineClaimed(expense, true, "2026-12-23T02:15:00.000Z"),
    ).toMatchObject({
      id: "line-1",
      claimed: true,
      claimed_at: "2026-12-23T02:15:00.000Z",
    });
  });

  it("clears the claimed datetime when an expense is unclaimed", () => {
    expect(
      setLedgerLineClaimed(
        {
          ...expense,
          claimed: true,
          claimed_at: "2026-12-23T02:15:00.000Z",
        },
        false,
      ),
    ).toMatchObject({
      claimed: false,
      claimed_at: null,
    });
  });

  it("keeps the original claimed datetime when an expense is already claimed", () => {
    expect(
      setLedgerLineClaimed(
        {
          ...expense,
          claimed: true,
          claimed_at: "2026-12-23T02:15:00.000Z",
        },
        true,
        "2026-12-23T04:00:00.000Z",
      ),
    ).toMatchObject({
      claimed: true,
      claimed_at: "2026-12-23T02:15:00.000Z",
    });
  });

  it("rejects claiming a non-expense line", () => {
    expect(() =>
      setLedgerLineClaimed(
        { ...expense, kind: "business_income", description: "Sale" },
        true,
      ),
    ).toThrow(/expense/i);
  });
});

describe("formatClaimedAt", () => {
  it("formats a claimed datetime for the ledger", () => {
    expect(formatClaimedAt("2026-12-23T02:15:00.000Z")).toMatch(/2026/);
  });

  it("returns blank when there is no claimed datetime", () => {
    expect(formatClaimedAt(null)).toBe("");
    expect(formatClaimedAt("")).toBe("");
  });
});

describe("ledgerMonthRange", () => {
  it("returns no range for the full year", () => {
    expect(ledgerMonthRange("all", "2026-12-23")).toBeNull();
  });

  it("covers the current calendar month", () => {
    expect(ledgerMonthRange("this_month", "2026-12-23")).toEqual({
      start: "2026-12-01",
      end: "2026-12-31",
    });
  });

  it("covers the previous calendar month", () => {
    expect(ledgerMonthRange("last_month", "2026-12-23")).toEqual({
      start: "2026-11-01",
      end: "2026-11-30",
    });
  });

  it("covers the current month and the previous two months", () => {
    expect(ledgerMonthRange("last_3_months", "2026-12-23")).toEqual({
      start: "2026-10-01",
      end: "2026-12-31",
    });
  });

  it("covers the current month and the previous five months", () => {
    expect(ledgerMonthRange("last_6_months", "2026-12-23")).toEqual({
      start: "2026-07-01",
      end: "2026-12-31",
    });
  });

  it("rolls last month into the previous year from January", () => {
    expect(ledgerMonthRange("last_month", "2026-01-15")).toEqual({
      start: "2025-12-01",
      end: "2025-12-31",
    });
  });
});

describe("filterLedgerLinesByMonth", () => {
  const lines = [
    { id: "nov", date: "2026-11-15" },
    { id: "dec", date: "2026-12-17" },
    { id: "jul", date: "2026-07-06" },
  ];

  it("keeps every line when the month filter is all", () => {
    expect(
      filterLedgerLinesByMonth(lines, "all", "2026-12-23").map((line) => line.id),
    ).toEqual(["nov", "dec", "jul"]);
  });

  it("keeps only last month's lines", () => {
    expect(
      filterLedgerLinesByMonth(lines, "last_month", "2026-12-23").map(
        (line) => line.id,
      ),
    ).toEqual(["nov"]);
  });

  it("keeps lines from the last 3 calendar months", () => {
    expect(
      filterLedgerLinesByMonth(lines, "last_3_months", "2026-12-23").map(
        (line) => line.id,
      ),
    ).toEqual(["nov", "dec"]);
  });
});

describe("summariseLedgerLines", () => {
  it("totals income, expenses, capital purchases, reliefs, and other kinds", () => {
    expect(
      summariseLedgerLines([
        { kind: "business_income", amount: 2800 },
        { kind: "employment", amount: 1000 },
        { kind: "business_expense", amount: 215.22, claimed: true },
        { kind: "business_expense", amount: 115 },
        { kind: "capital_purchase", amount: 1500 },
        { kind: "relief", amount: 4000 },
        { kind: "personal", amount: 50 },
        { kind: "drawing", amount: 200 },
      ]),
    ).toEqual({
      income: 3800,
      expenses: 330.22,
      capitalPurchases: 1500,
      reliefs: 4000,
      personal: 50,
      drawings: 200,
      other: 0,
      unclaimedExpenses: 1665,
      lineCount: 8,
    });
  });

  it("returns zeros for an empty list", () => {
    expect(summariseLedgerLines([])).toEqual({
      income: 0,
      expenses: 0,
      capitalPurchases: 0,
      reliefs: 0,
      personal: 0,
      drawings: 0,
      other: 0,
      unclaimedExpenses: 0,
      lineCount: 0,
    });
  });
});

describe("searchLedgerLines", () => {
  const lines = [
    { id: "a", description: "DELL Latitude 3520 LCD", statement_description: "Laptop screen", relief_type: null, amount: 215.22 },
    { id: "b", description: "Lifestyle", statement_description: null, relief_type: "lifestyle_sports", amount: 1000 },
    { id: "c", description: "Petrol", statement_description: null, relief_type: null, amount: 1360.68 },
  ];
  const ids = (query: string) => searchLedgerLines(lines, query).map((line) => line.id);

  it("returns every line for a blank query", () => {
    expect(ids("  ")).toEqual(["a", "b", "c"]);
  });

  it("matches description and statement text case-insensitively", () => {
    expect(ids("dell")).toEqual(["a"]);
    expect(ids("laptop")).toEqual(["a"]);
  });

  it("needs every word to match", () => {
    expect(ids("dell screen")).toEqual(["a"]);
    expect(ids("dell petrol")).toEqual([]);
  });

  it("matches relief types and amounts, ignoring thousands separators", () => {
    expect(ids("sports")).toEqual(["b"]);
    expect(ids("1,360.68")).toEqual(["c"]);
    expect(ids("1000")).toEqual(["b"]);
  });
});
