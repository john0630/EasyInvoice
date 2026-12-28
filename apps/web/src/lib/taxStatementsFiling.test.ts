import { describe, expect, it } from "vitest";
import { emptyTaxProfile, emptyTaxYear } from "./taxProfileDefaults";
import { buildStatementsFiling } from "./taxStatementsFiling";
import { statementsPdfDataFromModel } from "./taxStatements";
import type { TaxState } from "./taxStorage";

function state(): TaxState {
  const profile = emptyTaxProfile();
  profile.full_name = "Amina";
  profile.mykad_or_passport = "900101015555";
  profile.tin = "IG123";
  const year = emptyTaxYear();
  year.has_business = true;
  year.form = "B";
  return {
    profile,
    years: [year],
    ledger: [
      {
        id: "inc",
        ya: 2026,
        date: "2026-07-06",
        description: "invoice INV-0002",
        amount: 2800,
        kind: "business_income",
        tax_treatment: "taxable",
        source: "invoice_import",
        source_document_id: "d1",
      },
    ],
    vault: [],
    books: [
      {
        ya: 2026,
        opening_cash: 0,
        opening_receivables: 0,
        opening_payables: 0,
        opening_assets: 0,
        opening_capital: 0,
        closing_receivables: 0,
        closing_payables: 0,
      },
    ],
    assets: [],
    usageProfiles: [],
  };
}

const businesses = [
  { id: "bc", name: "BC Tech Solutions", owned_by_me: true },
  { id: "ny", name: "Nyvotic Digital", owned_by_me: true },
];
const docs = [
  { id: "d1", kind: "invoice", number: "INV-0002", issue_date: "2026-07-06", grand_total: 2800, amount_paid: null, business_id: "bc" },
  { id: "d2", kind: "invoice", number: "INV-0001", issue_date: "2026-06-09", grand_total: 1848, amount_paid: null, business_id: "ny" },
];

describe("buildStatementsFiling", () => {
  it("names the statement business and blocks on the other owned business", () => {
    const filing = buildStatementsFiling({
      state: state(),
      docs,
      selfBilledInvoices: [],
      businesses,
      activeBusinessId: "ny",
    });
    expect(filing.model.pack?.tradingName).toBe("BC Tech Solutions");
    expect(filing.review.ready).toBe(false);
    expect(filing.review.blocking.map((item) => item.id)).toContain("other_business_income:ny");

    const pdf = statementsPdfDataFromModel(filing.model, filing.review)!;
    expect(pdf.draft).toBe(true);
    expect(pdf.outstanding.some((message) => message.includes("Nyvotic Digital"))).toBe(true);
  });

  it("produces a final filing set once the other business is not yours and the bank agrees", () => {
    const s = state();
    s.books[0].closing_bank_balance = 2800;
    s.vault = [
      {
        id: "v1",
        ya: 2026,
        original_filename: "INV-0002.pdf",
        mime_type: "application/pdf",
        category: "business-income",
        relief_type: null,
        date: "2026-07-06",
        amount: 2800,
        description: "invoice INV-0002",
        storage_path: "",
      },
    ];
    s.ledger[0].vault_file_id = "v1";
    const filing = buildStatementsFiling({
      state: s,
      docs,
      selfBilledInvoices: [],
      businesses: [businesses[0], { ...businesses[1], owned_by_me: false }],
      activeBusinessId: "bc",
    });
    expect(filing.review.blocking).toEqual([]);
    const pdf = statementsPdfDataFromModel(filing.model, filing.review)!;
    expect(pdf.draft).toBe(false);
    expect(pdf.outstanding).toEqual([]);
  });

  it("uses the imported statement's year-end balance only when none was entered", () => {
    const s = state();
    s.books[0].closing_bank_balance = null;
    const fromStatement = buildStatementsFiling({
      state: s,
      docs,
      selfBilledInvoices: [],
      businesses,
      activeBusinessId: "bc",
      statementBankBalance: (ya) => (ya === 2026 ? 2800 : null),
    });
    expect(
      fromStatement.model.pack?.accountNotes.find((note) => note.title === "Cash at bank")?.paragraphs[0],
    ).toMatch(/agrees with the bank statement/);

    s.books[0].closing_bank_balance = 100;
    const entered = buildStatementsFiling({
      state: s,
      docs,
      selfBilledInvoices: [],
      businesses,
      activeBusinessId: "bc",
      statementBankBalance: () => 2800,
    });
    expect(
      entered.model.pack?.accountNotes.find((note) => note.title === "Cash at bank")?.paragraphs[0],
    ).toMatch(/not reconciled/);
  });
});
