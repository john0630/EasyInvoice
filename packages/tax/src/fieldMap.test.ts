import { describe, expect, it } from "vitest";
import { computeTax } from "./computation";
import { buildFieldMap } from "./fieldMap";
import { computeReliefs } from "./reliefs";

const reliefInput = {
  profile: {
    disabled_self: false,
    marital_status: "single" as const,
    spouse_has_income: true,
    spouse_disabled: false,
    alimony_paid: 0,
    dependents: [],
  },
  spend: {},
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

function codedSequence(rows: { code: string }[]): string[] {
  return rows.map((row) => row.code).filter((code) => code !== "");
}

describe("buildFieldMap", () => {
  it("maps Form BE employment income to B1 and includes computed figures", () => {
    const reliefs = computeReliefs(reliefInput);
    const computation = computeTax({
      sources: { has_employment: true, has_business: false, has_other_income: false },
      employment_income: 60000,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 1000,
      relief: reliefInput,
    });

    const rows = buildFieldMap(
      { full_name: "Amina", tin: "IG1234567890" },
      { ya: 2026, ea_gross: 60000, other_income: 0 },
      computation,
      reliefs,
    );
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));

    expect(rows.map((row) => row.key)).toEqual([...FORM_BE_KEYS]);
    expect(codedSequence(rows)).toEqual([
      "B1",
      "B2",
      "B3",
      "B4",
      "B6",
      "B9",
      "B13",
      "B14",
      "B16",
      "B19",
      "B21",
      "B21",
      "B27",
      "B28",
      "B28",
    ]);
    expect(byKey.employment_income.code).toBe("B1");
    expect(byKey.employment_income.amount).toBe(60000);
    expect(byKey.business_profit.amount).toBe(0);
    expect(byKey.aggregate_income.amount).toBe(60000);
    expect(byKey.relief_total.amount).toBe(9000);
    expect(byKey.chargeable_income.code).toBe("B14");
    expect(byKey.chargeable_income.amount).toBe(51000);
    expect(byKey.dividend_tax.code).toBe("B16");
    expect(byKey.tax_charged.code).toBe("B19");
    expect(byKey.tax_charged.amount).toBe(1610);
    expect(byKey.pcb.amount).toBe(1000);
    expect(byKey.tax_payable.amount).toBe(610);
    expect(byKey.tax_refund.amount).toBe(0);
  });

  it("maps Form B in MyTax order with business before employment", () => {
    const reliefs = computeReliefs(reliefInput);
    const computation = computeTax({
      sources: { has_employment: true, has_business: true, has_other_income: true },
      employment_income: 36000,
      business_income: 20000,
      business_expenses: 5000,
      capital_allowance: 1000,
      other_income: 2000,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: reliefInput,
    });

    const rows = buildFieldMap(
      { full_name: "Amina", tin: "IG1234567890" },
      { ya: 2026, ea_gross: 36000, other_income: 2000 },
      computation,
      reliefs,
    );
    const keys = rows.map((row) => row.key);
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));

    expect(keys.indexOf("business_profit")).toBeLessThan(keys.indexOf("employment_income"));
    expect(keys).toEqual([...FORM_B_KEYS]);
    expect(codedSequence(rows)).toEqual([
      "B1",
      "B7",
      "B8",
      "B9",
      "B10",
      "B12",
      "B18",
      "B24",
      "B25",
      "B27",
      "B30",
      "B32",
      "B32",
      "B38",
      "B39",
      "B39",
    ]);
    expect(byKey.adjusted_income.amount).toBe(15000);
    expect(byKey.capital_allowance_absorbed.amount).toBe(1000);
    expect(byKey.unabsorbed_ca_carried_forward.amount).toBe(0);
    expect(byKey.business_profit.code).toBe("B1");
    expect(byKey.business_profit.amount).toBe(14000);
    expect(byKey.employment_income.code).toBe("B7");
    expect(byKey.employment_income.amount).toBe(36000);
    expect(byKey.other_income.amount).toBe(2000);
    expect(byKey.aggregate_income.amount).toBe(52000);
    expect(byKey.relief_total.amount).toBe(9000);
    expect(byKey.chargeable_income.code).toBe("B25");
    expect(byKey.chargeable_income.amount).toBe(43000);
    expect(byKey.dividend_tax.code).toBe("B27");
    expect(byKey.tax_charged.code).toBe("B30");
  });

  it("shows capital allowance carried forward when adjusted income is too small", () => {
    const reliefs = computeReliefs(reliefInput);
    const computation = computeTax({
      sources: { has_employment: false, has_business: true, has_other_income: false },
      employment_income: 0,
      business_income: 10000,
      business_expenses: 8000,
      capital_allowance: 3000,
      unabsorbed_ca_brought_forward: 500,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: reliefInput,
    });
    const rows = buildFieldMap(
      { full_name: "Amina", tin: "IG1234567890" },
      { ya: 2026, ea_gross: null, other_income: 0 },
      computation,
      reliefs,
    );
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));
    expect(byKey.adjusted_income.amount).toBe(2000);
    expect(byKey.capital_allowance_absorbed.amount).toBe(2000);
    expect(byKey.unabsorbed_ca_carried_forward.amount).toBe(1500);
    expect(byKey.business_profit.amount).toBe(0);
  });

  it("maps Form BE resident-company dividends, exempt portion, excess, and 2 percent tax", () => {
    const reliefs = computeReliefs(reliefInput);
    const computation = computeTax({
      sources: { has_employment: true, has_business: false, has_other_income: true },
      employment_income: 60000,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 100001,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: reliefInput,
    });

    const rows = buildFieldMap(
      { full_name: "Amina", tin: "IG1234567890" },
      {
        ya: 2026,
        ea_gross: 60000,
        other_income: 0,
        dividend_from_resident_companies: 100001,
      },
      computation,
      reliefs,
    );
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));

    expect(byKey.dividend_income.amount).toBe(100001);
    expect(byKey.dividend_income.code).toBe("");
    expect(byKey.dividend_exempt.amount).toBe(100000);
    expect(byKey.dividend_excess.code).toBe("B2");
    expect(byKey.dividend_excess.amount).toBe(1);
    expect(byKey.dividend_tax.code).toBe("B16");
    expect(byKey.dividend_tax.amount).toBe(0.02);
  });

  it("maps Form B resident-company dividends to B8 and 2 percent tax to B27", () => {
    const reliefs = computeReliefs(reliefInput);
    const computation = computeTax({
      sources: { has_employment: false, has_business: true, has_other_income: true },
      employment_income: 0,
      business_income: 20000,
      business_expenses: 5000,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 100001,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: reliefInput,
    });

    const rows = buildFieldMap(
      { full_name: "Amina", tin: "IG1234567890" },
      {
        ya: 2026,
        ea_gross: null,
        other_income: 0,
        dividend_from_resident_companies: 100001,
      },
      computation,
      reliefs,
    );
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));

    expect(byKey.dividend_income.amount).toBe(100001);
    expect(byKey.dividend_income.code).toBe("");
    expect(byKey.dividend_exempt.amount).toBe(100000);
    expect(byKey.dividend_excess.code).toBe("B8");
    expect(byKey.dividend_excess.amount).toBe(1);
    expect(byKey.dividend_tax.code).toBe("B27");
    expect(byKey.dividend_tax.amount).toBe(0.02);
  });

  it("splits rental from other income on Form BE and Form B", () => {
    const reliefs = computeReliefs(reliefInput);
    const beComputation = computeTax({
      sources: { has_employment: true, has_business: false, has_other_income: true },
      employment_income: 60000,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 5000,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: reliefInput,
    });
    const beRows = buildFieldMap(
      { full_name: "Amina", tin: "IG1234567890" },
      { ya: 2026, ea_gross: 60000, other_income: 5000, rental_income: 3000 },
      beComputation,
      reliefs,
    );
    const beByKey = Object.fromEntries(beRows.map((row) => [row.key, row]));
    expect(beByKey.rental_income.code).toBe("B3");
    expect(beByKey.rental_income.amount).toBe(3000);
    expect(beByKey.other_income.code).toBe("B4");
    expect(beByKey.other_income.amount).toBe(2000);

    const bComputation = computeTax({
      sources: { has_employment: false, has_business: true, has_other_income: true },
      employment_income: 0,
      business_income: 20000,
      business_expenses: 5000,
      capital_allowance: 0,
      other_income: 5000,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: reliefInput,
    });
    const bRows = buildFieldMap(
      { full_name: "Amina", tin: "IG1234567890" },
      { ya: 2026, ea_gross: null, other_income: 5000, rental_income: 3000 },
      bComputation,
      reliefs,
    );
    const bByKey = Object.fromEntries(bRows.map((row) => [row.key, row]));
    expect(bByKey.rental_income.code).toBe("B9");
    expect(bByKey.rental_income.amount).toBe(3000);
    expect(bByKey.other_income.code).toBe("B10");
    expect(bByKey.other_income.amount).toBe(2000);
  });
});
