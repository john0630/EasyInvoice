import { describe, expect, it } from "vitest";
import {
  emptyDependent,
  emptyTaxProfile,
  emptyTaxYear,
} from "./taxProfileDefaults";
import {
  buildDashboard,
  buildYaTaxContext,
  formatRm,
  lifestyleReliefPrompt,
} from "./taxDashboard";
import type { TaxLedgerLine, TaxState } from "./taxStorage";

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

function reliefLine(
  reliefType: string,
  amount: number,
  id = `relief-${reliefType}`,
): TaxLedgerLine {
  return {
    id,
    ya: 2026,
    date: "2026-12-22",
    description: reliefType,
    amount,
    kind: "relief",
    tax_treatment: "relief",
    relief_type: reliefType,
    source: "manual",
  };
}

describe("formatRm", () => {
  it("uses thousands separators for the relief prompt amounts", () => {
    expect(formatRm(800)).toBe("RM800");
    expect(formatRm(2500)).toBe("RM2,500");
  });

  it("puts the minus sign before RM for negative amounts", () => {
    expect(formatRm(-54500)).toBe("-RM54,500");
  });

  it("shows two decimals for amounts with sen", () => {
    expect(formatRm(9333.5)).toBe("RM9,333.50");
    expect(formatRm(-2728.68)).toBe("-RM2,728.68");
    expect(formatRm(0.1 + 0.2)).toBe("RM0.30");
  });
});

describe("lifestyleReliefPrompt", () => {
  it("matches the dashboard copy pattern", () => {
    expect(lifestyleReliefPrompt(800, 2500)).toBe(
      "Lifestyle: RM800 remaining of RM2,500. Keep receipts for books, devices, internet, or self-improvement courses.",
    );
  });
});

describe("missed claims", () => {
  function formBState(ledger: TaxLedgerLine[]): TaxState {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.tin = "IG123";
    profile.mykad_or_passport = "900101015555";
    profile.resident = true;
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";
    return emptyState({ profile, years: [year], ledger });
  }

  it("blocks the pack for an unlinked capital purchase and shows it only in the missed-claims card", () => {
    const state = formBState([
      {
        id: "income",
        ya: 2026,
        date: "2026-02-01",
        description: "Repair job",
        amount: 80000,
        kind: "business_income",
        tax_treatment: "taxable",
        source: "manual",
      },
      {
        id: "laptop",
        ya: 2026,
        date: "2026-03-01",
        description: "Laptop",
        amount: 6000,
        kind: "capital_purchase",
        tax_treatment: "taxable",
        source: "manual",
        expense_head: "capital_purchase",
      },
    ]);
    const context = buildYaTaxContext(state);
    expect(context.missedClaims.blocking).toBe(1);
    expect(context.readiness.ready).toBe(false);
    expect(context.readiness.missing.some((item) => item.includes('"Laptop"'))).toBe(true);
    // Chargeable 80,000 - 9,000 = 71,000 sits in the 19% band; 6,000 x 30% x 19% = 342.
    expect(context.missedClaims.estimated_total).toBe(342);

    const model = buildDashboard(state);
    expect(model.gaps.missing.some((item) => item.includes('"Laptop"'))).toBe(false);
    expect(model.missedClaims.findings[0].check).toBe("unlinked_capital_purchase");
  });
});

