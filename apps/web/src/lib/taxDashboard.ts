import {
  YA2026_DONATION_LIMIT_RATE,
  YA2026_RELIEF_CAPS,
  businessAdjustment,
  computeReliefs,
  computeTax,
  findMissedClaims,
  marginalTaxRate,
  packReadiness,
  resolveTaxForm,
  type MissedClaimsResult,
  type PackReadinessResult,
  type ReliefInput,
  type ReliefResult,
  type StatementResult,
  type TaxComputationResult,
  type TaxForm,
} from "@yisuan/tax";
import {
  DEFAULT_YA,
  combinedReliefSpend,
  dependentsMissingDateOfBirth,
  emptyTaxYear,
  reliefEligibilityFromYear,
  toReliefProfile,
  wizardReliefSpendFromLedger,
  yaReadyForComputation,
} from "./taxProfileDefaults";
import { buildBusinessYear, type BusinessYear } from "./taxBusinessYear";
import type {
  TaxState,
  TaxYearFile,
  TaxYearStatus,
} from "./taxStorage";
import { isUnclassified } from "./taxVaultClassify";

export type DashboardReliefRow = {
  key: string;
  label: string;
  claimed: number;
  cap: number;
  remaining: number;
  prompt: string | null;
};

export type DashboardModel = {
  hasProfile: boolean;
  ya: number;
  form: TaxForm;
  status: TaxYearStatus;
  showStatementsNav: boolean;
  employmentIncome: number;
  businessIncome: number;
  otherIncome: number;
  totalIncome: number;
  businessExpenses: number;
  taxableIncome: number;
  exemptIncome: number;
  personalSpending: number;
  reliefs: DashboardReliefRow[];
  reliefTotal: number;
  computation: TaxComputationResult | null;
  gaps: { missing: string[]; warnings: string[] };
  missedClaims: MissedClaimsResult;
};

const RELIEF_LABELS: Record<string, string> = {
  individual: "Individual",
  disabled_individual: "Disabled individual",
  spouse: "Spouse",
  disabled_spouse: "Disabled spouse",
  child_under_18: "Child under 18",
  child_18_pre_u: "Child 18+ pre-university",
  child_18_tertiary: "Child 18+ tertiary",
  disabled_child: "Disabled child",
  parents_medical: "Parents medical",
  disabled_equipment: "Disabled equipment",
  education_self: "Education (self)",
  medical_self: "Medical (self)",
  lifestyle: "Lifestyle",
  lifestyle_sports: "Lifestyle sports",
  lifestyle_ev_compost_cctv: "EV charging, compost, CCTV",
  tourism_culture: "Tourism and culture",
  breastfeeding: "Breastfeeding equipment",
  childcare: "Childcare",
  sspn: "SSPN",
  epf: "EPF",
  life_insurance: "Life insurance",
  prs_annuity: "PRS / annuity",
  education_medical_insurance: "Education and medical insurance",
  socso_eis: "SOCSO / EIS",
  housing_loan_interest: "Housing loan interest",
};

export function reliefLabel(key: string): string {
  return RELIEF_LABELS[key] ?? key.replaceAll("_", " ");
}

const PROFILE_RELIEFS = new Set([
  "individual",
  "disabled_individual",
  "spouse",
  "disabled_spouse",
  "child_under_18",
  "child_18_pre_u",
  "child_18_tertiary",
  "disabled_child",
]);

const RELIEF_PROMPTS: Record<string, string> = {
  lifestyle:
    "Keep receipts for books, devices, internet, or self-improvement courses.",
  lifestyle_sports:
    "Keep receipts for sports equipment, gym, or training.",
  lifestyle_ev_compost_cctv:
    "Keep receipts for EV charging, food-waste equipment, or home CCTV.",
  tourism_culture:
    "Keep receipts for tourist attraction or cultural programme entrance fees.",
  medical_self:
    "Keep receipts for vaccination, dental, check-up, or other eligible medical costs.",
  parents_medical: "Keep receipts for parents' medical treatment or check-up.",
  disabled_equipment: "Keep receipts for supporting equipment.",
  education_self: "Keep receipts for eligible self education or upskilling.",
  breastfeeding: "Keep receipts for breastfeeding equipment.",
  childcare: "Keep receipts for registered childcare or kindergarten.",
  sspn: "Keep SSPN deposit statements.",
  epf: "Keep EPF contribution statements.",
  life_insurance: "Keep life insurance or takaful premium receipts.",
  prs_annuity: "Keep PRS or deferred annuity statements.",
  education_medical_insurance:
    "Keep education or medical insurance premium receipts.",
  socso_eis: "Keep SOCSO and EIS contribution records.",
  housing_loan_interest: "Keep housing loan interest statements.",
};

