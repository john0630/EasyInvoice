export type StatementInput = {
  opening_cash: number;
  opening_receivables: number;
  opening_payables: number;
  opening_capital: number;
  closing_receivables: number;
  closing_payables: number;
  business_income: number;
  /** Business-expense lines as paid, including any private share. */
  expenses_gross: number;
  /** Business share of expense lines, charged in the P&L. */
  expenses_business: number;
  depreciation: number;
  disposal_gains: number;
  disposal_losses: number;
  disposal_proceeds: number;
  hp_interest_business: number;
  hp_interest_private: number;
  hp_instalments_paid: number;
  /** Upfront cost or deposit paid from business cash for assets bought this year. */
  asset_cash_purchases: number;
  /** Assets or deposits paid personally and brought into the business. */
  capital_introduced: number;
  /** Assets not in the register (book value or cost), paid from business cash this year. */
  unregistered_asset_purchases: number;
  opening_fixed_assets: number;
  closing_fixed_assets: number;
  opening_liabilities: number;
  closing_liabilities: number;
  cash_drawings: number;
  /** Cash paid into the business account by the proprietor. */
  cash_capital_introduced?: number;
  /** Non-business receipts (such as bank interest) credited to the business account. */
  other_receipts?: number;
  /** Cash moved from the business account into investments, held at cost. */
  investments_paid?: number;
};

export type StatementResult = {
  profit_and_loss: {
    business_income: number;
    business_expenses: number;
    hp_interest: number;
    depreciation: number;
    disposal_gains: number;
    disposal_losses: number;
    net_profit: number;
  };
  balance_sheet: {
    cash: number;
    receivables: number;
    investments: number;
    assets: number;
    payables: number;
    liabilities: number;
    capital: number;
    difference: number;
    balanced: boolean;
  };
  capital_account: {
    opening_capital: number;
    capital_introduced: number;
    other_receipts: number;
    net_profit: number;
    cash_drawings: number;
    private_use: number;
    drawings: number;
    closing_capital: number;
  };
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildStatements(input: StatementInput): StatementResult {
  const net_profit = round2(
    input.business_income -
      input.expenses_business -
      input.hp_interest_business -
      input.depreciation +
      input.disposal_gains -
      input.disposal_losses,
  );
  const cashCapital = input.cash_capital_introduced ?? 0;
  const otherReceipts = input.other_receipts ?? 0;
  const investments = round2(input.investments_paid ?? 0);
  const cash = round2(
    input.opening_cash +
      input.business_income -
      input.expenses_gross -
      input.hp_instalments_paid -
      input.asset_cash_purchases -
      input.unregistered_asset_purchases +
      input.disposal_proceeds -
      input.cash_drawings +
      cashCapital +
      otherReceipts -
      investments,
  );
  const private_use = round2(
    input.expenses_gross - input.expenses_business + input.hp_interest_private,
  );
  const drawings = round2(input.cash_drawings + private_use);
  const capital_introduced = round2(input.capital_introduced + cashCapital);
  const closing_capital = round2(
    input.opening_capital + capital_introduced + otherReceipts + net_profit - drawings,
  );
  const left = cash + input.closing_receivables + investments + input.closing_fixed_assets;
  const right = input.closing_payables + input.closing_liabilities + closing_capital;
  const difference = round2(left - right);
  return {
    profit_and_loss: {
      business_income: input.business_income,
      business_expenses: input.expenses_business,
      hp_interest: input.hp_interest_business,
      depreciation: input.depreciation,
      disposal_gains: input.disposal_gains,
      disposal_losses: input.disposal_losses,
      net_profit,
    },
    balance_sheet: {
      cash,
      receivables: input.closing_receivables,
      investments,
      assets: input.closing_fixed_assets,
      payables: input.closing_payables,
      liabilities: input.closing_liabilities,
      capital: closing_capital,
      difference,
      balanced: Math.abs(difference) < 0.005,
    },
    capital_account: {
      opening_capital: input.opening_capital,
      capital_introduced,
      other_receipts: round2(otherReceipts),
      net_profit,
      cash_drawings: input.cash_drawings,
      private_use,
      drawings,
      closing_capital,
    },
  };
}

export const EMPTY_STATEMENT_INPUT: StatementInput = {
  opening_cash: 0,
  opening_receivables: 0,
  opening_payables: 0,
  opening_capital: 0,
  closing_receivables: 0,
  closing_payables: 0,
  business_income: 0,
  expenses_gross: 0,
  expenses_business: 0,
  depreciation: 0,
  disposal_gains: 0,
  disposal_losses: 0,
  disposal_proceeds: 0,
  hp_interest_business: 0,
  hp_interest_private: 0,
  hp_instalments_paid: 0,
  asset_cash_purchases: 0,
  capital_introduced: 0,
  unregistered_asset_purchases: 0,
  opening_fixed_assets: 0,
  closing_fixed_assets: 0,
  opening_liabilities: 0,
  closing_liabilities: 0,
  cash_drawings: 0,
};
