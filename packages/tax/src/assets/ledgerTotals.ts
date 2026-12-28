import { round2 } from "./dates";
import { splitLine } from "./usage";
import type { EngineLedgerLine, UsageProfile } from "./types";

export type BusinessLedgerTotals = {
  business_income: number;
  expenses_gross: number;
  expenses_business: number;
  private_share: number;
  non_deductible: number;
  expenses_by_head: Record<string, number>;
  cash_drawings: number;
  /** `capital_purchase` lines not linked to a register asset. */
  unlinked_capital_purchases: number;
  unconfirmed_share_lines: number;
  /** Cash the proprietor paid into the business account. */
  cash_capital_introduced: number;
  /** Cash moved from the business account into investments. */
  investments_paid: number;
  /** Non-business income (such as bank interest) credited to the business account. */
  other_receipts: number;
};

export function businessLedgerTotals(
  ledger: EngineLedgerLine[],
  profiles: UsageProfile[],
  ya: number,
): BusinessLedgerTotals {
  const totals: BusinessLedgerTotals = {
    business_income: 0,
    expenses_gross: 0,
    expenses_business: 0,
    private_share: 0,
    non_deductible: 0,
    expenses_by_head: {},
    cash_drawings: 0,
    unlinked_capital_purchases: 0,
    unconfirmed_share_lines: 0,
    cash_capital_introduced: 0,
    investments_paid: 0,
    other_receipts: 0,
  };
  for (const line of ledger) {
    if (line.ya !== ya) continue;
    if (line.kind === "business_income") totals.business_income += line.amount;
    else if (line.kind === "drawing") totals.cash_drawings += line.amount;
    else if (line.kind === "capital_introduced") totals.cash_capital_introduced += line.amount;
    else if (line.kind === "investment") totals.investments_paid += line.amount;
    else if (line.kind === "other_income" && line.source === "bank_statement") {
      totals.other_receipts += line.amount;
    } else if (line.kind === "capital_purchase" && !line.asset_id) {
      totals.unlinked_capital_purchases += line.amount;
    } else if (line.kind === "business_expense") {
      const split = splitLine(line, profiles);
      totals.expenses_gross += line.amount;
      totals.expenses_business += split.business_amount;
      totals.private_share += split.private_amount;
      if (line.non_deductible_reason) totals.non_deductible += split.business_amount;
      const head = line.expense_head ?? "";
      totals.expenses_by_head[head] = round2(
        (totals.expenses_by_head[head] ?? 0) + split.business_amount,
      );
      if (!split.confirmed) totals.unconfirmed_share_lines += 1;
    }
  }
  return {
    ...totals,
    business_income: round2(totals.business_income),
    expenses_gross: round2(totals.expenses_gross),
    expenses_business: round2(totals.expenses_business),
    private_share: round2(totals.private_share),
    non_deductible: round2(totals.non_deductible),
    cash_drawings: round2(totals.cash_drawings),
    unlinked_capital_purchases: round2(totals.unlinked_capital_purchases),
    cash_capital_introduced: round2(totals.cash_capital_introduced),
    investments_paid: round2(totals.investments_paid),
    other_receipts: round2(totals.other_receipts),
  };
}