export function formatRm(amount: number): string {
  const cents = Math.round(Math.abs(amount) * 100);
  const formatted = (cents / 100).toLocaleString("en-MY", {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-RM${formatted}` : `RM${formatted}`;
}

export function lifestyleReliefPrompt(remaining: number, cap: number): string {
  return `Lifestyle: ${formatRm(remaining)} remaining of ${formatRm(cap)}. Keep receipts for books, devices, internet, or self-improvement courses.`;
}

function reliefPrompt(
  key: string,
  label: string,
  remaining: number,
  cap: number,
): string | null {
  if (remaining <= 0 || PROFILE_RELIEFS.has(key)) return null;
  if (key === "lifestyle") return lifestyleReliefPrompt(remaining, cap);
  const hint = RELIEF_PROMPTS[key];
  if (!hint) return null;
  return `${label}: ${formatRm(remaining)} remaining of ${formatRm(cap)}. ${hint}`;
}

function capForRelief(
  key: string,
  claimed: number,
  spend: Record<string, number>,
): number {
  if (key === "spouse") return YA2026_RELIEF_CAPS.spouse;
  if (PROFILE_RELIEFS.has(key)) return claimed;
  if (key === "housing_loan_interest") {
    const price = spend.housing_property_price ?? 0;
    if (price > 0 && price <= 500000) return YA2026_RELIEF_CAPS.housing_loan_low;
    if (price > 500000 && price <= 750000) {
      return YA2026_RELIEF_CAPS.housing_loan_mid;
    }
    return claimed;
  }
  if (key in YA2026_RELIEF_CAPS) {
    return YA2026_RELIEF_CAPS[key as keyof typeof YA2026_RELIEF_CAPS];
  }
  return claimed;
}

function yearForDashboard(state: TaxState): TaxYearFile {
  const stored = state.years.find((item) => item.ya === DEFAULT_YA);
  const year = stored ? { ...emptyTaxYear(), ...stored } : emptyTaxYear();
  year.form = resolveTaxForm({
    has_employment: year.has_employment,
    has_business: year.has_business,
    has_other_income: year.has_other_income,
  });
  return year;
}

function sumLedger(
  state: TaxState,
  predicate: (line: TaxState["ledger"][number]) => boolean,
): number {
  return state.ledger
    .filter((line) => line.ya === DEFAULT_YA && predicate(line))
    .reduce((sum, line) => sum + line.amount, 0);
}

export function currentYaForm(state: TaxState): TaxForm {
  if (!state.profile) return "BE";
  return yearForDashboard(state).form;
}

export type YaTaxContext = {
  year: TaxYearFile;
  form: TaxForm;
  employmentIncome: number;
  businessIncome: number;
  otherIncome: number;
  businessExpenses: number;
  personalSpending: number;
  exemptLedger: number;
  spend: Record<string, number>;
  reliefInput: ReliefInput | null;
  reliefs: ReliefResult | null;
  computation: TaxComputationResult | null;
  /** Same as `computation`, but runs before the YA file is complete. */
  estimate: TaxComputationResult | null;
  statements: StatementResult | null;
  businessYear: BusinessYear;
  unusedReliefRoom: number;
  donationExcess: number;
  missedClaims: MissedClaimsResult;
  readiness: PackReadinessResult;
};

function priorYearUnabsorbedCa(state: TaxState): number | null {
  const ya = DEFAULT_YA - 1;
  const year = state.years.find((item) => item.ya === ya);
  if (!year?.has_business) return null;
  const prior = buildBusinessYear({
    ledger: state.ledger,
    assets: state.assets,
    usageProfiles: state.usageProfiles,
    books: state.books.find((item) => item.ya === ya),
    year,
    ya,
  });
  return businessAdjustment(prior.computation).unabsorbed_ca_carried_forward;
}

export function buildYaTaxContext(state: TaxState): YaTaxContext {
  const year = yearForDashboard(state);
  const form = year.form;
  const employmentIncome = year.ea_gross ?? 0;
  const otherIncome = year.other_income;
  const books = state.books.find((item) => item.ya === DEFAULT_YA);
  const businessYear = buildBusinessYear({
    ledger: state.ledger,
    assets: state.assets,
    usageProfiles: state.usageProfiles,
    books,
    year,
    ya: DEFAULT_YA,
  });
  const businessIncome = form === "B" ? businessYear.totals.business_income : 0;
  const businessExpenses = form === "B" ? businessYear.computation.business_expenses : 0;
  const personalSpending = sumLedger(
    state,
    (line) =>
      line.kind === "personal" || line.tax_treatment === "non_claimable",
  );
  const exemptLedger = sumLedger(
    state,
    (line) => line.tax_treatment === "exempt",
  );

  const wizardSpend = wizardReliefSpendFromLedger(state.ledger, DEFAULT_YA);
  const spend = combinedReliefSpend(wizardSpend, state.ledger, DEFAULT_YA);
  if (year.ea_epf_employee != null) {
    spend.epf = Math.max(spend.epf ?? 0, year.ea_epf_employee);
  }
  if (year.ea_socso != null) {
    spend.socso_eis = Math.max(spend.socso_eis ?? 0, year.ea_socso);
  }

  const eligibility = reliefEligibilityFromYear(year);
  const reliefInput = state.profile
    ? {
        profile: toReliefProfile(state.profile, DEFAULT_YA),
        spend,
        eligibility,
      }
    : null;
  const reliefs = reliefInput ? computeReliefs(reliefInput) : null;

  const businessIncomeLines = state.ledger.filter(
    (line) => line.ya === DEFAULT_YA && line.kind === "business_income",
  ).length;
  const computationReady =
    state.profile != null &&
    yaReadyForComputation(year, businessIncomeLines);

  const estimate = reliefInput
    ? computeTax({
        sources: {
          has_employment: year.has_employment,
          has_business: year.has_business,
          has_other_income: year.has_other_income,
        },
        employment_income: year.ea_gross ?? 0,
        ...businessYear.computation,
        other_income: year.other_income,
        dividend_from_resident_companies:
          year.dividend_from_resident_companies,
        donations: year.approved_donations,
        zakat_fitrah: year.zakat_fitrah,
        pcb: year.ea_pcb ?? 0,
        relief: reliefInput,
      })
    : null;
  const computation = computationReady ? estimate : null;

  const statements = form === "B" ? businessYear.statements : null;

  const unusedReliefRoom = reliefs
    ? Object.entries(reliefs.claimed).reduce((sum, [key, claimed]) => {
        const cap = capForRelief(key, claimed, spend);
        if (PROFILE_RELIEFS.has(key)) return sum;
        return sum + Math.max(cap - claimed, 0);
      }, 0)
    : 0;
  const donationExcess = computation
    ? Math.max(year.approved_donations - computation.donations_allowed, 0)
    : Math.max(
        year.approved_donations -
          (year.ea_gross ?? 0) * YA2026_DONATION_LIMIT_RATE,
        0,
      );

  const estimatedChargeable =
    computation?.chargeable_income ??
    employmentIncome +
      otherIncome +
      (form === "B"
        ? businessYear.computation.business_income -
          businessYear.computation.business_expenses -
          businessYear.capitalAllowance
        : 0) -
      (reliefs?.total ?? 0);
  const missedClaims = findMissedClaims({
    ya: DEFAULT_YA,
    form,
    assets: state.assets,
    profiles: state.usageProfiles,
    ledger: state.ledger.map((line) => ({
      ...line,
      description: line.statement_description?.trim() || line.description,
    })),
    marginal_rate: marginalTaxRate(estimatedChargeable),
    capital_allowance_manual_override: year.capital_allowance_manual_override ?? 0,
    unabsorbed_ca_brought_forward: year.unabsorbed_ca_brought_forward ?? 0,
    prior_year_unabsorbed_ca: priorYearUnabsorbedCa(state),
    lifestyle_relief_room: reliefs?.remaining.lifestyle ?? YA2026_RELIEF_CAPS.lifestyle,
    has_employment: year.has_employment,
    summary: businessYear.assets,
  });

  const baseReadiness = packReadiness({
    tin: state.profile?.tin ?? "",
    full_name: state.profile?.full_name ?? "",
    mykad_or_passport: state.profile?.mykad_or_passport ?? "",
    resident: state.profile?.resident ?? false,
    form,
    has_employment: year.has_employment,
    has_business: year.has_business,
    has_other_income: year.has_other_income,
    ea_gross: year.ea_gross,
    ea_pcb: year.ea_pcb,
    business_income_lines: businessIncomeLines,
    zero_business_confirmed: year.zero_business_confirmed,
    unclassified_files: state.vault.filter(
      (file) => file.ya === DEFAULT_YA && isUnclassified(file),
    ).length,
    missing_receipts: state.ledger.filter(
      (line) =>
        line.ya === DEFAULT_YA &&
        (line.kind === "relief" ||
          line.kind === "business_income" ||
          line.kind === "business_expense") &&
        !line.vault_file_id,
    ).length,
    balance_difference: statements?.balance_sheet.difference ?? 0,
    computation_completed: computation != null,
    unused_relief_room: unusedReliefRoom,
    donation_excess: donationExcess,
    dependents_missing_dob: state.profile
      ? dependentsMissingDateOfBirth(state.profile.dependents, DEFAULT_YA).length
      : 0,
    breastfeeding_spend: spend.breastfeeding ?? 0,
    breastfeeding_eligible: eligibility.breastfeeding,
    childcare_spend: spend.childcare ?? 0,
    childcare_eligible: eligibility.childcare,
    housing_loan_spend: spend.housing_loan_interest ?? 0,
    housing_loan_eligible: eligibility.housing_loan_interest,
  });
  const blocking = missedClaims.findings.filter((finding) => finding.severity === "blocking");
  const readiness: PackReadinessResult = {
    ready: baseReadiness.ready && blocking.length === 0,
    missing: [...baseReadiness.missing, ...blocking.map((finding) => finding.message)],
    warnings: [
      ...baseReadiness.warnings,
      ...missedClaims.findings
        .filter((finding) => finding.severity === "warning")
        .map((finding) => finding.message),
    ],
  };

  return {
    year,
    form,
    employmentIncome,
    businessIncome,
    otherIncome,
    businessExpenses,
    personalSpending,
    exemptLedger,
    spend,
    reliefInput,
    reliefs,
    computation,
    estimate,
    statements,
    businessYear,
    unusedReliefRoom,
    donationExcess,
    missedClaims,
    readiness,
  };
}

export function buildDashboard(state: TaxState): DashboardModel {
  const context = buildYaTaxContext(state);
  const {
    year,
    form,
    employmentIncome,
    businessIncome,
    otherIncome,
    businessExpenses,
    personalSpending,
    exemptLedger,
    spend,
    reliefs,
    computation,
    readiness,
  } = context;

  const reliefRows: DashboardReliefRow[] = [];
  if (reliefs) {
    const keys = new Set([
      ...Object.keys(reliefs.claimed),
      "lifestyle",
      "medical_self",
    ]);
    for (const key of keys) {
      const claimed = reliefs.claimed[key] ?? 0;
      const cap = capForRelief(key, claimed, spend);
      const remaining = Math.max(cap - claimed, 0);
      if (claimed <= 0 && remaining <= 0) continue;
      if (
        claimed <= 0 &&
        remaining > 0 &&
        key !== "lifestyle" &&
        key !== "medical_self" &&
        !(key in RELIEF_PROMPTS)
      ) {
        continue;
      }
      const label = RELIEF_LABELS[key] ?? key;
      reliefRows.push({
        key,
        label,
        claimed,
        cap,
        remaining,
        prompt: reliefPrompt(key, label, remaining, cap),
      });
    }
    reliefRows.sort((a, b) => {
      if (a.key === "individual") return -1;
      if (b.key === "individual") return 1;
      return a.label.localeCompare(b.label);
    });
  }

  const missedMessages = new Set(context.missedClaims.findings.map((finding) => finding.message));
  const taxableIncome =
    computation?.aggregate_income ??
    employmentIncome +
      (form === "B"
        ? businessIncome - businessExpenses - context.businessYear.capitalAllowance
        : 0) +
      otherIncome;

  return {
    hasProfile: state.profile != null,
    ya: DEFAULT_YA,
    form,
    status: year.status,
    showStatementsNav: form === "B",
    employmentIncome,
    businessIncome,
    otherIncome,
    totalIncome: employmentIncome + businessIncome + otherIncome,
    businessExpenses,
    taxableIncome,
    exemptIncome: (computation?.exempt_income ?? 0) + exemptLedger,
    personalSpending,
    reliefs: reliefRows,
    reliefTotal: reliefs?.total ?? 0,
    computation,
    gaps: {
      missing: readiness.missing.filter((item) => !missedMessages.has(item)),
      warnings: readiness.warnings.filter((item) => !missedMessages.has(item)),
    },
    missedClaims: context.missedClaims,
  };
}
