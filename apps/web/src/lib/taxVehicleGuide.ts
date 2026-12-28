import {
  assetYearSummary,
  qualifyingRatio,
  splitLine,
  type EngineLedgerLine,
  type TaxAsset,
  type UsageProfile,
} from "@easy-invoice/tax";

const YA = 2026;
const BUSINESS_PCT = 70;

export const VEHICLE_GUIDE_ASSET: TaxAsset = {
  id: "guide-car",
  name: "New car",
  asset_class: "motor_vehicle",
  acquired_on: "2026-01-10",
  cost: 120000,
  ownership: "own_name",
  paid_from: "business",
  vehicle: { commercial_licensed: false, condition: "new", registration_no: "" },
  financing: {
    type: "hire_purchase",
    deposit: 12000,
    amount_financed: 108000,
    total_interest: 16200,
    instalments: 60,
    first_instalment_on: "2026-02-10",
    interest_method: "straight_line",
    actual_interest_by_ya: [],
  },
  small_value_claim: false,
  depreciation: { method: "straight_line", useful_life_years: 5 },
  opening_position: null,
  disposal: null,
  notes: "",
};

const PROFILE: UsageProfile = {
  id: "guide-car-use",
  name: "New car",
  kind: "vehicle",
  asset_id: VEHICLE_GUIDE_ASSET.id,
  years: [
    {
      ya: YA,
      method: "odometer",
      business_pct: BUSINESS_PCT,
      odometer_start: 0,
      odometer_end: 20000,
      business_km: 14000,
      basis_note: "Trip log",
      vault_file_id: null,
    },
  ],
};

const INSTALMENT = 2070;
const RUNNING_COSTS = 6000;

function guideLedger(): EngineLedgerLine[] {
  const instalments = Array.from({ length: 11 }, (_, index) => ({
    id: `guide-inst-${index + 2}`,
    ya: YA,
    date: `2026-${String(index + 2).padStart(2, "0")}-10`,
    amount: INSTALMENT,
    kind: "hp_instalment",
    asset_id: VEHICLE_GUIDE_ASSET.id,
  }));
  return [
    ...instalments,
    {
      id: "guide-running",
      ya: YA,
      date: "2026-12-31",
      amount: RUNNING_COSTS,
      kind: "business_expense",
      expense_head: "motor_vehicle_expenses",
      usage_profile_id: PROFILE.id,
    },
  ];
}

export type VehicleGuideExample = {
  cost: number;
  deposit: number;
  instalment: number;
  instalmentsPaid: number;
  businessPct: number;
  capBase: number;
  qualifyingCost: number;
  initialAllowance: number;
  annualAllowance: number;
  capitalAllowance: number;
  interest: number;
  interestBusiness: number;
  interestPrivate: number;
  depreciation: number;
  liability: number;
  runningCosts: number;
  runningBusiness: number;
  runningPrivate: number;
  totalDeduction: number;
};

export function vehicleGuideExample(): VehicleGuideExample {
  const ledger = guideLedger();
  const summary = assetYearSummary([VEHICLE_GUIDE_ASSET], [PROFILE], ledger, YA);
  const row = summary.rows[0];
  const ca = row.capital_allowance!;
  const running = splitLine(ledger[ledger.length - 1], [PROFILE]);
  return {
    cost: VEHICLE_GUIDE_ASSET.cost,
    deposit: 12000,
    instalment: INSTALMENT,
    instalmentsPaid: 11,
    businessPct: BUSINESS_PCT,
    capBase: Math.round(VEHICLE_GUIDE_ASSET.cost * qualifyingRatio(VEHICLE_GUIDE_ASSET)),
    qualifyingCost: ca.qualifying_cost_this_year,
    initialAllowance: ca.ia,
    annualAllowance: ca.aa,
    capitalAllowance: ca.claimable,
    interest: summary.hp_interest,
    interestBusiness: summary.hp_interest_business,
    interestPrivate: summary.hp_interest_private,
    depreciation: summary.depreciation,
    liability: summary.hp_closing_liability,
    runningCosts: RUNNING_COSTS,
    runningBusiness: running.business_amount,
    runningPrivate: running.private_amount,
    totalDeduction:
      Math.round((ca.claimable + summary.hp_interest_business + running.business_amount) * 100) / 100,
  };
}
