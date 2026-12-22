export type StatementInput = {
  opening_cash: number;
  opening_receivables: number;
  opening_payables: number;
  opening_assets: number;
  opening_capital: number;
  closing_receivables: number;
  closing_payables: number;
  business_income: number;
  business_expenses: number;
  capital_allowance: number;
  capital_purchases: number;
  drawings: number;
};

export type StatementResult = {
  profit_and_loss: {
    business_income: number;
    business_expenses: number;
    capital_allowance: number;
    net_profit: number;
  };
  balance_sheet: {
    cash: number;
    receivables: number;
    assets: number;
    payables: number;
    capital: number;
    difference: number;
    balanced: boolean;
  };
  capital_account: {
    opening_capital: number;
    net_profit: number;
    drawings: number;
    closing_capital: number;
  };
};

export function buildStatements(input: StatementInput): StatementResult {
  const net_profit =
    input.business_income - input.business_expenses - input.capital_allowance;
  const cash =
    input.opening_cash +
    input.business_income -
    input.business_expenses -
    input.capital_purchases -
    input.drawings;
  const assets =
    input.opening_assets + input.capital_purchases - input.capital_allowance;
  const closing_capital = input.opening_capital + net_profit - input.drawings;
  const left = cash + input.closing_receivables + assets;
  const right = input.closing_payables + closing_capital;
  return {
    profit_and_loss: {
      business_income: input.business_income,
      business_expenses: input.business_expenses,
      capital_allowance: input.capital_allowance,
      net_profit,
    },
    balance_sheet: {
      cash,
      receivables: input.closing_receivables,
      assets,
      payables: input.closing_payables,
      capital: closing_capital,
      difference: left - right,
      balanced: left === right,
    },
    capital_account: {
      opening_capital: input.opening_capital,
      net_profit,
      drawings: input.drawings,
      closing_capital,
    },
  };
}
