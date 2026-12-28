import { describe, expect, it } from "vitest";
import { emptyTaxProfile, emptyTaxYear } from "./taxProfileDefaults";
import { buildDashboard } from "./taxDashboard";
import {
  RETENTION_NOTE,
  buildEvidenceIndex,
  buildTaxPack,
} from "./taxPack";
import type {
  TaxLedgerLine,
  TaxState,
  TaxVaultFile,
} from "./taxStorage";

function emptyState(overrides: Partial<TaxState> = {}): TaxState {
  return {
    profile: null,
    years: [],
    ledger: [],
    vault: [],
    books: [],
    assets: [],
    usageProfiles: [],
    ...overrides,
  };
}

function aminaProfile() {
  const profile = emptyTaxProfile();
  profile.full_name = "Amina";
  profile.tin = "IG1234567890";
  profile.mykad_or_passport = "900101015555";
  return profile;
}

function aminaYear() {
  const year = emptyTaxYear();
  year.has_employment = true;
  year.ea_gross = 60000;
  year.ea_pcb = 1000;
  year.ea_epf_employee = 4000;
  year.ea_socso = 350;
  year.status = "pack_ready";
  return year;
}

function ledgerLine(
  overrides: Partial<TaxLedgerLine> &
    Pick<TaxLedgerLine, "id" | "kind" | "amount" | "description">,
): TaxLedgerLine {
  return {
    ya: 2026,
    date: "2026-12-22",
    tax_treatment: "taxable",
    source: "manual",
    ...overrides,
  };
}

function vaultFile(
  overrides: Partial<TaxVaultFile> & Pick<TaxVaultFile, "id" | "category">,
): TaxVaultFile {
  return {
    ya: 2026,
    original_filename: `${overrides.id}.pdf`,
    mime_type: "application/pdf",
    relief_type: null,
    date: "2026-12-22",
    amount: 0,
    description: overrides.id,
    storage_path: `data/tax-uploads/2026/${overrides.category}/${overrides.id}.pdf`,
    ...overrides,
  };
}

function savedAminaState(): TaxState {
  return emptyState({
    profile: aminaProfile(),
    years: [aminaYear()],
    ledger: [
      ledgerLine({
        id: "wizard-2026-relief-epf",
        kind: "relief",
        amount: 4000,
        description: "EPF",
        tax_treatment: "relief",
        relief_type: "epf",
      }),
      ledgerLine({
        id: "wizard-2026-relief-socso_eis",
        kind: "relief",
        amount: 350,
        description: "SOCSO / EIS",
        tax_treatment: "relief",
        relief_type: "socso_eis",
      }),
      ledgerLine({
        id: "upload-lifestyle",
        kind: "relief",
        amount: 200,
        description: "Lifestyle books receipt",
        tax_treatment: "relief",
        relief_type: "lifestyle",
        source: "upload",
        vault_file_id: "lifestyle-file",
      }),
      ledgerLine({
        id: "inv-6",
        kind: "business_income",
        amount: 756,
        description: "invoice INV-0006",
        source: "invoice_import",
      }),
      ledgerLine({
        id: "supplies",
        kind: "business_expense",
        amount: 45.5,
        description: "Office supplies",
      }),
      ledgerLine({
        id: "inv-8",
        kind: "business_income",
        amount: 2800,
        description: "invoice INV-0008",
        source: "invoice_import",
      }),
    ],
    vault: [
      vaultFile({
        id: "lifestyle-file",
        category: "tax-relief",
        original_filename: "lifestyle-receipt.pdf",
        relief_type: "lifestyle",
        amount: 200,
        description: "Lifestyle books receipt",
      }),
    ],
  });
}

