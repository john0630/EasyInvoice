import {
  YA2026_CAPITAL_ALLOWANCE,
  type AssetClass,
  type AssetFinancing,
  type AssetOwnership,
  type NonDeductibleReason,
  type TaxAsset,
  type UsageProfile,
  type UsageProfileKind,
  type UsageYear,
} from "@easy-invoice/tax";

const ASSET_CLASSES: AssetClass[] = [
  "motor_vehicle",
  "heavy_machinery",
  "plant_machinery",
  "office_equipment",
  "furniture",
  "ict",
  "other",
];
const OWNERSHIP: AssetOwnership[] = ["own_name", "enterprise_name", "spouse_or_family", "sdn_bhd"];
const PROFILE_KINDS: UsageProfileKind[] = [
  "vehicle",
  "phone",
  "internet",
  "home_office",
  "laptop",
  "other",
];
export const NON_DEDUCTIBLE_REASONS: NonDeductibleReason[] = ["fine", "private", "capital"];

function num(value: unknown, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function nullableNum(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function obj(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try {
      return obj(JSON.parse(value));
    } catch {
      return null;
    }
  }
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function arr(value: unknown): unknown[] {
  if (typeof value === "string") {
    try {
      return arr(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value : [];
}

function oneOf<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function normalizeFinancing(value: unknown): AssetFinancing {
  const raw = obj(value);
  if (!raw || (raw.type !== "hire_purchase" && raw.type !== "bank_loan")) return { type: "cash" };
  return {
    type: raw.type,
    deposit: num(raw.deposit),
    amount_financed: num(raw.amount_financed),
    total_interest: num(raw.total_interest),
    instalments: Math.max(Math.round(num(raw.instalments)), 0),
    first_instalment_on: str(raw.first_instalment_on),
    interest_method: raw.interest_method === "actual" ? "actual" : "straight_line",
    actual_interest_by_ya: arr(raw.actual_interest_by_ya)
      .map((entry) => obj(entry))
      .filter((entry): entry is Record<string, unknown> => entry != null)
      .map((entry) => ({ ya: num(entry.ya), interest: num(entry.interest) })),
  };
}

export function normalizeAsset(row: Record<string, unknown>): TaxAsset {
  const assetClass = oneOf(row.asset_class, ASSET_CLASSES, "other");
  const vehicle = obj(row.vehicle);
  const depreciation = obj(row.depreciation);
  const opening = obj(row.opening_position);
  const disposal = obj(row.disposal);
  return {
    id: str(row.id),
    name: str(row.name),
    asset_class: assetClass,
    acquired_on: str(row.acquired_on),
    cost: num(row.cost),
    ownership: oneOf(row.ownership, OWNERSHIP, "own_name"),
    paid_from: row.paid_from === "personal" ? "personal" : "business",
    vehicle:
      assetClass === "motor_vehicle"
        ? {
            commercial_licensed: Boolean(vehicle?.commercial_licensed),
            condition: oneOf(vehicle?.condition, ["new", "used", "reconditioned"], "new"),
            registration_no: str(vehicle?.registration_no),
          }
        : null,
    financing: normalizeFinancing(row.financing),
    small_value_claim: Boolean(row.small_value_claim),
    depreciation: {
      method: "straight_line",
      useful_life_years: num(
        depreciation?.useful_life_years,
        YA2026_CAPITAL_ALLOWANCE.default_useful_life_years[assetClass],
      ),
    },
    opening_position: opening
      ? {
          first_ya: num(opening.first_ya),
          qualifying_cost_to_date: num(opening.qualifying_cost_to_date),
          allowances_claimed_to_date: num(opening.allowances_claimed_to_date),
          residual_expenditure: num(opening.residual_expenditure),
          accumulated_depreciation: num(opening.accumulated_depreciation),
          hp_principal_outstanding: num(opening.hp_principal_outstanding),
        }
      : null,
    disposal: disposal
      ? {
          date: str(disposal.date),
          proceeds: num(disposal.proceeds),
          kind: oneOf(disposal.kind, ["sold", "scrapped", "written_off"], "sold"),
        }
      : null,
    vault_file_id: row.vault_file_id == null ? null : str(row.vault_file_id),
    source_ledger_line_id:
      row.source_ledger_line_id == null ? null : str(row.source_ledger_line_id),
    notes: str(row.notes),
  };
}

function normalizeUsageYear(value: unknown): UsageYear | null {
  const raw = obj(value);
  if (!raw) return null;
  return {
    ya: num(raw.ya),
    method: raw.method === "odometer" ? "odometer" : "declared",
    business_pct: Math.min(Math.max(num(raw.business_pct, 100), 0), 100),
    odometer_start: nullableNum(raw.odometer_start),
    odometer_end: nullableNum(raw.odometer_end),
    business_km: nullableNum(raw.business_km),
    basis_note: str(raw.basis_note),
    vault_file_id: raw.vault_file_id == null ? null : str(raw.vault_file_id),
  };
}

export function normalizeUsageProfile(row: Record<string, unknown>): UsageProfile {
  return {
    id: str(row.id),
    name: str(row.name),
    kind: oneOf(row.kind, PROFILE_KINDS, "other"),
    asset_id: row.asset_id == null || row.asset_id === "" ? null : str(row.asset_id),
    years: arr(row.years)
      .map(normalizeUsageYear)
      .filter((entry): entry is UsageYear => entry != null)
      .sort((a, b) => a.ya - b.ya),
  };
}

export function upsertUsageYear(profile: UsageProfile, entry: UsageYear): UsageProfile {
  const years = profile.years.filter((item) => item.ya !== entry.ya);
  years.push(entry);
  years.sort((a, b) => a.ya - b.ya);
  return { ...profile, years };
}

export function profileKindForAsset(asset: Pick<TaxAsset, "asset_class">): UsageProfileKind | null {
  if (asset.asset_class === "motor_vehicle") return "vehicle";
  if (asset.asset_class === "ict") return "laptop";
  return null;
}
