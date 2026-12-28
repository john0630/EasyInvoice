import { describe, expect, it } from "vitest";
import type { MissedClaimFinding } from "@yisuan/tax";
import {
  bankReconciliationItems,
  buildSubmissionReview,
  duplicateNumberItems,
  equipmentExpenseItems,
  incomeCompletenessItems,
  readinessItems,
  reliefEvidenceItems,
  reviewStatements,
  statementBusinessId,
  type ReviewBusiness,
  type ReviewDocument,
} from "./taxStatementReview";
import type { TaxLedgerLine, TaxVaultFile } from "./taxStorage";

const BUSINESSES: ReviewBusiness[] = [
  { id: "bc", name: "BC Tech Solutions (003286663-U)", owned_by_me: true },
  { id: "ny", name: "NYVOTIC DIGITAL (202603104588)", owned_by_me: true },
  { id: "friend", name: "Friend Trading", owned_by_me: false },
];

function doc(partial: Partial<ReviewDocument> & { id: string }): ReviewDocument {
  return {
    kind: "invoice",
    number: partial.id.toUpperCase(),
    issue_date: "2026-07-01",
    grand_total: 1000,
    amount_paid: null,
    business_id: "bc",
    ...partial,
  };
}

function ledgerLine(partial: Partial<TaxLedgerLine> & { id: string }): TaxLedgerLine {
  return {
    ya: 2026,
    date: "2026-07-01",
    description: "",
    amount: 0,
    kind: "business_income",
    tax_treatment: "taxable",
    source: "manual",
    vault_file_id: null,
    source_document_id: null,
    ...partial,
  };
}

function vaultFile(partial: Partial<TaxVaultFile> & { id: string }): TaxVaultFile {
  return {
    ya: 2026,
    original_filename: `${partial.id}.pdf`,
    mime_type: "application/pdf",
    category: "tax-relief",
    relief_type: null,
    date: "2026-06-01",
    amount: null,
    description: "",
    storage_path: "",
    ...partial,
  };
}

describe("statementBusinessId", () => {
  it("picks the owned business with the most imported income documents", () => {
    const docs = [doc({ id: "a" }), doc({ id: "b" }), doc({ id: "c", business_id: "ny" })];
    const ledger = [
      ledgerLine({ id: "1", source_document_id: "a" }),
      ledgerLine({ id: "2", source_document_id: "b" }),
    ];
    expect(statementBusinessId({ docs, ledger, businesses: BUSINESSES, ya: 2026, activeBusinessId: "ny" })).toBe("bc");
  });

  it("falls back to the active business when nothing is imported", () => {
    expect(
      statementBusinessId({ docs: [], ledger: [], businesses: BUSINESSES, ya: 2026, activeBusinessId: "ny" }),
    ).toBe("ny");
  });
});

describe("incomeCompletenessItems", () => {
  it("blocks on invoices of the statement business that are not in the ledger", () => {
    const docs = [doc({ id: "a", grand_total: 2800 }), doc({ id: "b", grand_total: 2800 })];
    const ledger = [ledgerLine({ id: "1", source_document_id: "a" })];
    const items = incomeCompletenessItems({ docs, ledger, businesses: BUSINESSES, ya: 2026, statementBusinessId: "bc" });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: "unimported_income:bc", severity: "blocking" });
    expect(items[0].message).toContain("1 invoice or receipt");
    expect(items[0].message).toContain("RM2,800.00");
    expect(items[0].link?.to).toBe("/tax/ledger");
  });

  it("blocks on another owned business that issued income documents in the YA", () => {
    const docs = [
      doc({ id: "a" }),
      doc({ id: "n1", business_id: "ny", grand_total: 1848 }),
      doc({ id: "n2", business_id: "ny", grand_total: 4620 }),
    ];
    const ledger = [ledgerLine({ id: "1", source_document_id: "a" })];
    const items = incomeCompletenessItems({ docs, ledger, businesses: BUSINESSES, ya: 2026, statementBusinessId: "bc" });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: "other_business_income:ny", severity: "blocking" });
    expect(items[0].message).toContain("NYVOTIC DIGITAL (202603104588)");
    expect(items[0].message).toContain("RM6,468.00");
    expect(items[0].link?.to).toBe("/settings?tab=businesses");
  });

  it("ignores other years, proformas, and businesses that are not yours", () => {
    const docs = [
      doc({ id: "old", issue_date: "2025-12-31" }),
      doc({ id: "pro", kind: "proforma" }),
      doc({ id: "f", business_id: "friend" }),
    ];
    expect(
      incomeCompletenessItems({ docs, ledger: [], businesses: BUSINESSES, ya: 2026, statementBusinessId: "bc" }),
    ).toEqual([]);
  });

  it("uses the amount paid for receipts", () => {
    const docs = [doc({ id: "r", kind: "receipt", grand_total: 500, amount_paid: 450 })];
    const items = incomeCompletenessItems({ docs, ledger: [], businesses: BUSINESSES, ya: 2026, statementBusinessId: "bc" });
    expect(items[0].message).toContain("RM450.00");
  });
});