describe("buildTaxPack", () => {
  it("matches dashboard figures for the saved Form BE Amina file", () => {
    const state = savedAminaState();
    const dashboard = buildDashboard(state);
    const pack = buildTaxPack(state);

    expect(pack.form).toBe("BE");
    expect(pack.ya).toBe(2026);
    expect(pack.employmentIncome).toBe(60000);
    expect(pack.computation?.chargeable_income).toBe(46450);
    expect(pack.computation?.pcb).toBe(1000);
    expect(pack.computation?.tax_payable).toBe(287);
    expect(pack.computation?.business_profit).toBe(0);
    expect(pack.computation?.chargeable_income).toBe(
      dashboard.computation?.chargeable_income,
    );
    expect(pack.computation?.tax_payable).toBe(dashboard.computation?.tax_payable);

    const byKey = Object.fromEntries(pack.fieldMap.map((row) => [row.key, row]));
    expect(byKey.employment_income.amount).toBe(60000);
    expect(byKey.relief_total.amount).toBe(dashboard.reliefTotal);
    expect(byKey.chargeable_income.amount).toBe(46450);
    expect(byKey.business_profit.amount).toBe(0);
    expect(byKey.pcb.amount).toBe(1000);
    expect(pack.fieldMap[0]?.key).toBe("employment_income");
    expect(pack.reliefTotal).toBeGreaterThanOrEqual(9000);
    expect(
      pack.reliefRows.find((row) => row.key === "individual")?.claimed,
    ).toBe(9000);
  });

  it("keeps the field map in MyTax section order from buildFieldMap", () => {
    const pack = buildTaxPack(savedAminaState());
    expect(pack.fieldMap.map((row) => row.key)).toEqual([
      "employment_income",
      "business_profit",
      "dividend_income",
      "dividend_exempt",
      "dividend_excess",
      "rental_income",
      "other_income",
      "aggregate_income",
      "donations_allowed",
      "relief_total",
      "chargeable_income",
      "dividend_tax",
      "tax_charged",
      "rebate",
      "zakat",
      "pcb",
      "tax_payable",
      "tax_refund",
    ]);
  });

  it("enables generate when pack-ready requirements are present even with missing-receipt warnings", () => {
    const pack = buildTaxPack(savedAminaState());
    expect(pack.ready).toBe(true);
    expect(pack.missing).toEqual([]);
    expect(pack.warnings).toContain("Ledger lines missing receipts");
  });

  it("disables generate when TIN is missing", () => {
    const profile = aminaProfile();
    profile.tin = "";
    const pack = buildTaxPack(
      emptyState({ profile, years: [aminaYear()] }),
    );
    expect(pack.ready).toBe(false);
    expect(pack.missing).toContain("TIN");
  });

  it("includes PCB, rebate, and zakat summary figures from the computation", () => {
    const pack = buildTaxPack(savedAminaState());
    expect(pack.pcbRebateZakat).toEqual({
      pcb: 1000,
      rebate: pack.computation?.rebate,
      zakat: pack.computation?.zakat,
      tax_payable: 287,
      tax_refund: 0,
    });
  });

  it("summarises the final computation when the YA file is complete", () => {
    const pack = buildTaxPack(savedAminaState());
    expect(pack.summary?.isEstimate).toBe(false);
    expect(pack.summary?.result.chargeable_income).toBe(46450);
    expect(pack.summary?.result.tax_payable).toBe(287);
    expect(pack.summary?.employmentIncome).toBe(60000);
    expect(pack.summary?.credits).toEqual({
      dividend_tax: 0,
      zakat_fitrah: 0,
      pcb: 1000,
    });
  });

  it("shows an estimate while the YA file is still incomplete", () => {
    const year = aminaYear();
    year.ea_pcb = null;
    const pack = buildTaxPack(
      emptyState({ profile: aminaProfile(), years: [year] }),
    );
    expect(pack.computation).toBeNull();
    expect(pack.summary?.isEstimate).toBe(true);
    expect(pack.summary?.result.chargeable_income).toBe(46650);
    expect(pack.summary?.credits.pcb).toBe(0);
  });

  it("has no summary before a profile or any income exists", () => {
    expect(buildTaxPack(emptyState()).summary).toBeNull();
    expect(
      buildTaxPack(emptyState({ profile: aminaProfile() })).summary,
    ).toBeNull();
  });

  it("hides Form B statements on a Form BE file", () => {
    const pack = buildTaxPack(savedAminaState());
    expect(pack.showStatements).toBe(false);
    expect(pack.statements).toBeNull();
  });

  it("puts refund bank details on the pack model", () => {
    const profile = aminaProfile();
    profile.bank_name = "Maybank";
    profile.bank_account = "1234567890";
    const pack = buildTaxPack(
      emptyState({ profile, years: [aminaYear()] }),
    );
    expect(pack.bankName).toBe("Maybank");
    expect(pack.bankAccount).toBe("1234567890");
    expect(pack.refundBankNote).toBeNull();
    expect(pack.coverSheet.bankName).toBe("Maybank");
    expect(pack.coverSheet.bankAccount).toBe("1234567890");
  });

  it("marks refund bank details as not set when both are empty", () => {
    const pack = buildTaxPack(savedAminaState());
    expect(pack.bankName).toBe("");
    expect(pack.bankAccount).toBe("");
    expect(pack.refundBankNote).toBe("Refund bank details are not set.");
    expect(pack.coverSheet.refundBankNote).toBe(
      "Refund bank details are not set.",
    );
  });

  it("shows donation excess as approved donations minus donations allowed, floored at 0", () => {
    const year = aminaYear();
    year.approved_donations = 10000;
    const pack = buildTaxPack(
      emptyState({ profile: aminaProfile(), years: [year] }),
    );
    expect(pack.computation?.aggregate_income).toBe(60000);
    expect(pack.donationsAllowed).toBe(6000);
    expect(pack.donationExcess).toBe(4000);
    expect(pack.computation?.donations_allowed).toBe(6000);
  });

  it("puts resident-company dividend income, exempt portion, and excess on the computation model", () => {
    const year = aminaYear();
    year.has_other_income = true;
    year.dividend_from_resident_companies = 100001;
    const pack = buildTaxPack(
      emptyState({ profile: aminaProfile(), years: [year] }),
    );
    expect(pack.dividendIncome).toBe(100001);
    expect(pack.dividendExempt).toBe(100000);
    expect(pack.dividendExcess).toBe(1);
    expect(pack.computation?.exempt_income).toBe(100000);
    expect(pack.computation?.dividend_tax).toBe(0.02);
  });

  it("includes Form B statements when the file is Form B", () => {
    const profile = aminaProfile();
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";
    year.zero_business_confirmed = true;
    const pack = buildTaxPack(
      emptyState({
        profile,
        years: [year],
        books: [
          {
            ya: 2026,
            opening_cash: 1000,
            opening_receivables: 0,
            opening_payables: 0,
            opening_assets: 0,
            opening_capital: 1000,
            closing_receivables: 0,
            closing_payables: 0,
          },
        ],
        ledger: [
          ledgerLine({
            id: "bi-1",
            kind: "business_income",
            amount: 20000,
            description: "Sales",
          }),
          ledgerLine({
            id: "be-1",
            kind: "business_expense",
            amount: 5000,
            description: "Supplies",
          }),
        ],
      }),
    );
    expect(pack.form).toBe("B");
    expect(pack.showStatements).toBe(true);
    expect(pack.statements?.profit_and_loss.net_profit).toBe(15000);
    expect(pack.fieldMap.find((row) => row.code !== "")?.key).toBe("business_profit");
    expect(pack.fieldMap.find((row) => row.key === "adjusted_income")?.amount).toBe(15000);
  });
});

