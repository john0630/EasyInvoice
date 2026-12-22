import { describe, expect, it } from "vitest";
import { buildStatements } from "./statements";

describe("buildStatements", () => {
  it("computes net profit and a balanced sheet", () => {
    const result = buildStatements({
      opening_cash: 1000,
      opening_receivables: 0,
      opening_payables: 0,
      opening_assets: 0,
      opening_capital: 1000,
      closing_receivables: 0,
      closing_payables: 0,
      business_income: 20000,
      business_expenses: 5000,
      capital_allowance: 0,
      capital_purchases: 0,
      drawings: 2000,
    });
    expect(result.profit_and_loss.net_profit).toBe(15000);
    expect(result.capital_account.closing_capital).toBe(14000);
    expect(result.balance_sheet.cash).toBe(14000);
    expect(result.balance_sheet.balanced).toBe(true);
  });

  it("reduces closing assets by capital allowance so the sheet balances", () => {
    const result = buildStatements({
      opening_cash: 1000,
      opening_receivables: 0,
      opening_payables: 0,
      opening_assets: 0,
      opening_capital: 1000,
      closing_receivables: 0,
      closing_payables: 0,
      business_income: 20000,
      business_expenses: 5000,
      capital_allowance: 1000,
      capital_purchases: 0,
      drawings: 2000,
    });
    expect(result.profit_and_loss.net_profit).toBe(14000);
    expect(result.capital_account.closing_capital).toBe(13000);
    expect(result.balance_sheet.cash).toBe(14000);
    expect(result.balance_sheet.assets).toBe(-1000);
    expect(result.balance_sheet.difference).toBe(0);
    expect(result.balance_sheet.balanced).toBe(true);
  });

  it("reports the remaining difference when books are otherwise inconsistent", () => {
    const result = buildStatements({
      opening_cash: 1000,
      opening_receivables: 0,
      opening_payables: 0,
      opening_assets: 0,
      opening_capital: 1000,
      closing_receivables: 500,
      closing_payables: 0,
      business_income: 20000,
      business_expenses: 5000,
      capital_allowance: 1000,
      capital_purchases: 0,
      drawings: 2000,
    });
    expect(result.balance_sheet.difference).toBe(500);
    expect(result.balance_sheet.balanced).toBe(false);
  });
});
