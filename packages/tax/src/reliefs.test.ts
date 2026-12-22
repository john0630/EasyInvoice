import { describe, expect, it } from "vitest";
import { computeReliefs } from "./reliefs";
import { YA2026_RELIEF_CAPS } from "./ya2026";

const baseProfile = {
  disabled_self: false,
  marital_status: "single" as const,
  spouse_has_income: true,
  spouse_disabled: false,
  alimony_paid: 0,
  dependents: [] as {
    relationship: "child" | "parent" | "grandparent";
    age: number;
    unmarried: boolean;
    studying: boolean;
    study_level: "none" | "pre_u" | "tertiary";
    disabled: boolean;
  }[],
};

describe("computeReliefs", () => {
  it("applies automatic individual relief of 9000", () => {
    const result = computeReliefs({
      profile: baseProfile,
      spend: {},
    });
    expect(result.claimed.individual).toBe(9000);
    expect(result.total).toBe(9000);
  });

  it("caps lifestyle at 2500 and keeps overspend visible", () => {
    const result = computeReliefs({
      profile: baseProfile,
      spend: { lifestyle: 3000 },
    });
    expect(result.claimed.lifestyle).toBe(2500);
    expect(result.remaining.lifestyle).toBe(0);
    expect(result.spent.lifestyle).toBe(3000);
  });

  it("applies medical sub-caps inside the 10000 total", () => {
    const result = computeReliefs({
      profile: baseProfile,
      spend: {
        medical_vaccination: 1500,
        medical_dental: 1500,
        medical_checkup: 1500,
        medical_serious: 9000,
      },
    });
    expect(result.claimed.medical_self).toBe(10000);
  });

  it("caps EPF at 4000, life at 3000, combined at 7000", () => {
    const result = computeReliefs({
      profile: baseProfile,
      spend: { epf: 5000, life_insurance: 4000 },
    });
    expect(result.claimed.epf).toBe(4000);
    expect(result.claimed.life_insurance).toBe(3000);
    expect(result.claimed.epf + result.claimed.life_insurance).toBe(7000);
    expect(result.claimed.epf + result.claimed.life_insurance).toBeLessThanOrEqual(
      YA2026_RELIEF_CAPS.epf_life_combined,
    );
  });

  it("caps vaccination at 1000 when it is the only medical spend", () => {
    const result = computeReliefs({
      profile: baseProfile,
      spend: { medical_vaccination: 2000 },
    });
    expect(result.claimed.medical_self).toBe(1000);
  });

  it("caps dental at 1000 when it is the only medical spend", () => {
    const result = computeReliefs({
      profile: baseProfile,
      spend: { medical_dental: 2000 },
    });
    expect(result.claimed.medical_self).toBe(1000);
  });

  it("caps checkup at 1000 when it is the only medical spend", () => {
    const result = computeReliefs({
      profile: baseProfile,
      spend: { medical_checkup: 2000 },
    });
    expect(result.claimed.medical_self).toBe(1000);
  });

  it("claims alimony of 1 as spouse relief of 1", () => {
    const result = computeReliefs({
      profile: {
        ...baseProfile,
        marital_status: "divorced",
        alimony_paid: 1,
      },
      spend: {},
    });
    expect(result.claimed.spouse).toBe(1);
  });

  it("caps alimony spouse relief at 4000", () => {
    const result = computeReliefs({
      profile: {
        ...baseProfile,
        marital_status: "divorced",
        alimony_paid: 5000,
      },
      spend: {},
    });
    expect(result.claimed.spouse).toBe(4000);
  });

  it("claims spouse relief once when married no-income spouse and alimony both apply", () => {
    const result = computeReliefs({
      profile: {
        ...baseProfile,
        marital_status: "married",
        spouse_has_income: false,
        alimony_paid: 5000,
      },
      spend: {},
    });
    expect(result.claimed.spouse).toBe(4000);
  });

  it("claims 4000 for a married spouse with no income", () => {
    const result = computeReliefs({
      profile: {
        ...baseProfile,
        marital_status: "married",
        spouse_has_income: false,
      },
      spend: {},
    });
    expect(result.claimed.spouse).toBe(4000);
  });

  it("does not grant alimony relief when married and the spouse has income", () => {
    const result = computeReliefs({
      profile: {
        ...baseProfile,
        marital_status: "married",
        spouse_has_income: true,
        alimony_paid: 5000,
      },
      spend: {},
    });
    expect(result.claimed.spouse ?? 0).toBe(0);
  });

  it("adds child relief from dependents", () => {
    const result = computeReliefs({
      profile: {
        ...baseProfile,
        dependents: [
          {
            relationship: "child",
            age: 10,
            unmarried: true,
            studying: false,
            study_level: "none",
            disabled: false,
          },
        ],
      },
      spend: {},
    });
    expect(result.claimed.child_under_18).toBe(2000);
  });

  it("zeros breastfeeding, childcare, and housing claims when eligibility fails", () => {
    const result = computeReliefs({
      profile: {
        ...baseProfile,
        dependents: [
          {
            relationship: "child",
            age: 1,
            unmarried: true,
            studying: false,
            study_level: "none",
            disabled: false,
          },
        ],
      },
      spend: {
        breastfeeding: 800,
        childcare: 2000,
        housing_loan_interest: 6000,
        housing_property_price: 400000,
      },
    });
    expect(result.claimed.breastfeeding).toBe(0);
    expect(result.claimed.childcare).toBe(0);
    expect(result.claimed.housing_loan_interest).toBe(0);
  });

  it("claims breastfeeding, childcare, and housing when eligibility is confirmed", () => {
    const result = computeReliefs({
      profile: {
        ...baseProfile,
        dependents: [
          {
            relationship: "child",
            age: 1,
            unmarried: true,
            studying: false,
            study_level: "none",
            disabled: false,
          },
        ],
      },
      spend: {
        breastfeeding: 800,
        childcare: 2000,
        housing_loan_interest: 6000,
        housing_property_price: 400000,
      },
      eligibility: {
        breastfeeding: true,
        childcare: true,
        housing_loan_interest: true,
      },
    });
    expect(result.claimed.breastfeeding).toBe(800);
    expect(result.claimed.childcare).toBe(2000);
    expect(result.claimed.housing_loan_interest).toBe(6000);
  });

  it("zeros breastfeeding when no child is aged 2 or below", () => {
    const result = computeReliefs({
      profile: {
        ...baseProfile,
        dependents: [
          {
            relationship: "child",
            age: 5,
            unmarried: true,
            studying: false,
            study_level: "none",
            disabled: false,
          },
        ],
      },
      spend: { breastfeeding: 800 },
      eligibility: {
        breastfeeding: true,
        childcare: false,
        housing_loan_interest: false,
      },
    });
    expect(result.claimed.breastfeeding).toBe(0);
  });
});