describe("bankReconciliationItems", () => {
  it("warns when the bank statement balance is not entered", () => {
    const items = bankReconciliationItems({ bankBalance: null, closingCash: 22571.32 });
    expect(items).toEqual([expect.objectContaining({ id: "bank_not_reconciled", severity: "warning" })]);
  });

  it("blocks when the books and bank statement differ", () => {
    const items = bankReconciliationItems({ bankBalance: 20000, closingCash: 22571.32 });
    expect(items[0]).toMatchObject({ id: "bank_difference", severity: "blocking" });
    expect(items[0].message).toContain("RM2,571.32");
  });

  it("passes when they agree to the cent", () => {
    expect(bankReconciliationItems({ bankBalance: 22571.32, closingCash: 22571.32 })).toEqual([]);
  });
});

describe("reliefEvidenceItems", () => {
  it("warns when receipts on file do not cover the relief claimed", () => {
    const ledger = [
      ledgerLine({ id: "l", kind: "relief", tax_treatment: "relief", relief_type: "lifestyle", amount: 2500 }),
    ];
    const vault = [vaultFile({ id: "v", relief_type: "lifestyle", amount: 200 })];
    const items = reliefEvidenceItems({ ledger, vault, ya: 2026 });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: "relief_evidence:lifestyle", severity: "warning" });
    expect(items[0].message).toContain("RM2,500.00");
    expect(items[0].message).toContain("RM200.00");
  });

  it("counts ledger lines with an attached file and caps the spend at the relief limit", () => {
    const ledger = [
      ledgerLine({ id: "l1", kind: "relief", tax_treatment: "relief", relief_type: "lifestyle", amount: 2000, vault_file_id: "v1" }),
      ledgerLine({ id: "l2", kind: "relief", tax_treatment: "relief", relief_type: "lifestyle", amount: 1500 }),
    ];
    const vault = [
      vaultFile({ id: "v1", relief_type: "lifestyle", amount: 2000 }),
      vaultFile({ id: "v2", relief_type: "lifestyle", amount: 500 }),
    ];
    expect(reliefEvidenceItems({ ledger, vault, ya: 2026 })).toEqual([]);
  });

  it("skips EPF and SOCSO, which the EA form supports", () => {
    const ledger = [
      ledgerLine({ id: "e", kind: "relief", tax_treatment: "relief", relief_type: "epf", amount: 4000 }),
      ledgerLine({ id: "s", kind: "relief", tax_treatment: "relief", relief_type: "socso_eis", amount: 350 }),
    ];
    expect(reliefEvidenceItems({ ledger, vault: [], ya: 2026 })).toEqual([]);
  });
});

describe("equipmentExpenseItems", () => {
  it("flags small equipment claimed as an expense", () => {
    const ledger = [
      ledgerLine({ id: "hdd", kind: "business_expense", expense_head: "purchases", amount: 1360.68, description: "Seagate External Hard Disk Drive HDD (5TB) x 2" }),
      ledgerLine({ id: "mouse", kind: "business_expense", expense_head: "purchases", amount: 562.46, description: "Logitech MX Master 4 Wireless Mouse" }),
    ];
    const items = equipmentExpenseItems({ ledger, ya: 2026 });
    expect(items.map((item) => item.id)).toEqual(["equipment_expensed:hdd", "equipment_expensed:mouse"]);
    expect(items[0].link?.to).toBe("/tax/ledger#ledger-line-hdd");
  });

  it("leaves repair parts, capital lines, and large items to other checks", () => {
    const ledger = [
      ledgerLine({ id: "case", kind: "business_expense", expense_head: "purchases", amount: 141.1, description: "DELL LATITUDE 3520 Laptop Casings" }),
      ledgerLine({ id: "lcd", kind: "business_expense", expense_head: "purchases", amount: 215.22, description: "DELL Latitude 3520 LCD" }),
      ledgerLine({ id: "big", kind: "business_expense", expense_head: "purchases", amount: 3500, description: "Laptop" }),
      ledgerLine({ id: "cap", kind: "capital_purchase", amount: 1500, description: "Camera" }),
    ];
    expect(equipmentExpenseItems({ ledger, ya: 2026 })).toEqual([]);
  });

  it("uses the statement description when one is set", () => {
    const ledger = [
      ledgerLine({ id: "x", kind: "business_expense", expense_head: "purchases", amount: 300, description: "Shopee order 123", statement_description: "Office printer" }),
    ];
    expect(equipmentExpenseItems({ ledger, ya: 2026 })).toHaveLength(1);
  });
});

