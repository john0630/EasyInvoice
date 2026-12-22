import type { ReliefInput, ReliefResult } from "./types";
import { YA2026_RELIEF_CAPS as C } from "./ya2026";

function cap(spend: number, limit: number): number {
  return Math.min(Math.max(spend, 0), limit);
}

export function computeReliefs(input: ReliefInput): ReliefResult {
  const spent = { ...input.spend };
  const claimed: Record<string, number> = { individual: C.individual };

  if (input.profile.disabled_self) claimed.disabled_individual = C.disabled_individual;

  const marriedNoIncomeSpouse =
    input.profile.marital_status === "married" && !input.profile.spouse_has_income;
  if (marriedNoIncomeSpouse) {
    claimed.spouse = C.spouse;
  } else if (input.profile.marital_status !== "married" && input.profile.alimony_paid > 0) {
    claimed.spouse = cap(input.profile.alimony_paid, C.spouse);
  }
  if (input.profile.marital_status === "married" && input.profile.spouse_disabled) {
    claimed.disabled_spouse = C.disabled_spouse;
  }

  let childUnder18 = 0;
  let childPreU = 0;
  let childTertiary = 0;
  let disabledChild = 0;
  for (const dep of input.profile.dependents) {
    if (dep.relationship !== "child" || !dep.unmarried) continue;
    if (dep.disabled) {
      disabledChild += C.disabled_child;
      if (dep.age >= 18 && dep.study_level === "tertiary") {
        disabledChild += C.disabled_child_tertiary_extra;
      }
    } else if (dep.age < 18) childUnder18 += C.child_under_18;
    else if (dep.study_level === "pre_u") childPreU += C.child_18_pre_u;
    else if (dep.study_level === "tertiary") childTertiary += C.child_18_tertiary;
  }
  claimed.child_under_18 = childUnder18;
  claimed.child_18_pre_u = childPreU;
  claimed.child_18_tertiary = childTertiary;
  claimed.disabled_child = disabledChild;

  const vaccination = cap(spent.medical_vaccination ?? 0, C.medical_vaccination);
  const dental = cap(spent.medical_dental ?? 0, C.medical_dental);
  const checkup = cap(spent.medical_checkup ?? 0, C.medical_checkup);
  const serious = Math.max(spent.medical_serious ?? 0, 0);
  const learning = Math.max(spent.medical_learning_disability ?? 0, 0);
  claimed.medical_self = cap(vaccination + dental + checkup + serious + learning, C.medical_self);

  claimed.parents_medical = cap(
    (spent.parents_medical ?? 0) + cap(spent.parents_checkup ?? 0, C.parents_checkup),
    C.parents_medical,
  );
  claimed.lifestyle = cap(spent.lifestyle ?? 0, C.lifestyle);
  claimed.lifestyle_sports = cap(spent.lifestyle_sports ?? 0, C.lifestyle_sports);
  claimed.lifestyle_ev_compost_cctv = cap(spent.lifestyle_ev_compost_cctv ?? 0, C.lifestyle_ev_compost_cctv);
  claimed.tourism_culture = cap(spent.tourism_culture ?? 0, C.tourism_culture);
  claimed.disabled_equipment = cap(spent.disabled_equipment ?? 0, C.disabled_equipment);
  claimed.education_self = cap(
    (spent.education_self ?? 0) + cap(spent.education_upskilling ?? 0, C.education_upskilling),
    C.education_self,
  );
  const eligibility = input.eligibility ?? {
    breastfeeding: false,
    childcare: false,
    housing_loan_interest: false,
  };
  const hasBreastfeedingChild = input.profile.dependents.some(
    (dep) => dep.relationship === "child" && dep.age <= 2,
  );
  claimed.breastfeeding =
    eligibility.breastfeeding && hasBreastfeedingChild
      ? cap(spent.breastfeeding ?? 0, C.breastfeeding)
      : 0;
  claimed.childcare = eligibility.childcare
    ? cap(spent.childcare ?? 0, C.childcare)
    : 0;
  claimed.sspn = cap(spent.sspn ?? 0, C.sspn);
  claimed.epf = cap(spent.epf ?? 0, C.epf);
  claimed.life_insurance = cap(spent.life_insurance ?? 0, C.life_insurance);
  const epfLifeCombined = claimed.epf + claimed.life_insurance;
  if (epfLifeCombined > C.epf_life_combined) {
    const overflow = epfLifeCombined - C.epf_life_combined;
    claimed.life_insurance = Math.max(claimed.life_insurance - overflow, 0);
    if (claimed.epf + claimed.life_insurance > C.epf_life_combined) {
      claimed.epf = Math.max(C.epf_life_combined - claimed.life_insurance, 0);
    }
  }
  claimed.prs_annuity = cap(spent.prs_annuity ?? 0, C.prs_annuity);
  claimed.education_medical_insurance = cap(
    spent.education_medical_insurance ?? 0,
    C.education_medical_insurance,
  );
  claimed.socso_eis = cap(spent.socso_eis ?? 0, C.socso_eis);

  const price = spent.housing_property_price ?? 0;
  const housingCap = price > 0 && price <= 500000 ? C.housing_loan_low : price <= 750000 && price > 500000 ? C.housing_loan_mid : 0;
  claimed.housing_loan_interest = eligibility.housing_loan_interest
    ? cap(spent.housing_loan_interest ?? 0, housingCap)
    : 0;

  const remaining: Record<string, number> = {
    lifestyle: C.lifestyle - claimed.lifestyle,
    medical_self: C.medical_self - claimed.medical_self,
  };
  const total = Object.values(claimed).reduce((sum, n) => sum + n, 0);
  return { claimed, spent, remaining, total };
}
