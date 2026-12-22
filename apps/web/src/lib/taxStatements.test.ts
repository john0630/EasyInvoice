import { describe, expect, it } from "vitest";
import { emptyTaxProfile, emptyTaxYear } from "./taxProfileDefaults";
import {
  buildStatementsPage,
  formatStatementAmount,
} from "./taxStatements";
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

  it("groups allowable expenses by expense head and leaves blank heads uncategorised", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const supplies = line("business_expense", 3000, "Paper", "be-1");
    supplies.expense_head = "office_expenses";
    const moreSupplies = line("business_expense", 2000, "Toner", "be-2");
    moreSupplies.expense_head = "office_expenses";
    const utilities = line("business_expense", 400, "TNB bill", "be-3");
    utilities.expense_head = "utilities";
    const blank = line("business_expense", 150, "Misc", "be-4");

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          supplies,
          moreSupplies,
          utilities,
          blank,
          line("personal", 80, "Groceries", "p-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.expenseCategories).toEqual([
      { category: "Office expenses", amount: 5000 },
      { category: "Uncategorised", amount: 150 },
      { category: "Utilities", amount: 400 },
    ]);
    expect(model.statements?.profit_and_loss.business_expenses).toBe(5550);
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

  it("formats accountant amounts with parentheses for losses", () => {
    expect(formatStatementAmount(16800)).toBe("16,800.00");
    expect(formatStatementAmount(-37700)).toBe("(37,700.00)");
    expect(formatStatementAmount(0, true)).toBe("");
  });

  it("builds an accountant statement pack with a balanced trial balance", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.tin = "IG123";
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

    expect(model.pack?.entityName).toBe("Amina");
    expect(model.pack?.tin).toBe("IG123");
    expect(model.incomeCategories).toEqual([{ category: "Sales", amount: 20000 }]);
    expect(
      model.pack?.profitAndLoss.some(
        (row) => row.label === "SALES" && row.current === 20000,
      ),
    ).toBe(true);
    expect(model.pack?.trialBalance.balanced).toBe(true);
    expect(model.pack?.trialBalance.ytdDebit).toBe(
      model.pack?.trialBalance.ytdCredit,
    );
    expect(
      model.pack?.profitAndLoss.some((row) => row.label === "NET PROFIT/(LOSS)"),
    ).toBe(true);
    expect(
      model.pack?.balanceSheet.some((row) => row.label === "CASH AT BANK"),
    ).toBe(true);
  });

  it("presents a negative cash balance as a bank overdraft", () => {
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
          line("business_income", 1000, "Sales", "bi-1"),
          line("business_expense", 5000, "Supplies", "be-1"),
        ],
      }),
    );

    expect(model.statements?.balance_sheet.cash).toBe(-3000);
    expect(
      model.pack?.balanceSheet.some((row) => row.label === "BANK OVERDRAFT"),
    ).toBe(true);
    expect(
      model.pack?.trialBalance.rows.some(
        (row) => row.description === "BANK OVERDRAFT" && row.ytdCredit === 3000,
      ),
    ).toBe(true);
    expect(model.pack?.trialBalance.balanced).toBe(true);
  });

  it("shows self-billed item descriptions on the statements and keeps the reference on the schedule", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const expense = line(
      "business_expense",
      53000,
      "self-billed SBI-0001",
      "be-sbi-1",
    );
    expense.source = "invoice_import";
    expense.source_document_id = "sbi-1";

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          expense,
        ],
      }),
      {
        selfBilledInvoices: [
          {
            id: "sbi-1",
            number: "SBI-0001",
            issue_date: "2026-03-29",
            supplier_name: "Mohd Idzuan Bin Aziz",
            descriptions: ["Yamaha Tracer 9 GT (VKM2712)"],
          },
        ],
      },
    );

    expect(model.expenseCategories).toEqual([
      { category: "Uncategorised", amount: 53000 },
    ]);
    expect(
      model.pack?.profitAndLoss.some((row) => row.label === "UNCATEGORISED"),
    ).toBe(true);
    expect(
      model.pack?.profitAndLoss.some((row) =>
        row.label.includes("SELF-BILLED SBI-0001"),
      ),
    ).toBe(false);
    expect(model.pack?.selfBilledExpenses).toEqual([
      {
        date: "2026-06-01",
        reference: "SBI-0001",
        supplier: "Mohd Idzuan Bin Aziz",
        description: "Yamaha Tracer 9 GT (VKM2712)",
        amount: 53000,
      },
    ]);
    expect(
      model.pack?.complianceNotes.some((note) => note.includes("motor vehicle")),
    ).toBe(true);
  });

  it("prefers statement description on the self-billed schedule", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const expense = line(
      "business_expense",
      1500,
      "self-billed SBI-0002",
      "be-sbi-2",
    );
    expense.source = "invoice_import";
    expense.source_document_id = "sbi-2";
    expense.expense_head = "office_expenses";
    expense.statement_description = "Action camera for business shoots";

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          expense,
        ],
      }),
      {
        selfBilledInvoices: [
          {
            id: "sbi-2",
            number: "SBI-0002",
            issue_date: "2026-11-15",
            supplier_name: "Supplier",
            descriptions: ["Insta360 X5 Action Camera"],
          },
        ],
      },
    );

    expect(model.expenseCategories).toEqual([
      { category: "Office expenses", amount: 1500 },
    ]);
    expect(model.pack?.selfBilledExpenses[0]?.description).toBe(
      "Action camera for business shoots",
    );
  });

  it("keeps an accepted capital purchase out of P&L expenses", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const capital = line(
      "capital_purchase",
      53000,
      "Yamaha Tracer 9 GT",
      "cp-1",
    );
    capital.expense_head = "capital_purchase";

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          capital,
        ],
      }),
    );

    expect(model.expenseCategories).toEqual([]);
    expect(model.statements?.profit_and_loss.business_expenses).toBe(0);
    expect(model.capitalPurchases).toBe(53000);
  });
});
