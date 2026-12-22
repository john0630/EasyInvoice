export type TaxForm = "BE" | "B";

export type IncomeSources = {
  has_employment: boolean;
  has_business: boolean;
  has_other_income: boolean;
};

export type MaritalStatus = "single" | "married" | "divorced" | "widowed";

export type DependentRelationship = "child" | "parent" | "grandparent";

export type StudyLevel = "none" | "pre_u" | "tertiary";

export type TaxDependent = {
  relationship: DependentRelationship;
  age: number;
  unmarried: boolean;
  studying: boolean;
  study_level: StudyLevel;
  disabled: boolean;
};

export type ReliefProfile = {
  disabled_self: boolean;
  marital_status: MaritalStatus;
  spouse_has_income: boolean;
  spouse_disabled: boolean;
  alimony_paid: number;
  dependents: TaxDependent[];
};

export type ReliefType =
  | "individual"
  | "disabled_individual"
  | "spouse"
  | "disabled_spouse"
  | "child_under_18"
  | "child_18_pre_u"
  | "child_18_tertiary"
  | "disabled_child"
  | "parents_medical"
  | "parents_checkup"
  | "disabled_equipment"
  | "education_self"
  | "education_upskilling"
  | "medical_self"
  | "medical_vaccination"
  | "medical_dental"
  | "medical_checkup"
  | "medical_serious"
  | "medical_learning_disability"
  | "lifestyle"
  | "lifestyle_sports"
  | "lifestyle_ev_compost_cctv"
  | "tourism_culture"
  | "breastfeeding"
  | "childcare"
  | "sspn"
  | "epf"
  | "life_insurance"
  | "prs_annuity"
  | "education_medical_insurance"
  | "socso_eis"
  | "housing_loan_interest"
  | "housing_property_price";

export type ReliefClaimInput = Partial<Record<ReliefType, number>>;

export type ReliefEligibility = {
  breastfeeding: boolean;
  childcare: boolean;
  housing_loan_interest: boolean;
};

export type ReliefInput = {
  profile: ReliefProfile;
  spend: ReliefClaimInput;
  eligibility?: ReliefEligibility;
};

export type ReliefResult = {
  claimed: Record<string, number>;
  spent: Record<string, number>;
  remaining: Record<string, number>;
  total: number;
};