describe("duplicateNumberItems", () => {
  it("warns about a number used twice by the same business", () => {
    const docs = [
      doc({ id: "a", number: "INV-0003", business_id: "ny", issue_date: "2026-07-06" }),
      doc({ id: "b", number: "INV-0003", business_id: "ny", issue_date: "2026-07-31" }),
      doc({ id: "c", number: "INV-0003", business_id: "bc" }),
    ];
    const items = duplicateNumberItems({ docs, businesses: BUSINESSES, ya: 2026 });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: "duplicate_number:ny:invoice:INV-0003", severity: "warning" });
    expect(items[0].message).toContain("NYVOTIC DIGITAL");
  });

  it("ignores numbering of businesses that belong to someone else", () => {
    const docs = [
      doc({ id: "a", number: "INV-0001", business_id: "friend" }),
      doc({ id: "b", number: "INV-0001", business_id: "friend" }),
    ];
    expect(duplicateNumberItems({ docs, businesses: BUSINESSES, ya: 2026 })).toEqual([]);
  });
});

describe("readinessItems", () => {
  const finding: MissedClaimFinding = {
    id: "share_needs_log:p1",
    check: "share_needs_log",
    severity: "warning",
    message: "The 80% business share for Motorcycle is declared without a mileage log.",
    fix: "Keep a log.",
    target: "usage_profiles",
    target_id: "p1",
    estimated_tax_effect: 0,
  };

  it("maps readiness gaps and missed-claim findings without repeating them", () => {
    const items = readinessItems({
      readiness: { ready: false, missing: ["TIN"], warnings: ["Ledger lines missing receipts", finding.message] },
      findings: [finding],
    });
    expect(items.map((item) => [item.id, item.severity])).toEqual([
      ["readiness:TIN", "blocking"],
      ["readiness:Ledger lines missing receipts", "warning"],
      ["share_needs_log:p1", "warning"],
    ]);
    expect(items[2].link?.to).toBe("/tax/assets?tab=profiles");
    expect(items[1].link?.to).toBe("/tax/pack");
  });
});

describe("reviewStatements", () => {
  const base = {
    ya: 2026,
    ledger: [ledgerLine({ id: "1", source_document_id: "a", amount: 2800 })],
    vault: [],
    businesses: BUSINESSES,
    statementBusinessId: "bc",
    bankBalance: 5000,
    closingCash: 5000,
    readiness: { ready: true, missing: [], warnings: [] },
    findings: [],
    complianceNotes: [],
  };

  it("is ready when every check passes", () => {
    expect(reviewStatements({ ...base, docs: [doc({ id: "a" })] })).toEqual({ ready: true, blocking: [], warnings: [] });
  });

  it("blocks when invoices could not be loaded", () => {
    const review = reviewStatements({ ...base, docs: null });
    expect(review.ready).toBe(false);
    expect(review.blocking[0].id).toBe("documents_unavailable");
  });

  it("skips bank and income checks for Form BE", () => {
    const review = reviewStatements({ ...base, docs: [doc({ id: "z" })], closingCash: null, bankBalance: null });
    expect(review.blocking.map((item) => item.id)).not.toContain("unimported_income:bc");
    expect(review.warnings.map((item) => item.id)).not.toContain("bank_not_reconciled");
  });
});

describe("buildSubmissionReview", () => {
  it("is ready only without blocking items and drops repeated ids", () => {
    const warning = { id: "w", severity: "warning" as const, message: "m", fix: "f", link: null };
    expect(buildSubmissionReview([[warning], [warning]])).toEqual({ ready: true, blocking: [], warnings: [warning] });
    const blocking = { ...warning, id: "b", severity: "blocking" as const };
    expect(buildSubmissionReview([[warning, blocking]]).ready).toBe(false);
  });
});
