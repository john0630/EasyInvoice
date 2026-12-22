import { describe, expect, it } from "vitest";
import { packReadiness } from "./readiness";

const completeBe = {
  tin: "IG1234567890",
  full_name: "Amina",
  mykad_or_passport: "900101015555",
  resident: true,
  form: "BE" as const,
  has_employment: true,
  has_business: false,
  has_other_income: false,
  ea_gross: 60000,
  ea_pcb: 1000,
  business_income_lines: 0,
  zero_business_confirmed: false,
  unclassified_files: 0,
  missing_receipts: 0,
  balance_difference: 0,
  computation_completed: true,
  unused_relief_room: 0,
  donation_excess: 0,
  dependents_missing_dob: 0,
  breastfeeding_spend: 0,
  breastfeeding_eligible: false,
  childcare_spend: 0,
  childcare_eligible: false,
  housing_loan_spend: 0,
  housing_loan_eligible: false,
};

describe("packReadiness", () => {
  it("is not ready when TIN is missing", () => {
    const result = packReadiness({ ...completeBe, tin: "" });
    expect(result.ready).toBe(false);
    expect(result.missing).toContain("TIN");
  });

  it("is not ready when unclassified vault files remain", () => {
    const result = packReadiness({ ...completeBe, unclassified_files: 1 });
    expect(result.ready).toBe(false);
    expect(result.missing).toContain("Unclassified vault files");
  });

  it("treats a missing receipt as a warning only", () => {
    const result = packReadiness({ ...completeBe, missing_receipts: 1 });
    expect(result.ready).toBe(true);
    expect(result.missing).toEqual([]);
    expect(result.warnings).toContain("Ledger lines missing receipts");
  });

  it("is not ready when identity number is missing", () => {
    const result = packReadiness({ ...completeBe, mykad_or_passport: "" });
    expect(result.ready).toBe(false);
    expect(result.missing).toContain("Identity number");
  });

  it("warns about unused relief room and donation excess without blocking", () => {
    const result = packReadiness({
      ...completeBe,
      unused_relief_room: 1500,
      donation_excess: 200,
    });
    expect(result.ready).toBe(true);
    expect(result.warnings).toContain("Unused relief room");
    expect(result.warnings).toContain("Donation excess over the 10% limit");
  });

  it("warns when a Form B balance sheet does not balance", () => {
    const result = packReadiness({
      ...completeBe,
      form: "B",
      has_employment: false,
      has_business: true,
      ea_gross: null,
      ea_pcb: null,
      business_income_lines: 1,
      balance_difference: 500,
    });
    expect(result.ready).toBe(true);
    expect(result.warnings).toContain("Balance sheet does not balance");
  });

  it("is ready when pack-ready requirements are present", () => {
    const result = packReadiness(completeBe);
    expect(result).toEqual({ ready: true, missing: [], warnings: [] });
  });

  it("is not ready when the YA file has no income sources", () => {
    const result = packReadiness({
      ...completeBe,
      has_employment: false,
      ea_gross: null,
      ea_pcb: null,
    });
    expect(result.ready).toBe(false);
    expect(result.missing).toContain("Income sources");
  });

  it("is not ready when a dependent has no date of birth", () => {
    const result = packReadiness({ ...completeBe, dependents_missing_dob: 1 });
    expect(result.ready).toBe(false);
    expect(result.missing).toContain("Dependent date of birth");
  });

  it("is not ready when claimed relief eligibility is unconfirmed", () => {
    const result = packReadiness({
      ...completeBe,
      breastfeeding_spend: 500,
      childcare_spend: 1000,
      housing_loan_spend: 2000,
    });
    expect(result.ready).toBe(false);
    expect(result.missing).toContain("Breastfeeding relief eligibility");
    expect(result.missing).toContain("Childcare relief eligibility");
    expect(result.missing).toContain("Housing loan interest eligibility");
  });
});