describe("buildEvidenceIndex", () => {
  it("numbers files in income, expenses, reliefs, supporting order", () => {
    const index = buildEvidenceIndex(
      emptyState({
        vault: [
          vaultFile({
            id: "support-1",
            category: "supporting",
            original_filename: "ea.pdf",
            description: "EA form",
          }),
          vaultFile({
            id: "relief-1",
            category: "tax-relief",
            original_filename: "lifestyle-receipt.pdf",
            description: "Lifestyle books receipt",
          }),
          vaultFile({
            id: "expense-1",
            category: "business-expense",
            original_filename: "supplies.pdf",
            description: "Office supplies",
          }),
          vaultFile({
            id: "income-1",
            category: "business-income",
            original_filename: "invoice.pdf",
            description: "Sales invoice",
          }),
          vaultFile({
            id: "personal-1",
            category: "personal",
            original_filename: "groceries.pdf",
            description: "Groceries",
          }),
        ],
      }),
    );

    expect(index.groups.map((group) => group.key)).toEqual([
      "income",
      "expenses",
      "reliefs",
      "supporting",
    ]);
    expect(index.groups[0]?.files.map((file) => file.number)).toEqual([1]);
    expect(index.groups[0]?.files[0]?.filename).toBe("invoice.pdf");
    expect(index.groups[1]?.files[0]?.number).toBe(2);
    expect(index.groups[2]?.files[0]?.number).toBe(3);
    expect(index.groups[3]?.files.map((file) => file.filename)).toEqual([
      "ea.pdf",
      "groceries.pdf",
    ]);
    expect(index.groups[3]?.files.map((file) => file.number)).toEqual([4, 5]);
  });

  it("points each ledger line to its file or marks evidence missing", () => {
    const index = buildEvidenceIndex(
      emptyState({
        vault: [
          vaultFile({
            id: "lifestyle-file",
            category: "tax-relief",
            original_filename: "lifestyle-receipt.pdf",
          }),
        ],
        ledger: [
          ledgerLine({
            id: "with-file",
            kind: "relief",
            amount: 200,
            description: "Lifestyle books receipt",
            tax_treatment: "relief",
            vault_file_id: "lifestyle-file",
          }),
          ledgerLine({
            id: "no-file",
            kind: "business_income",
            amount: 756,
            description: "invoice INV-0006",
          }),
        ],
      }),
    );

    const withFile = index.ledgerLines.find((line) => line.id === "with-file");
    const missing = index.ledgerLines.find((line) => line.id === "no-file");
    expect(withFile?.evidence).toBe("File 1");
    expect(withFile?.fileNumber).toBe(1);
    expect(withFile?.fileId).toBe("lifestyle-file");
    expect(missing?.evidence).toBe("evidence missing");
    expect(missing?.fileNumber).toBeNull();
    expect(missing?.fileId).toBeNull();
  });

  it("puts the exact retention note on the cover sheet", () => {
    expect(RETENTION_NOTE).toBe("Keep this file for 7 years.");
    const pack = buildTaxPack(savedAminaState());
    expect(pack.coverSheet.retentionNote).toBe("Keep this file for 7 years.");
    expect(pack.coverSheet.taxpayerName).toBe("Amina");
    expect(pack.coverSheet.ya).toBe(2026);
    expect(pack.coverSheet.form).toBe("BE");
    expect(pack.coverSheet.workingPaperNote).toContain("working-paper");
    expect(pack.coverSheet.workingPaperNote).toContain(
      "not a statutory audit opinion",
    );
    expect(pack.coverSheet.checklist.warnings).toContain(
      "Ledger lines missing receipts",
    );
  });
});
