import type { TaxComputationResult } from "./computation";
import type { ReliefResult, TaxForm } from "./types";

export type FieldMapProfile = {
  full_name: string;
  tin: string;
};

export type FieldMapYear = {
  ya: number;
  ea_gross: number | null;
  other_income: number;
  rental_income?: number;
  dividend_from_resident_companies?: number;
};

export type FieldMapRow = {
  key: string;
  code: string;
  label: string;
  amount: number;
};

const FORM_BE_KEYS = [
  "employment_income",
  "business_profit",
  "dividend_income",
  "dividend_exempt",
  "dividend_excess",
  "rental_income",
  "other_income",
  "aggregate_income",
  "donations_allowed",
  "relief_total",
  "chargeable_income",
  "dividend_tax",
  "tax_charged",
  "rebate",
  "zakat",
  "pcb",
  "tax_payable",
  "tax_refund",
] as const;

const FORM_B_KEYS = [
  "adjusted_income",
  "capital_allowance_absorbed",
  "unabsorbed_ca_carried_forward",
  "business_profit",
  "employment_income",
  "dividend_income",
  "dividend_exempt",
  "dividend_excess",
  "rental_income",
  "other_income",
  "aggregate_income",
  "donations_allowed",
  "relief_total",
  "chargeable_income",
  "dividend_tax",
  "tax_charged",
  "rebate",
  "zakat",
  "pcb",
  "tax_payable",
  "tax_refund",
] as const;

type FieldMapKey = (typeof FORM_BE_KEYS)[number] | (typeof FORM_B_KEYS)[number];

const LABELS: Record<FieldMapKey, string> = {
  adjusted_income: "Adjusted business income (working, from the tax computation)",
  capital_allowance_absorbed: "Capital allowance claimed this year (working)",
  unabsorbed_ca_carried_forward: "Unabsorbed capital allowance carried forward (working)",
  employment_income: "Employment income",
  business_profit: "Business profit",
  dividend_income: "Resident-company dividends",
  dividend_exempt: "Exempt resident-company dividends",
  dividend_excess: "Resident-company dividends above exemption",
  rental_income: "Rental income",
  other_income: "Other income",
  aggregate_income: "Aggregate income",
  donations_allowed: "Donations allowed",
  relief_total: "Relief total",
  chargeable_income: "Chargeable income",
  tax_charged: "Tax charged",
  dividend_tax: "Tax on resident-company dividends",
  rebate: "Rebate",
  zakat: "Zakat",
  pcb: "PCB",
  tax_payable: "Tax payable",
  tax_refund: "Tax refund",
};

const FORM_BE_CODES: Record<FieldMapKey, string> = {
  adjusted_income: "",
  capital_allowance_absorbed: "",
  unabsorbed_ca_carried_forward: "",
  employment_income: "B1",
  business_profit: "",
  dividend_income: "",
  dividend_exempt: "",
  dividend_excess: "B2",
  rental_income: "B3",
  other_income: "B4",
  aggregate_income: "B6",
  donations_allowed: "B9",
  relief_total: "B13",
  chargeable_income: "B14",
  dividend_tax: "B16",
  tax_charged: "B19",
  rebate: "B21",
  zakat: "B21",
  pcb: "B27",
  tax_payable: "B28",
  tax_refund: "B28",
};

const FORM_B_CODES: Record<FieldMapKey, string> = {
  adjusted_income: "",
  capital_allowance_absorbed: "",
  unabsorbed_ca_carried_forward: "",
  employment_income: "B7",
  business_profit: "B1",
  dividend_income: "",
  dividend_exempt: "",
  dividend_excess: "B8",
  rental_income: "B9",
  other_income: "B10",
  aggregate_income: "B12",
  donations_allowed: "B18",
  relief_total: "B24",
  chargeable_income: "B25",
  dividend_tax: "B27",
  tax_charged: "B30",
  rebate: "B32",
  zakat: "B32",
  pcb: "B38",
  tax_payable: "B39",
  tax_refund: "B39",
};

function keysFor(form: TaxForm): readonly FieldMapKey[] {
  // Form B rows without a code are workings that back up B1; they are not typed into MyTax.
  return form === "B" ? FORM_B_KEYS : FORM_BE_KEYS;
}

function codesFor(form: TaxForm): Record<FieldMapKey, string> {
  return form === "B" ? FORM_B_CODES : FORM_BE_CODES;
}

export function buildFieldMap(
  _profile: FieldMapProfile,
  ya: FieldMapYear,
  computation: TaxComputationResult,
  reliefs: ReliefResult,
): FieldMapRow[] {
  const rental = Math.max(ya.rental_income ?? 0, 0);
  const remainingOther = Math.max(ya.other_income - rental, 0);
  const dividendIncome = Math.max(ya.dividend_from_resident_companies ?? 0, 0);
  const dividendExempt = computation.exempt_income;
  const dividendExcess = Math.max(dividendIncome - dividendExempt, 0);
  const amounts: Record<FieldMapKey, number> = {
    adjusted_income: computation.adjusted_income,
    capital_allowance_absorbed: computation.ca_used,
    unabsorbed_ca_carried_forward: computation.unabsorbed_ca_carried_forward,
    employment_income: ya.ea_gross ?? 0,
    business_profit: computation.business_profit,
    dividend_income: dividendIncome,
    dividend_exempt: dividendExempt,
    dividend_excess: dividendExcess,
    rental_income: rental,
    other_income: remainingOther,
    aggregate_income: computation.aggregate_income,
    donations_allowed: computation.donations_allowed,
    relief_total: reliefs.total,
    chargeable_income: computation.chargeable_income,
    tax_charged: computation.tax_charged,
    dividend_tax: computation.dividend_tax,
    rebate: computation.rebate,
    zakat: computation.zakat,
    pcb: computation.pcb,
    tax_payable: computation.tax_payable,
    tax_refund: computation.tax_refund,
  };
  const codes = codesFor(computation.form);
  return keysFor(computation.form).map((key) => ({
    key,
    code: codes[key],
    label: LABELS[key],
    amount: amounts[key],
  }));
}
