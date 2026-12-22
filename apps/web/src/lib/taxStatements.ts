import {
  buildStatements,
  resolveTaxForm,
  type StatementResult,
  type TaxForm,
} from "@easy-invoice/tax";
import { DEFAULT_YA, emptyTaxYear } from "./taxProfileDefaults";
import type { TaxState, TaxYearFile } from "./taxStorage";

export type ExpenseCategoryRow = {
  category: string;
  amount: number;
};

export type StatementsPageModel = {
  form: TaxForm;
  ya: number;
  applies: boolean;
  taxpayerName: string;
  statements: StatementResult | null;
  expenseCategories: ExpenseCategoryRow[];
};

function yearForStatements(state: TaxState): TaxYearFile {
  const stored = state.years.find((item) => item.ya === DEFAULT_YA);
  const year = stored ? { ...emptyTaxYear(), ...stored } : emptyTaxYear();
  year.form = resolveTaxForm({
    has_employment: year.has_employment,
    has_business: year.has_business,
    has_other_income: year.has_other_income,
  });
  return year;
}

function sumLedger(
  state: TaxState,
  predicate: (line: TaxState["ledger"][number]) => boolean,
): number {
  return state.ledger
    .filter((line) => line.ya === DEFAULT_YA && predicate(line))
    .reduce((sum, line) => sum + line.amount, 0);
}

export function expenseCategoriesFromLedger(
  ledger: TaxState["ledger"],
): ExpenseCategoryRow[] {
  const totals = new Map<string, number>();
  for (const line of ledger) {
    if (line.ya !== DEFAULT_YA || line.kind !== "business_expense") continue;
    const category = line.description.trim() || "Uncategorised";
    totals.set(category, (totals.get(category) ?? 0) + line.amount);
  }
  return [...totals.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => a.category.localeCompare(b.category));
}

export function buildStatementsPage(state: TaxState): StatementsPageModel {
  const year = yearForStatements(state);
  const form = year.form;
  const taxpayerName = state.profile?.full_name ?? "";

  if (form !== "B") {
    return {
      form,
      ya: DEFAULT_YA,
      applies: false,
      taxpayerName,
      statements: null,
      expenseCategories: [],
    };
  }

  const books = state.books.find((item) => item.ya === DEFAULT_YA);
  const businessIncome = sumLedger(
    state,
    (line) => line.kind === "business_income",
  );
  const businessExpenses = sumLedger(
    state,
    (line) => line.kind === "business_expense",
  );

  return {
    form,
    ya: DEFAULT_YA,
    applies: true,
    taxpayerName,
    statements: buildStatements({
      opening_cash: books?.opening_cash ?? 0,
      opening_receivables: books?.opening_receivables ?? 0,
      opening_payables: books?.opening_payables ?? 0,
      opening_assets: books?.opening_assets ?? 0,
      opening_capital: books?.opening_capital ?? 0,
      closing_receivables: books?.closing_receivables ?? 0,
      closing_payables: books?.closing_payables ?? 0,
      business_income: businessIncome,
      business_expenses: businessExpenses,
      capital_allowance: year.capital_allowance,
      capital_purchases: sumLedger(
        state,
        (line) => line.kind === "capital_purchase",
      ),
      drawings: sumLedger(state, (line) => line.kind === "drawing"),
    }),
    expenseCategories: expenseCategoriesFromLedger(state.ledger),
  };
}
