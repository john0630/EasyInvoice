export type PackReadinessInput = {
  tin: string;
  full_name: string;
  mykad_or_passport: string;
  resident: boolean;
  form: "BE" | "B";
  has_employment: boolean;
  has_business: boolean;
  has_other_income: boolean;
  ea_gross: number | null;
  ea_pcb: number | null;
  business_income_lines: number;
  zero_business_confirmed: boolean;
  unclassified_files: number;
  missing_receipts: number;
  balance_difference: number;
  computation_completed: boolean;
  unused_relief_room: number;
  donation_excess: number;
  dependents_missing_dob: number;
  breastfeeding_spend: number;
  breastfeeding_eligible: boolean;
  childcare_spend: number;
  childcare_eligible: boolean;
  housing_loan_spend: number;
  housing_loan_eligible: boolean;
};

export type PackReadinessResult = {
  ready: boolean;
  missing: string[];
  warnings: string[];
};

export function packReadiness(input: PackReadinessInput): PackReadinessResult {
  const missing: string[] = [];
  const warnings: string[] = [];
  if (!input.full_name) missing.push("Full name");
  if (!input.mykad_or_passport) missing.push("Identity number");
  if (!input.tin) missing.push("TIN");
  if (!input.resident) missing.push("Resident status");
  if (
    !input.has_employment &&
    !input.has_business &&
    !input.has_other_income
  ) {
    missing.push("Income sources");
  }
  if (input.dependents_missing_dob > 0) {
    missing.push("Dependent date of birth");
  }
  if (input.breastfeeding_spend > 0 && !input.breastfeeding_eligible) {
    missing.push("Breastfeeding relief eligibility");
  }
  if (input.childcare_spend > 0 && !input.childcare_eligible) {
    missing.push("Childcare relief eligibility");
  }
  if (input.housing_loan_spend > 0 && !input.housing_loan_eligible) {
    missing.push("Housing loan interest eligibility");
  }
  if (input.has_employment && (input.ea_gross == null || input.ea_pcb == null)) {
    missing.push("EA gross and PCB");
  }
  if (
    input.form === "B" &&
    input.business_income_lines === 0 &&
    !input.zero_business_confirmed
  ) {
    missing.push("Business income or zero-business confirmation");
  }
  if (input.unclassified_files > 0) missing.push("Unclassified vault files");
  if (!input.computation_completed) missing.push("Computation");
  if (input.missing_receipts > 0) warnings.push("Ledger lines missing receipts");
  if (input.form === "B" && input.balance_difference !== 0) {
    warnings.push("Balance sheet does not balance");
  }
  if (input.unused_relief_room > 0) warnings.push("Unused relief room");
  if (input.donation_excess > 0) {
    warnings.push("Donation excess over the 10% limit");
  }
  return { ready: missing.length === 0, missing, warnings };
}
