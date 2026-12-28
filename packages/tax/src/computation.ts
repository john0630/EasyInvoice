import { computeReliefs } from "./reliefs";
import { resolveTaxForm } from "./routing";
import type { IncomeSources, ReliefInput, ReliefResult, TaxForm } from "./types";
import {
  YA2026_DIVIDEND_EXEMPTION,
  YA2026_DIVIDEND_TAX_RATE,
  YA2026_DONATION_LIMIT_RATE,
  YA2026_RATE_BANDS,
  YA2026_REBATE,
  YA2026_REBATE_CHARGEABLE_LIMIT,
} from "./ya2026";

export type TaxComputationInput = {
  sources: IncomeSources;
  employment_income: number;
  business_income: number;
  /** P&L charges other than depreciation and disposal results (business share). */
  business_expenses: number;
  /** Claimable capital allowance for this YA (business share). */
  capital_allowance: number;
  /** Amounts in `business_expenses` that are not deductible, such as fines. */
  non_deductible?: number;
  balancing_charge?: number;
  balancing_allowance?: number;
  unabsorbed_ca_brought_forward?: number;
  other_income: number;
  dividend_from_resident_companies: number;
  donations: number;
  zakat_fitrah: number;
  pcb: number;
  relief: ReliefInput;
};

export type TaxComputationResult = {
  form: TaxForm;
  /** Adjusted business income after balancing adjustments, before capital allowance. */
  adjusted_income: number;
  ca_available: number;
  ca_used: number;
  unabsorbed_ca_carried_forward: number;
  /** Statutory business income; negative only for a genuine adjusted loss. */
  business_profit: number;
  business_loss: number;
  exempt_income: number;
  aggregate_income: number;
  donations_allowed: number;
  relief_total: number;
  reliefs: ReliefResult;
  chargeable_income: number;
  tax_charged: number;
  dividend_tax: number;
  rebate: number;
  zakat: number;
  pcb: number;
  tax_payable: number;
  tax_refund: number;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function taxOnChargeableIncome(amount: number): number {
  let remaining = Math.max(amount, 0);
  let last = 0;
  let tax = 0;
  for (const band of YA2026_RATE_BANDS) {
    const width = band.upTo - last;
    const slice = Math.min(remaining, width);
    tax += slice * band.rate;
    remaining -= slice;
    last = band.upTo;
    if (remaining <= 0) break;
  }
  return round2(tax);
}

export function computeTax(input: TaxComputationInput): TaxComputationResult {
  const form = resolveTaxForm(input.sources);
  const businessIncome = form === "B" ? input.business_income : 0;
  const businessExpenses = form === "B" ? input.business_expenses : 0;
  const isB = form === "B";
  const adjusted_income = isB
    ? round2(
        businessIncome -
          businessExpenses +
          (input.non_deductible ?? 0) +
          (input.balancing_charge ?? 0) -
          (input.balancing_allowance ?? 0),
      )
    : 0;
  const ca_available = isB
    ? round2(input.capital_allowance + (input.unabsorbed_ca_brought_forward ?? 0))
    : 0;
  const ca_used = round2(Math.min(ca_available, Math.max(adjusted_income, 0)));
  const unabsorbed_ca_carried_forward = round2(ca_available - ca_used);
  const business_profit = round2(adjusted_income - ca_used);
  const business_loss = Math.max(-business_profit, 0);
  const exempt_income = Math.min(
    input.dividend_from_resident_companies,
    YA2026_DIVIDEND_EXEMPTION,
  );
  const dividendExcess = Math.max(
    input.dividend_from_resident_companies - YA2026_DIVIDEND_EXEMPTION,
    0,
  );
  const aggregate_income = round2(
    input.employment_income + business_profit + input.other_income,
  );
  const donations_allowed = round2(
    Math.min(
      input.donations,
      Math.max(aggregate_income, 0) * YA2026_DONATION_LIMIT_RATE,
    ),
  );
  const reliefs = computeReliefs(input.relief);
  const chargeable_income = round2(
    Math.max(aggregate_income - donations_allowed - reliefs.total, 0),
  );
  const progressive = taxOnChargeableIncome(chargeable_income);
  const dividend_tax = round2(dividendExcess * YA2026_DIVIDEND_TAX_RATE);
  const tax_charged = round2(progressive + dividend_tax);
  const rebate =
    chargeable_income <= YA2026_REBATE_CHARGEABLE_LIMIT ? YA2026_REBATE : 0;
  const afterRebate = Math.max(tax_charged - rebate, 0);
  const zakat = Math.min(input.zakat_fitrah, afterRebate);
  const afterZakat = round2(afterRebate - zakat);
  const net = round2(afterZakat - input.pcb);
  return {
    form,
    adjusted_income,
    ca_available,
    ca_used,
    unabsorbed_ca_carried_forward,
    business_profit,
    business_loss,
    exempt_income,
    aggregate_income,
    donations_allowed,
    relief_total: reliefs.total,
    reliefs,
    chargeable_income,
    tax_charged,
    dividend_tax,
    rebate,
    zakat,
    pcb: input.pcb,
    tax_payable: Math.max(net, 0),
    tax_refund: Math.max(-net, 0),
  };
}
