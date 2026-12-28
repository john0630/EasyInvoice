import { describe, expect, it } from "vitest";
import { makeAsset, makeProfile } from "./assets/fixtures";
import { businessLedgerTotals } from "./assets/ledgerTotals";
import { assetYearSummary } from "./assets/summary";
import type { EngineLedgerLine, TaxAsset, UsageProfile } from "./assets/types";
import { EMPTY_STATEMENT_INPUT, buildStatements, type StatementInput } from "./statements";

describe("buildStatements", () => {
  it("computes net profit and a balanced sheet", () => {
    const result = buildStatements({
      ...EMPTY_STATEMENT_INPUT,
      opening_cash: 1000,
      opening_capital: 1000,
      business_income: 20000,
      expenses_gross: 5000,
      expenses_business: 5000,
      cash_drawings: 2000,
    });
    expect(result.profit_and_loss.net_profit).toBe(15000);
    expect(result.capital_account.closing_capital).toBe(14000);
    expect(result.balance_sheet.cash).toBe(14000);
    expect(result.balance_sheet.balanced).toBe(true);
  });

  it("moves the private share of costs to drawings", () => {
    const result = buildStatements({
      ...EMPTY_STATEMENT_INPUT,
      opening_cash: 1000,
      opening_capital: 1000,
      business_income: 20000,
      expenses_gross: 1000,
      expenses_business: 700,
    });
    expect(result.profit_and_loss.net_profit).toBe(19300);
    expect(result.capital_account.private_use).toBe(300);
    expect(result.balance_sheet.balanced).toBe(true);
  });

  it("reports the remaining difference when user balances are inconsistent", () => {
    const result = buildStatements({
      ...EMPTY_STATEMENT_INPUT,
      opening_cash: 1000,
      opening_capital: 1000,
      closing_receivables: 500,
      business_income: 20000,
      expenses_gross: 5000,
      expenses_business: 5000,
    });
    expect(result.balance_sheet.difference).toBe(500);
    expect(result.balance_sheet.balanced).toBe(false);
  });

  it("banks cash capital, other receipts and investments", () => {
    const result = buildStatements({
      ...EMPTY_STATEMENT_INPUT,
      business_income: 10000,
      expenses_gross: 1000,
      expenses_business: 1000,
      cash_capital_introduced: 50,
      other_receipts: 15,
      investments_paid: 5000,
    });
    expect(result.balance_sheet.cash).toBe(4065);
    expect(result.balance_sheet.investments).toBe(5000);
    expect(result.capital_account.capital_introduced).toBe(50);
    expect(result.capital_account.other_receipts).toBe(15);
    expect(result.capital_account.closing_capital).toBe(9065);
    expect(result.balance_sheet.balanced).toBe(true);
  });
});

describe("businessLedgerTotals bank movements", () => {
  it("totals capital introduced, investments and statement other income", () => {
    const ledger: EngineLedgerLine[] = [
      { id: "a", ya: 2026, date: "2026-01-16", amount: 50, kind: "capital_introduced" },
      { id: "b", ya: 2026, date: "2026-07-15", amount: 5000, kind: "investment" },
      { id: "c", ya: 2026, date: "2026-10-01", amount: 11.63, kind: "other_income", source: "bank_statement" },
      { id: "d", ya: 2026, date: "2026-10-01", amount: 900, kind: "other_income", source: "manual" },
    ];
    const totals = businessLedgerTotals(ledger, [], 2026);
    expect(totals.cash_capital_introduced).toBe(50);
    expect(totals.investments_paid).toBe(5000);
    expect(totals.other_receipts).toBe(11.63);
  });
});

function booksFor(
  assets: TaxAsset[],
  profiles: UsageProfile[],
  ledger: EngineLedgerLine[],
  ya: number,
  opening: { cash: number; capital: number },
): StatementInput {
  const totals = businessLedgerTotals(ledger, profiles, ya);
  const summary = assetYearSummary(assets, profiles, ledger, ya);
  return {
    ...EMPTY_STATEMENT_INPUT,
    opening_cash: opening.cash,
    opening_capital: opening.capital,
    business_income: totals.business_income,
    expenses_gross: totals.expenses_gross,
    expenses_business: totals.expenses_business,
    cash_drawings: totals.cash_drawings,
    depreciation: summary.depreciation,
    disposal_gains: summary.disposal_gains,
    disposal_losses: summary.disposal_losses,
    disposal_proceeds: summary.disposal_proceeds,
    hp_interest_business: summary.hp_interest_business,
    hp_interest_private: summary.hp_interest_private,
    hp_instalments_paid: summary.hp_instalments_paid,
    asset_cash_purchases: summary.cash_purchases,
    capital_introduced: summary.capital_introduced,
    opening_fixed_assets: summary.opening_nbv,
    closing_fixed_assets: summary.closing_nbv,
    opening_liabilities: summary.hp_opening_liability,
    closing_liabilities: summary.hp_closing_liability,
  };
}