describe("buildDashboard", () => {
  it("reports no profile when the taxpayer profile is missing", () => {
    const model = buildDashboard(emptyState());
    expect(model.hasProfile).toBe(false);
    expect(model.status).toBe("draft");
    expect(model.form).toBe("BE");
    expect(model.showStatementsNav).toBe(false);
  });

  it("shows employment income and RM9,000 individual relief", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.tin = "IG123";
    profile.mykad_or_passport = "900101015555";
    const year = emptyTaxYear();
    year.has_employment = true;
    year.ea_gross = 60000;
    year.ea_pcb = 1000;
    year.status = "in_progress";

    const model = buildDashboard(
      emptyState({ profile, years: [year] }),
    );

    expect(model.hasProfile).toBe(true);
    expect(model.employmentIncome).toBe(60000);
    expect(model.totalIncome).toBe(60000);
    expect(model.status).toBe("in_progress");
    const individual = model.reliefs.find((row) => row.key === "individual");
    expect(individual?.claimed).toBe(9000);
    expect(individual?.cap).toBe(9000);
    expect(individual?.remaining).toBe(0);
    expect(model.computation?.relief_total).toBeGreaterThanOrEqual(9000);
    expect(model.computation?.chargeable_income).toBe(51000);
    expect(model.form).toBe("BE");
    expect(model.showStatementsNav).toBe(false);
  });

  it("uses dependent counts for child relief caps", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.dependents = [
      {
        ...emptyDependent(),
        name: "Child A",
        date_of_birth: "2016-06-01",
      },
      {
        ...emptyDependent(),
        name: "Child B",
        date_of_birth: "2018-03-15",
      },
    ];
    const year = emptyTaxYear();
    year.has_employment = true;
    year.ea_gross = 60000;
    year.ea_pcb = 0;

    const model = buildDashboard(emptyState({ profile, years: [year] }));
    const child = model.reliefs.find((row) => row.key === "child_under_18");
    expect(child?.claimed).toBe(4000);
    expect(child?.cap).toBe(4000);
  });

  it("uses the computeReliefs cap for a disabled tertiary child", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.dependents = [
      {
        ...emptyDependent(),
        name: "Disabled child",
        date_of_birth: "2006-01-01",
        studying: true,
        study_level: "tertiary",
        disabled: true,
      },
    ];
    const year = emptyTaxYear();
    year.has_employment = true;
    year.ea_gross = 60000;
    year.ea_pcb = 0;

    const model = buildDashboard(emptyState({ profile, years: [year] }));
    const disabled = model.reliefs.find((row) => row.key === "disabled_child");
    expect(disabled?.claimed).toBe(16000);
    expect(disabled?.cap).toBe(16000);
  });

  it("shows spouse cap 4000 and remaining room for alimony below the cap", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.marital_status = "divorced";
    profile.alimony_paid = 2000;
    const year = emptyTaxYear();
    year.has_employment = true;
    year.ea_gross = 60000;
    year.ea_pcb = 0;

    const model = buildDashboard(emptyState({ profile, years: [year] }));
    const spouse = model.reliefs.find((row) => row.key === "spouse");
    expect(spouse?.claimed).toBe(2000);
    expect(spouse?.cap).toBe(4000);
    expect(spouse?.remaining).toBe(2000);
  });

  it("claims the full spouse cap when married with a no-income spouse", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.marital_status = "married";
    profile.spouse_has_income = false;
    const year = emptyTaxYear();
    year.has_employment = true;
    year.ea_gross = 60000;
    year.ea_pcb = 0;

    const model = buildDashboard(emptyState({ profile, years: [year] }));
    const spouse = model.reliefs.find((row) => row.key === "spouse");
    expect(spouse?.claimed).toBe(4000);
    expect(spouse?.cap).toBe(4000);
    expect(spouse?.remaining).toBe(0);
  });

  it("splits income, expenses, exempt, and personal amounts", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_employment = true;
    year.has_business = true;
    year.has_other_income = true;
    year.form = "B";
    year.ea_gross = 36000;
    year.ea_pcb = 0;
    year.other_income = 1000;
    year.dividend_from_resident_companies = 100000;
    year.capital_allowance_manual_override = 1000;

    const ledger: TaxLedgerLine[] = [
      {
        id: "bi-1",
        ya: 2026,
        date: "2026-12-02",
        description: "invoice",
        amount: 20000,
        kind: "business_income",
        tax_treatment: "taxable",
        source: "manual",
      },
      {
        id: "be-1",
        ya: 2026,
        date: "2026-12-02",
        description: "supplies",
        amount: 5000,
        kind: "business_expense",
        tax_treatment: "taxable",
        source: "manual",
      },
      {
        id: "ex-1",
        ya: 2026,
        date: "2026-12-02",
        description: "exempt receipt",
        amount: 400,
        kind: "other_income",
        tax_treatment: "exempt",
        source: "manual",
      },
      {
        id: "p-1",
        ya: 2026,
        date: "2026-12-02",
        description: "groceries",
        amount: 80,
        kind: "personal",
        tax_treatment: "non_claimable",
        source: "manual",
      },
    ];

    const model = buildDashboard(
      emptyState({ profile, years: [year], ledger }),
    );

    expect(model.form).toBe("B");
    expect(model.showStatementsNav).toBe(true);
    expect(model.employmentIncome).toBe(36000);
    expect(model.businessIncome).toBe(20000);
    expect(model.otherIncome).toBe(1000);
    expect(model.totalIncome).toBe(57000);
    expect(model.businessExpenses).toBe(5000);
    expect(model.exemptIncome).toBe(100400);
    expect(model.personalSpending).toBe(80);
    expect(model.computation?.business_profit).toBe(14000);
    expect(model.taxableIncome).toBe(51000);
  });

  it("shows lifestyle remaining room with the required prompt", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_employment = true;
    year.ea_gross = 60000;
    year.ea_pcb = 0;

    const model = buildDashboard(
      emptyState({
        profile,
        years: [year],
        ledger: [reliefLine("lifestyle", 1700)],
      }),
    );

    const lifestyle = model.reliefs.find((row) => row.key === "lifestyle");
    expect(lifestyle?.claimed).toBe(1700);
    expect(lifestyle?.cap).toBe(2500);
    expect(lifestyle?.remaining).toBe(800);
    expect(lifestyle?.prompt).toBe(
      "Lifestyle: RM800 remaining of RM2,500. Keep receipts for books, devices, internet, or self-improvement courses.",
    );
  });

  it("ignores business ledger lines on a Form BE file", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.tin = "IG123";
    profile.mykad_or_passport = "900101015555";
    const year = emptyTaxYear();
    year.has_employment = true;
    year.ea_gross = 60000;
    year.ea_pcb = 1000;

    const model = buildDashboard(
      emptyState({
        profile,
        years: [year],
        ledger: [
          {
            id: "inv-6",
            ya: 2026,
            date: "2026-12-02",
            description: "invoice INV-0006",
            amount: 756,
            kind: "business_income",
            tax_treatment: "taxable",
            source: "invoice_import",
          },
          {
            id: "inv-8",
            ya: 2026,
            date: "2026-12-02",
            description: "invoice INV-0008",
            amount: 2800,
            kind: "business_income",
            tax_treatment: "taxable",
            source: "invoice_import",
          },
          {
            id: "supplies",
            ya: 2026,
            date: "2026-12-22",
            description: "Office supplies",
            amount: 45.5,
            kind: "business_expense",
            tax_treatment: "taxable",
            source: "manual",
          },
        ],
      }),
    );

    expect(model.form).toBe("BE");
    expect(model.businessIncome).toBe(0);
    expect(model.computation?.business_profit).toBe(0);
    expect(model.computation?.chargeable_income).toBe(51000);
  });

  it("does not run computation when the YA file has no income sources", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.tin = "IG123";
    profile.mykad_or_passport = "900101015555";
    const year = emptyTaxYear();

    const model = buildDashboard(emptyState({ profile, years: [year] }));
    expect(model.computation).toBeNull();
    expect(model.gaps.missing).toContain("Income sources");
  });

  it("lists pack gaps when the YA file is incomplete", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_employment = true;

    const model = buildDashboard(emptyState({ profile, years: [year] }));
    expect(model.computation).toBeNull();
    expect(model.gaps.missing).toContain("TIN");
    expect(model.gaps.missing).toContain("EA gross and PCB");
  });
});
