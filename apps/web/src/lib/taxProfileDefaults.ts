import type {
  ReliefProfile,
  TaxDependent,
} from "@yisuan/tax";
import type {
  TaxBooks,
  TaxDependentRecord,
  TaxLedgerLine,
  TaxProfile,
  TaxYearFile,
} from "./taxStorage";

export const DEFAULT_YA = 2026;

export const RELIEF_SPEND_FIELDS: { key: string; label: string }[] = [
  { key: "lifestyle", label: "Lifestyle" },
  { key: "lifestyle_sports", label: "Lifestyle sports" },
  { key: "lifestyle_ev_compost_cctv", label: "EV charging, compost, CCTV" },
  { key: "tourism_culture", label: "Tourism and culture" },
  { key: "medical_vaccination", label: "Medical vaccination" },
  { key: "medical_dental", label: "Medical dental" },
  { key: "medical_checkup", label: "Medical check-up" },
  { key: "medical_serious", label: "Serious medical" },
  { key: "medical_learning_disability", label: "Learning disability" },
  { key: "parents_medical", label: "Parents medical" },
  { key: "parents_checkup", label: "Parents check-up" },
  { key: "disabled_equipment", label: "Disabled equipment" },
  { key: "education_self", label: "Education (self)" },
  { key: "education_upskilling", label: "Education upskilling" },
  { key: "breastfeeding", label: "Breastfeeding equipment" },
  { key: "childcare", label: "Childcare" },
  { key: "sspn", label: "SSPN" },
  { key: "epf", label: "EPF" },
  { key: "life_insurance", label: "Life insurance" },
  { key: "prs_annuity", label: "PRS / annuity" },
  { key: "education_medical_insurance", label: "Education and medical insurance" },
  { key: "socso_eis", label: "SOCSO / EIS" },
  { key: "housing_loan_interest", label: "Housing loan interest" },
  { key: "housing_property_price", label: "Housing property price" },
];

export function emptyTaxProfile(): TaxProfile {
  return {
    full_name: "",
    mykad_or_passport: "",
    tin: "",
    resident: true,
    marital_status: "single",
    assessment_type: "separate",
    spouse_name: "",
    spouse_tin: "",
    spouse_has_income: false,
    spouse_disabled: false,
    alimony_paid: 0,
    disabled_self: false,
    dependents: [],
    bank_name: "",
    bank_account: "",
  };
}

export function emptyTaxYear(ya = DEFAULT_YA): TaxYearFile {
  return {
    ya,
    has_employment: false,
    has_business: false,
    has_other_income: false,
    form: "BE",
    ea_gross: null,
    ea_pcb: null,
    ea_epf_employee: null,
    ea_socso: null,
    other_income: 0,
    rental_income: 0,
    dividend_from_resident_companies: 0,
    zakat_fitrah: 0,
    approved_donations: 0,
    capital_allowance_manual_override: 0,
    unabsorbed_ca_brought_forward: 0,
    zero_business_confirmed: false,
    breastfeeding_eligible: false,
    childcare_eligible: false,
    housing_first_home: false,
    housing_spa_eligible: false,
    housing_first_three_yas: false,
    status: "draft",
  };
}

export function emptyTaxBooks(ya = DEFAULT_YA): TaxBooks {
  return {
    ya,
    opening_cash: 0,
    opening_receivables: 0,
    opening_payables: 0,
    opening_assets: 0,
    opening_capital: 0,
    closing_receivables: 0,
    closing_payables: 0,
    closing_bank_balance: null,
  };
}

export function emptyDependent(): TaxDependentRecord {
  return {
    name: "",
    relationship: "child",
    date_of_birth: "",
    unmarried: true,
    studying: false,
    study_level: "none",
    disabled: false,
  };
}

export function ageOnYaEnd(dateOfBirth: string, ya: number): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return null;
  const dob = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return null;
  const [year, month, day] = dateOfBirth.split("-").map(Number);
  if (
    dob.getFullYear() !== year ||
    dob.getMonth() + 1 !== month ||
    dob.getDate() !== day
  ) {
    return null;
  }
  const end = new Date(ya, 11, 31);
  let age = end.getFullYear() - dob.getFullYear();
  const monthDelta = end.getMonth() - dob.getMonth();
  if (monthDelta < 0 || (monthDelta === 0 && end.getDate() < dob.getDate())) {
    age -= 1;
  }
  return Math.max(age, 0);
}

export function toReliefDependent(
  dependent: TaxDependentRecord,
  ya: number,
): TaxDependent | null {
  const age = ageOnYaEnd(dependent.date_of_birth, ya);
  if (age == null) return null;
  return {
    relationship: dependent.relationship,
    age,
    unmarried: dependent.unmarried,
    studying: dependent.studying,
    study_level: dependent.study_level,
    disabled: dependent.disabled,
  };
}