const income: EngineLedgerLine = {
  id: "inc",
  ya: 2026,
  date: "2026-06-01",
  amount: 90000,
  kind: "business_income",
};
const petrol: EngineLedgerLine = {
  id: "petrol",
  ya: 2026,
  date: "2026-06-02",
  amount: 3000,
  kind: "business_expense",
  expense_head: "motor_vehicle_expenses",
  asset_id: "car",
};

describe("balance sheet fixtures balance exactly", () => {
  const vehicle = {
    id: "car",
    asset_class: "motor_vehicle" as const,
    vehicle: { commercial_licensed: false, condition: "new" as const, registration_no: "" },
  };

  it("car paid from business cash", () => {
    const assets = [makeAsset({ ...vehicle, acquired_on: "2026-04-10", cost: 90000 })];
    const profiles = [makeProfile("car", [{ ya: 2026, pct: 70 }])];
    const result = buildStatements(
      booksFor(assets, profiles, [income, petrol], 2026, { cash: 100000, capital: 100000 }),
    );
    expect(result.capital_account.private_use).toBe(900);
    expect(result.profit_and_loss.depreciation).toBe(13500);
    expect(result.balance_sheet.balanced).toBe(true);
  });

  it("car on hire-purchase with the deposit paid personally", () => {
    const assets = [
      makeAsset({
        ...vehicle,
        acquired_on: "2026-03-01",
        cost: 120000,
        paid_from: "personal",
        financing: {
          type: "hire_purchase",
          deposit: 12000,
          amount_financed: 108000,
          total_interest: 21600,
          instalments: 60,
          first_instalment_on: "2026-04-01",
          interest_method: "straight_line",
          actual_interest_by_ya: [],
        },
      }),
    ];
    const ledger: EngineLedgerLine[] = [
      income,
      petrol,
      ...Array.from({ length: 9 }, (_, index) => ({
        id: `hp-${index}`,
        ya: 2026,
        date: `2026-${String(index + 4).padStart(2, "0")}-01`,
        amount: 2160,
        kind: "hp_instalment",
        asset_id: "car",
      })),
    ];
    const profiles = [makeProfile("car", [{ ya: 2026, pct: 70 }])];
    const input = booksFor(assets, profiles, ledger, 2026, { cash: 20000, capital: 20000 });
    const result = buildStatements(input);
    expect(input.capital_introduced).toBe(12000);
    expect(input.hp_interest_business).toBe(2268);
    expect(input.closing_liabilities).toBe(91800);
    expect(result.balance_sheet.balanced).toBe(true);
  });

  it("mid-year disposal", () => {
    const assets = [
      makeAsset({
        id: "laptop",
        asset_class: "ict",
        acquired_on: "2025-01-10",
        cost: 6000,
        depreciation: { method: "straight_line", useful_life_years: 3 },
        opening_position: {
          first_ya: 2026,
          qualifying_cost_to_date: 6000,
          allowances_claimed_to_date: 3600,
          residual_expenditure: 2400,
          accumulated_depreciation: 2000,
          hp_principal_outstanding: 0,
        },
        disposal: { date: "2026-07-01", proceeds: 3500, kind: "sold" },
      }),
    ];
    const input = booksFor(assets, [], [income], 2026, { cash: 10000, capital: 14000 });
    const result = buildStatements(input);
    expect(input.opening_fixed_assets).toBe(4000);
    expect(input.depreciation).toBe(1000);
    expect(input.disposal_gains).toBe(500);
    expect(result.balance_sheet.assets).toBe(0);
    expect(result.balance_sheet.balanced).toBe(true);
  });

  it("asset brought in through an opening position with hire-purchase outstanding", () => {
    const assets = [
      makeAsset({
        ...vehicle,
        acquired_on: "2024-01-15",
        cost: 100000,
        financing: {
          type: "hire_purchase",
          deposit: 10000,
          amount_financed: 90000,
          total_interest: 18000,
          instalments: 60,
          first_instalment_on: "2024-02-01",
          interest_method: "straight_line",
          actual_interest_by_ya: [],
        },
        opening_position: {
          first_ya: 2026,
          qualifying_cost_to_date: 46000,
          allowances_claimed_to_date: 27600,
          residual_expenditure: 18400,
          accumulated_depreciation: 39000,
          hp_principal_outstanding: 55500,
        },
      }),
    ];
    const ledger: EngineLedgerLine[] = Array.from({ length: 12 }, (_, index) => ({
      id: `hp-${index}`,
      ya: 2026,
      date: `2026-${String(index + 1).padStart(2, "0")}-01`,
      amount: 1800,
      kind: "hp_instalment",
      asset_id: "car",
    }));
    const opening = { cash: 50000, capital: 50000 + 61000 - 55500 };
    const input = booksFor(assets, [], [income, ...ledger], 2026, opening);
    const result = buildStatements(input);
    expect(input.opening_fixed_assets).toBe(61000);
    expect(input.opening_liabilities).toBe(55500);
    expect(input.closing_liabilities).toBe(37500);
    expect(result.balance_sheet.balanced).toBe(true);
  });
});
