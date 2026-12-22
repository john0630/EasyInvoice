import { describe, expect, it } from "vitest";
import { emptyTaxProfile, emptyTaxYear } from "./taxProfileDefaults";
import { buildStatementsPage } from "./taxStatements";
import type { TaxBooks, TaxLedgerLine, TaxState } from "./taxStorage";

function emptyState(overrides: Partial<TaxState> = {}): TaxState {
  return {
    profile: null,
    years: [],
    ledger: [],
    vault: [],
    books: [],
    ...overrides,
  };
}

function line(
  kind: TaxLedgerLine["kind"],
  amount: number,
  description: string,
  id: string,
): TaxLedgerLine {
  return {
    id,
    ya: 2026,
    date: "2026-06-01",
    description,
    amount,
    kind,
    tax_treatment: kind === "personal" ? "non_claimable" : "taxable",
    source: "manual",
  };
}

const task4Books: TaxBooks = {
  ya: 2026,
  opening_cash: 1000,
  opening_receivables: 0,
  opening_payables: 0,
  opening_assets: 0,
  opening_capital: 1000,
  closing_receivables: 0,
  closing_payables: 0,
};

describe("buildStatementsPage", () => {
  it("marks Form BE files as statements not applying", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_employment = true;
    year.ea_gross = 60000;

    const model = buildStatementsPage(
      emptyState({ profile, years: [year] }),
    );

    expect(model.form).toBe("BE");
    expect(model.applies).toBe(false);
    expect(model.statements).toBeNull();
    expect(model.ya).toBe(2026);
  });

  it("builds the Task 4 balanced Form B fixture", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";
    year.capital_allowance = 0;

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          line("business_expense", 5000, "Supplies", "be-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.form).toBe("B");
    expect(model.applies).toBe(true);
    expect(model.statements?.profit_and_loss.net_profit).toBe(15000);
    expect(model.statements?.capital_account.closing_capital).toBe(14000);
    expect(model.statements?.balance_sheet.cash).toBe(14000);
    expect(model.statements?.balance_sheet.balanced).toBe(true);
    expect(model.statements?.balance_sheet.difference).toBe(0);
  });

  it("keeps employment income out of business P&L", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_employment = true;
    year.has_business = true;
    year.form = "B";
    year.ea_gross = 36000;
    year.capital_allowance = 0;

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("employment", 36000, "Salary", "emp-1"),
          line("business_income", 20000, "Sales", "bi-1"),
          line("business_expense", 5000, "Supplies", "be-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.statements?.profit_and_loss.business_income).toBe(20000);
    expect(model.statements?.profit_and_loss.net_profit).toBe(15000);
  });

  it("groups allowable expenses by ledger description", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          line("business_expense", 3000, "Supplies", "be-1"),
          line("business_expense", 2000, "Supplies", "be-2"),
          line("business_expense", 400, "Utilities", "be-3"),
          line("personal", 80, "Groceries", "p-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.expenseCategories).toEqual([
      { category: "Supplies", amount: 5000 },
      { category: "Utilities", amount: 400 },
    ]);
    expect(model.statements?.profit_and_loss.business_expenses).toBe(5400);
  });

  it("balances the sheet after capital allowance when books are consistent", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";
    year.capital_allowance = 1000;

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          line("business_expense", 5000, "Supplies", "be-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.statements?.profit_and_loss.net_profit).toBe(14000);
    expect(model.statements?.balance_sheet.assets).toBe(-1000);
    expect(model.statements?.balance_sheet.balanced).toBe(true);
    expect(model.statements?.balance_sheet.difference).toBe(0);
  });

  it("reports the balance sheet difference when the sheet does not balance", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";
    year.capital_allowance = 1000;

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [{ ...task4Books, closing_receivables: 500 }],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          line("business_expense", 5000, "Supplies", "be-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.statements?.profit_and_loss.net_profit).toBe(14000);
    expect(model.statements?.balance_sheet.balanced).toBe(false);
    expect(model.statements?.balance_sheet.difference).toBe(500);
  });
});
