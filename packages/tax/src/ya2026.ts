export const YA2026_RELIEF_CAPS = {
  individual: 9000,
  disabled_individual: 7000,
  spouse: 4000,
  disabled_spouse: 6000,
  child_under_18: 2000,
  child_18_pre_u: 2000,
  child_18_tertiary: 8000,
  disabled_child: 8000,
  disabled_child_tertiary_extra: 8000,
  parents_medical: 8000,
  parents_checkup: 1000,
  disabled_equipment: 6000,
  education_self: 7000,
  education_upskilling: 2000,
  medical_self: 10000,
  medical_vaccination: 1000,
  medical_dental: 1000,
  medical_checkup: 1000,
  lifestyle: 2500,
  lifestyle_sports: 1000,
  lifestyle_ev_compost_cctv: 2500,
  tourism_culture: 1000,
  breastfeeding: 1000,
  childcare: 3000,
  sspn: 8000,
  epf: 4000,
  life_insurance: 3000,
  epf_life_combined: 7000,
  prs_annuity: 3000,
  education_medical_insurance: 4000,
  socso_eis: 350,
  housing_loan_low: 7000,
  housing_loan_mid: 5000,
} as const;

export const YA2026_RATE_BANDS: { upTo: number; rate: number }[] = [
  { upTo: 5000, rate: 0 },
  { upTo: 20000, rate: 0.01 },
  { upTo: 35000, rate: 0.03 },
  { upTo: 50000, rate: 0.06 },
  { upTo: 70000, rate: 0.11 },
  { upTo: 100000, rate: 0.19 },
  { upTo: 400000, rate: 0.25 },
  { upTo: 600000, rate: 0.26 },
  { upTo: 2000000, rate: 0.28 },
  { upTo: Number.POSITIVE_INFINITY, rate: 0.3 },
];

export const YA2026_DIVIDEND_EXEMPTION = 100000;
export const YA2026_DIVIDEND_TAX_RATE = 0.02;
export const YA2026_DONATION_LIMIT_RATE = 0.1;
export const YA2026_REBATE = 400;
export const YA2026_REBATE_CHARGEABLE_LIMIT = 35000;

/** Public Ruling 5/2019 para 7.2.1: travel, petrol, and toll allowance for official duties. */
export const YA2026_EMPLOYEE_TRAVEL_ALLOWANCE_EXEMPTION = 6000;

export type CapitalAllowanceRate = { ia: number; aa: number };

export type CapitalAllowanceTable = {
  rates: Record<
    | "motor_vehicle"
    | "heavy_machinery"
    | "plant_machinery"
    | "office_equipment"
    | "furniture"
    | "ict"
    | "other",
    CapitalAllowanceRate
  >;
  vehicle_cap_new_low_cost: number;
  vehicle_new_low_cost_limit: number;
  vehicle_cap_other: number;
  small_value_asset_limit: number;
  small_value_annual_cap: number;
  default_useful_life_years: Record<
    | "motor_vehicle"
    | "heavy_machinery"
    | "plant_machinery"
    | "office_equipment"
    | "furniture"
    | "ict"
    | "other",
    number
  >;
  /** Company-only incentives; not applied to individuals. */
  company_only: {
    accelerated_local_machinery_ict: CapitalAllowanceRate & { individuals: false };
    e_invoicing_ict: CapitalAllowanceRate & { individuals: false };
  };
};

export const YA2026_CAPITAL_ALLOWANCE: CapitalAllowanceTable = {
  rates: {
    motor_vehicle: { ia: 0.2, aa: 0.2 },
    heavy_machinery: { ia: 0.2, aa: 0.2 },
    plant_machinery: { ia: 0.2, aa: 0.14 },
    office_equipment: { ia: 0.2, aa: 0.1 },
    furniture: { ia: 0.2, aa: 0.1 },
    ict: { ia: 0.4, aa: 0.2 },
    other: { ia: 0.2, aa: 0.1 },
  },
  vehicle_cap_new_low_cost: 100000,
  vehicle_new_low_cost_limit: 150000,
  vehicle_cap_other: 50000,
  small_value_asset_limit: 2000,
  small_value_annual_cap: 20000,
  default_useful_life_years: {
    motor_vehicle: 5,
    heavy_machinery: 5,
    plant_machinery: 5,
    office_equipment: 5,
    furniture: 10,
    ict: 3,
    other: 5,
  },
  company_only: {
    accelerated_local_machinery_ict: { ia: 0.2, aa: 0.4, individuals: false },
    e_invoicing_ict: { ia: 0.2, aa: 0.4, individuals: false },
  },
};
