import { describe, expect, it } from "vitest";
import { computeTax, taxOnChargeableIncome } from "./computation";

describe("taxOnChargeableIncome", () => {
  it("is 0 at 5000", () => {
    expect(taxOnChargeableIncome(5000)).toBe(0);
  });
  it("is 600 at 35000", () => {
    expect(taxOnChargeableIncome(35000)).toBe(600);
  });
  it("is 9400 at 100000", () => {
    expect(taxOnChargeableIncome(100000)).toBe(9400);
  });
  it("is 528400 at 2000000", () => {
    expect(taxOnChargeableIncome(2000000)).toBe(528400);
  });
});

describe("computeTax", () => {
  it("computes Form BE with PCB credit", () => {
    const result = computeTax({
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
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.form).toBe("BE");
    expect(result.relief_total).toBe(9000);
    expect(result.chargeable_income).toBe(51000);
    expect(result.tax_charged).toBe(1610);
    expect(result.tax_payable).toBe(610);
  });

  it("applies RM400 rebate when chargeable income is 35000 or less", () => {
    const result = computeTax({
      sources: { has_employment: true, has_business: false, has_other_income: false },
      employment_income: 44000,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.chargeable_income).toBe(35000);
    expect(result.rebate).toBe(400);
    expect(result.tax_payable).toBe(200);
  });

  it("computes Form B business profit", () => {
    const result = computeTax({
      sources: { has_employment: true, has_business: true, has_other_income: false },
      employment_income: 36000,
      business_income: 20000,
      business_expenses: 5000,
      capital_allowance: 1000,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.form).toBe("B");
    expect(result.business_profit).toBe(14000);
    expect(result.aggregate_income).toBe(50000);
    expect(result.chargeable_income).toBe(41000);
  });

  it("exempts first 100000 of resident dividends and taxes excess at 2 percent", () => {
    const result = computeTax({
      sources: { has_employment: false, has_business: false, has_other_income: true },
      employment_income: 0,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 100001,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.exempt_income).toBe(100000);
    expect(result.dividend_tax).toBe(0.02);
    expect(result.aggregate_income).toBe(0);
  });

  it("limits donations to 10 percent of aggregate income", () => {
    const result = computeTax({
      sources: { has_employment: true, has_business: false, has_other_income: false },
      employment_income: 100000,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 20000,
      zakat_fitrah: 0,
      pcb: 0,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.donations_allowed).toBe(10000);
  });

  it("limits zakat to tax remaining after the rebate", () => {
    const result = computeTax({
      sources: { has_employment: true, has_business: false, has_other_income: false },
      employment_income: 44000,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 500,
      pcb: 0,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.chargeable_income).toBe(35000);
    expect(result.tax_charged).toBe(600);
    expect(result.rebate).toBe(400);
    expect(result.zakat).toBe(200);
    expect(result.tax_payable).toBe(0);
  });

  it("refunds PCB that exceeds tax after rebate and zakat", () => {
    const result = computeTax({
      sources: { has_employment: true, has_business: false, has_other_income: false },
      employment_income: 60000,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 100,
      pcb: 2000,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.chargeable_income).toBe(51000);
    expect(result.tax_charged).toBe(1610);
    expect(result.zakat).toBe(100);
    expect(result.tax_payable).toBe(0);
    expect(result.tax_refund).toBe(490);
  });

  it("adds 2 percent dividend excess on top of progressive tax from other income", () => {
    const result = computeTax({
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
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.chargeable_income).toBe(51000);
    expect(result.dividend_tax).toBe(0.02);
    expect(result.tax_charged).toBe(taxOnChargeableIncome(result.chargeable_income) + 0.02);
  });

  it("ignores business income, expenses, and capital allowance on Form BE", () => {
    const result = computeTax({
      sources: { has_employment: true, has_business: false, has_other_income: false },
      employment_income: 60000,
      business_income: 3556,
      business_expenses: 45.5,
      capital_allowance: 1000,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 1000,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.form).toBe("BE");
    expect(result.business_profit).toBe(0);
    expect(result.business_loss).toBe(0);
    expect(result.aggregate_income).toBe(60000);
    expect(result.chargeable_income).toBe(51000);
  });

  it("lets a Form B business loss reduce aggregate income", () => {
    const result = computeTax({
      sources: { has_employment: true, has_business: true, has_other_income: false },
      employment_income: 36000,
      business_income: 2000,
      business_expenses: 8000,
      capital_allowance: 1000,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.form).toBe("B");
    expect(result.adjusted_income).toBe(-6000);
    expect(result.ca_used).toBe(0);
    expect(result.unabsorbed_ca_carried_forward).toBe(1000);
    expect(result.business_profit).toBe(-6000);
    expect(result.business_loss).toBe(6000);
    expect(result.aggregate_income).toBe(30000);
    expect(result.chargeable_income).toBe(21000);
  });

  const formB = {
    sources: { has_employment: true, has_business: true, has_other_income: false },
    employment_income: 36000,
    other_income: 0,
    dividend_from_resident_companies: 0,
    donations: 0,
    zakat_fitrah: 0,
    pcb: 0,
    relief: {
      profile: {
        disabled_self: false,
        marital_status: "single" as const,
        spouse_has_income: true,
        spouse_disabled: false,
        alimony_paid: 0,
        dependents: [],
      },
      spend: {},
    },
  };

  it("limits capital allowance to adjusted income and carries the rest forward", () => {
    const result = computeTax({
      ...formB,
      business_income: 10000,
      business_expenses: 7000,
      capital_allowance: 5000,
      unabsorbed_ca_brought_forward: 1000,
    });
    expect(result.adjusted_income).toBe(3000);
    expect(result.ca_available).toBe(6000);
    expect(result.ca_used).toBe(3000);
    expect(result.unabsorbed_ca_carried_forward).toBe(3000);
    expect(result.business_profit).toBe(0);
    expect(result.aggregate_income).toBe(36000);
  });

  it("adds back non-deductible items and balancing adjustments", () => {
    const result = computeTax({
      ...formB,
      business_income: 20000,
      business_expenses: 6000,
      capital_allowance: 2000,
      non_deductible: 300,
      balancing_charge: 1000,
      balancing_allowance: 400,
    });
    expect(result.adjusted_income).toBe(14900);
    expect(result.business_profit).toBe(12900);
  });
});
