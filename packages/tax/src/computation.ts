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

/** Rate on the next ringgit of chargeable income. */
export function marginalTaxRate(chargeableIncome: number): number {
  const amount = Math.max(chargeableIncome, 0);
  return YA2026_RATE_BANDS.find((band) => amount < band.upTo)?.rate ?? 0;
}

export type TaxBracket = {
  index: number;
  from: number;
  upTo: number;
  rate: number;
};

export function taxBrackets(): TaxBracket[] {
  let from = 0;
  return YA2026_RATE_BANDS.map((band, index) => {
    const bracket = { index, from, upTo: band.upTo, rate: band.rate };
    from = band.upTo;
    return bracket;
  });
}

/** Band that taxes the last ringgit of chargeable income. */
export function taxBracketFor(chargeableIncome: number): TaxBracket {
  const amount = Math.max(chargeableIncome, 0);
  const brackets = taxBrackets();
  return (
    brackets.find((bracket) => amount <= bracket.upTo) ??
    brackets[brackets.length - 1]!
  );
}

export type TaxCreditsInput = {
  chargeable_income: number;
  dividend_tax: number;
  zakat_fitrah: number;
  pcb: number;
};

export type TaxFromChargeableResult = {
  chargeable_income: number;
  progressive_tax: number;
  tax_charged: number;
  rebate: number;
  zakat: number;
  /** Tax for the year after rebate and zakat, before PCB. */
  tax_after_credits: number;
  tax_payable: number;
  tax_refund: number;
};

export function taxFromChargeableIncome(
  input: TaxCreditsInput,
): TaxFromChargeableResult {
  const chargeable_income = round2(Math.max(input.chargeable_income, 0));
  const progressive_tax = taxOnChargeableIncome(chargeable_income);
  const tax_charged = round2(progressive_tax + input.dividend_tax);
  const rebate =
    chargeable_income <= YA2026_REBATE_CHARGEABLE_LIMIT ? YA2026_REBATE : 0;
  const afterRebate = Math.max(tax_charged - rebate, 0);
  const zakat = Math.min(input.zakat_fitrah, afterRebate);
  const tax_after_credits = round2(afterRebate - zakat);
  const net = round2(tax_after_credits - input.pcb);
  return {
    chargeable_income,
    progressive_tax,
    tax_charged,
    rebate,
    zakat,
    tax_after_credits,
    tax_payable: Math.max(net, 0),
    tax_refund: Math.max(-net, 0),
  };
}

export type BracketStep = {
  bracket: TaxBracket;
  /** Chargeable income at the edge of the current band. */
  chargeable_income: number;
  /** Distance from the current chargeable income to that edge. */
  distance: number;
  /** Change in tax for the year (after rebate and zakat) at that edge. */
  tax_difference: number;
};

export type BracketHints = {
  current: TaxBracket;
  /** Reduce chargeable income by `distance` to leave the current band. */
  lower: BracketStep | null;
  /** Income can rise by `distance` before the next band starts. */
  higher: BracketStep | null;
};

export function bracketHints(input: TaxCreditsInput): BracketHints {
  const base = taxFromChargeableIncome(input);
  const current = taxBracketFor(base.chargeable_income);
  const brackets = taxBrackets();
  const taxAt = (amount: number) =>
    taxFromChargeableIncome({ ...input, chargeable_income: amount })
      .tax_after_credits;

  const below = current.index > 0 ? brackets[current.index - 1]! : null;
  const above = brackets[current.index + 1] ?? null;
  return {
    current,
    lower: below
      ? {
          bracket: below,
          chargeable_income: current.from,
          distance: round2(base.chargeable_income - current.from),
          tax_difference: round2(taxAt(current.from) - base.tax_after_credits),
        }
      : null,
    higher: above
      ? {
          bracket: above,
          chargeable_income: current.upTo,
          distance: round2(current.upTo - base.chargeable_income),
          tax_difference: round2(taxAt(current.upTo) - base.tax_after_credits),
        }
      : null,
  };
}

export type BusinessAdjustmentInput = Pick<
  TaxComputationInput,
  | "business_income"
  | "business_expenses"
  | "capital_allowance"
  | "non_deductible"
  | "balancing_charge"
  | "balancing_allowance"
  | "unabsorbed_ca_brought_forward"
>;

export function businessAdjustment(input: BusinessAdjustmentInput) {
  const adjusted_income = round2(
    input.business_income -
      input.business_expenses +
      (input.non_deductible ?? 0) +
      (input.balancing_charge ?? 0) -
      (input.balancing_allowance ?? 0),
  );
  const ca_available = round2(input.capital_allowance + (input.unabsorbed_ca_brought_forward ?? 0));
  const ca_used = round2(Math.min(ca_available, Math.max(adjusted_income, 0)));
  return {
    adjusted_income,
    ca_available,
    ca_used,
    unabsorbed_ca_carried_forward: round2(ca_available - ca_used),
  };
}

export function computeTax(input: TaxComputationInput): TaxComputationResult {
  const form = resolveTaxForm(input.sources);
  const isB = form === "B";
  const { adjusted_income, ca_available, ca_used, unabsorbed_ca_carried_forward } = isB
    ? businessAdjustment(input)
    : { adjusted_income: 0, ca_available: 0, ca_used: 0, unabsorbed_ca_carried_forward: 0 };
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
  const dividend_tax = round2(dividendExcess * YA2026_DIVIDEND_TAX_RATE);
  const { tax_charged, rebate, zakat, tax_payable, tax_refund } =
    taxFromChargeableIncome({
      chargeable_income,
      dividend_tax,
      zakat_fitrah: input.zakat_fitrah,
      pcb: input.pcb,
    });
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
    tax_payable,
    tax_refund,
  };
}
