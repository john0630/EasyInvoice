export type AssetClass =
  | "motor_vehicle"
  | "heavy_machinery"
  | "plant_machinery"
  | "office_equipment"
  | "furniture"
  | "ict"
  | "other";

export type AssetOwnership =
  | "own_name"
  | "enterprise_name"
  | "spouse_or_family"
  | "sdn_bhd";

export type AssetPaidFrom = "business" | "personal";

export type VehicleCondition = "new" | "used" | "reconditioned";

export type AssetVehicle = {
  commercial_licensed: boolean;
  condition: VehicleCondition;
  registration_no: string;
};

export type InterestMethod = "straight_line" | "actual";

export type FinancedTerms = {
  type: "hire_purchase" | "bank_loan";
  deposit: number;
  amount_financed: number;
  total_interest: number;
  instalments: number;
  first_instalment_on: string;
  interest_method: InterestMethod;
  actual_interest_by_ya: { ya: number; interest: number }[];
};

export type AssetFinancing = { type: "cash" } | FinancedTerms;

export type AssetOpeningPosition = {
  first_ya: number;
  qualifying_cost_to_date: number;
  allowances_claimed_to_date: number;
  residual_expenditure: number;
  accumulated_depreciation: number;
  hp_principal_outstanding: number;
};

export type AssetDisposalKind = "sold" | "scrapped" | "written_off";

export type AssetDisposal = {
  date: string;
  proceeds: number;
  kind: AssetDisposalKind;
};

export type TaxAsset = {
  id: string;
  name: string;
  asset_class: AssetClass;
  acquired_on: string;
  cost: number;
  ownership: AssetOwnership;
  paid_from: AssetPaidFrom;
  vehicle: AssetVehicle | null;
  financing: AssetFinancing;
  small_value_claim: boolean;
  depreciation: { method: "straight_line"; useful_life_years: number };
  opening_position: AssetOpeningPosition | null;
  disposal: AssetDisposal | null;
  vault_file_id?: string | null;
  source_ledger_line_id?: string | null;
  notes: string;
};

export type UsageProfileKind =
  | "vehicle"
  | "phone"
  | "internet"
  | "home_office"
  | "laptop"
  | "other";

export type UsageMethod = "declared" | "odometer";

export type UsageYear = {
  ya: number;
  method: UsageMethod;
  business_pct: number;
  odometer_start: number | null;
  odometer_end: number | null;
  business_km: number | null;
  basis_note: string;
  vault_file_id: string | null;
};

export type UsageProfile = {
  id: string;
  name: string;
  kind: UsageProfileKind;
  asset_id: string | null;
  years: UsageYear[];
};

export type NonDeductibleReason = "fine" | "private" | "capital";

/** Structural subset of a ledger line that the engine reads. */
export type EngineLedgerLine = {
  id: string;
  ya: number;
  date: string;
  amount: number;
  kind: string;
  expense_head?: string;
  asset_id?: string | null;
  usage_profile_id?: string | null;
  business_pct_override?: number | null;
  non_deductible_reason?: NonDeductibleReason | null;
  source?: string;
};