export function toReliefProfile(profile: TaxProfile, ya: number): ReliefProfile {
  return {
    disabled_self: profile.disabled_self,
    marital_status: profile.marital_status,
    spouse_has_income: profile.spouse_has_income,
    spouse_disabled: profile.spouse_disabled,
    alimony_paid: profile.alimony_paid,
    dependents: profile.dependents.flatMap((dependent) => {
      const mapped = toReliefDependent(dependent, ya);
      return mapped ? [mapped] : [];
    }),
  };
}

export function dependentsMissingDateOfBirth(
  dependents: TaxDependentRecord[],
  ya: number,
): TaxDependentRecord[] {
  return dependents.filter(
    (dependent) => ageOnYaEnd(dependent.date_of_birth, ya) == null,
  );
}

export function yaHasIncomeSource(year: TaxYearFile): boolean {
  return year.has_employment || year.has_business || year.has_other_income;
}

export function yaReadyForComputation(
  year: TaxYearFile,
  businessIncomeLines: number,
): boolean {
  if (!yaHasIncomeSource(year)) return false;
  if (year.has_employment && (year.ea_gross == null || year.ea_pcb == null)) {
    return false;
  }
  if (
    year.has_business &&
    businessIncomeLines === 0 &&
    !year.zero_business_confirmed
  ) {
    return false;
  }
  return true;
}

export function housingLoanEligible(year: TaxYearFile): boolean {
  return Boolean(
    year.housing_first_home &&
      year.housing_spa_eligible &&
      year.housing_first_three_yas,
  );
}

export function reliefEligibilityFromYear(year: TaxYearFile): {
  breastfeeding: boolean;
  childcare: boolean;
  housing_loan_interest: boolean;
} {
  return {
    breastfeeding: Boolean(year.breastfeeding_eligible),
    childcare: Boolean(year.childcare_eligible),
    housing_loan_interest: housingLoanEligible(year),
  };
}

export function parseAmount(value: string): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return 0;
  return amount;
}

export function parseOptionalAmount(value: string): number | null {
  if (value.trim() === "") return null;
  return parseAmount(value);
}

export function wizardReliefLineId(ya: number, reliefType: string): string {
  return `wizard-${ya}-relief-${reliefType}`;
}

export function wizardReliefSpendFromLedger(
  ledger: TaxLedgerLine[],
  ya: number,
): Record<string, number> {
  const spend: Record<string, number> = {};
  for (const field of RELIEF_SPEND_FIELDS) {
    const line = ledger.find(
      (item) => item.id === wizardReliefLineId(ya, field.key),
    );
    if (line && line.amount > 0) spend[field.key] = line.amount;
  }
  return spend;
}

export function otherReliefSpendFromLedger(
  ledger: TaxLedgerLine[],
  ya: number,
): Record<string, number> {
  const spend: Record<string, number> = {};
  for (const line of ledger) {
    if (line.ya !== ya || line.kind !== "relief" || !line.relief_type) continue;
    if (line.id === wizardReliefLineId(ya, line.relief_type)) continue;
    if (line.relief_type === "housing_property_price") {
      spend[line.relief_type] = Math.max(
        spend[line.relief_type] ?? 0,
        line.amount,
      );
      continue;
    }
    spend[line.relief_type] = (spend[line.relief_type] ?? 0) + line.amount;
  }
  return spend;
}

export function combinedReliefSpend(
  wizardSpend: Record<string, number>,
  ledger: TaxLedgerLine[],
  ya: number,
): Record<string, number> {
  const other = otherReliefSpendFromLedger(ledger, ya);
  const combined: Record<string, number> = {};
  const keys = new Set([...Object.keys(other), ...Object.keys(wizardSpend)]);
  for (const key of keys) {
    const wizardAmount = wizardSpend[key];
    const otherAmount = other[key] ?? 0;
    if (key === "housing_property_price") {
      const price = Math.max(wizardAmount ?? 0, otherAmount);
      if (price > 0) combined[key] = price;
      continue;
    }
    if (wizardAmount != null && wizardAmount > 0) {
      combined[key] = wizardAmount;
      continue;
    }
    if (otherAmount > 0) combined[key] = otherAmount;
  }
  return combined;
}

export function buildWizardReliefLine(input: {
  ya: number;
  reliefType: string;
  label: string;
  amount: number;
  existing?: TaxLedgerLine | null;
}): TaxLedgerLine {
  return {
    id: wizardReliefLineId(input.ya, input.reliefType),
    ya: input.ya,
    date: input.existing?.date ?? `${input.ya}-12-31`,
    description: input.existing?.description || input.label,
    amount: input.amount,
    kind: "relief",
    tax_treatment: "relief",
    relief_type: input.reliefType,
    source: input.existing?.source ?? "manual",
    vault_file_id: input.existing?.vault_file_id ?? null,
    source_document_id: input.existing?.source_document_id ?? null,
  };
}
