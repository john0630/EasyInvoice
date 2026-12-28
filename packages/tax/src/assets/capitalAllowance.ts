import { YA2026_CAPITAL_ALLOWANCE, type CapitalAllowanceTable } from "../ya2026";
import { addYears, round2, yearOf } from "./dates";
import { financedTerms, principalPaidByYear, trackingStartYa } from "./hirePurchase";
import { assetUsage } from "./usage";
import type { EngineLedgerLine, TaxAsset, UsageProfile } from "./types";

export type CapitalAllowanceContext = {
  ledger: EngineLedgerLine[];
  profiles: UsageProfile[];
  table?: CapitalAllowanceTable;
  /** Whether the small value claim fits within the YA cap; see `smallValueAssetIds`. */
  smallValueApplies?: boolean;
};

export type CapitalAllowanceYearResult = {
  ya: number;
  qualifying_cost_this_year: number;
  cumulative_qualifying_cost: number;
  residual_brought_forward: number;
  ia: number;
  aa: number;
  small_value: number;
  allowance_total: number;
  business_pct: number;
  business_pct_confirmed: boolean;
  claimable: number;
  residual_carried_forward: number;
  disposal_value: number;
  balancing_allowance: number;
  balancing_charge: number;
  warnings: string[];
};

export function canClaimAsset(asset: Pick<TaxAsset, "ownership">): boolean {
  return asset.ownership === "own_name" || asset.ownership === "enterprise_name";
}

export function vehicleCap(
  asset: TaxAsset,
  table: CapitalAllowanceTable = YA2026_CAPITAL_ALLOWANCE,
): number | null {
  if (asset.asset_class !== "motor_vehicle" || !asset.vehicle) return null;
  if (asset.vehicle.commercial_licensed) return null;
  return asset.vehicle.condition === "new" && asset.cost <= table.vehicle_new_low_cost_limit
    ? table.vehicle_cap_new_low_cost
    : table.vehicle_cap_other;
}

/** Share of cost and disposal value that counts for capital allowance. */
export function qualifyingRatio(
  asset: TaxAsset,
  table: CapitalAllowanceTable = YA2026_CAPITAL_ALLOWANCE,
): number {
  const cap = vehicleCap(asset, table);
  if (cap == null || asset.cost <= cap || asset.cost <= 0) return 1;
  return cap / asset.cost;
}

export function smallValueEligible(
  asset: TaxAsset,
  table: CapitalAllowanceTable = YA2026_CAPITAL_ALLOWANCE,
): boolean {
  return (
    asset.small_value_claim &&
    asset.financing.type === "cash" &&
    asset.cost <= table.small_value_asset_limit &&
    !asset.opening_position
  );
}

/** Assets whose small value claim fits the annual cap, filled in acquisition order. */
export function smallValueAssetIds(
  assets: TaxAsset[],
  table: CapitalAllowanceTable = YA2026_CAPITAL_ALLOWANCE,
): Set<string> {
  const ids = new Set<string>();
  const usedByYa = new Map<number, number>();
  const candidates = assets
    .filter((asset) => canClaimAsset(asset) && smallValueEligible(asset, table))
    .sort((a, b) => a.acquired_on.localeCompare(b.acquired_on) || a.id.localeCompare(b.id));
  for (const asset of candidates) {
    const ya = yearOf(asset.acquired_on);
    const used = usedByYa.get(ya) ?? 0;
    if (used + asset.cost <= table.small_value_annual_cap) {
      usedByYa.set(ya, used + asset.cost);
      ids.add(asset.id);
    }
  }
  return ids;
}

export function qualifyingCostForYear(
  asset: TaxAsset,
  ledger: EngineLedgerLine[],
  ya: number,
  table: CapitalAllowanceTable = YA2026_CAPITAL_ALLOWANCE,
): number {
  const ratio = qualifyingRatio(asset, table);
  const opening = asset.opening_position;
  const acquiredHere = !opening && yearOf(asset.acquired_on) === ya;
  const terms = financedTerms(asset);
  if (!terms || terms.type === "bank_loan") {
    return acquiredHere ? round2(asset.cost * ratio) : 0;
  }
  const principal = principalPaidByYear(asset, ledger, ya);
  let remaining = opening ? opening.hp_principal_outstanding : terms.amount_financed;
  for (const [y, paid] of principal) {
    if (y < ya) remaining -= Math.max(paid, 0);
  }
  const thisYear = Math.min(Math.max(principal.get(ya) ?? 0, 0), Math.max(remaining, 0));
  const deposit = acquiredHere ? terms.deposit : 0;
  return round2((deposit + thisYear) * ratio);
}

export function capitalAllowanceForYear(
  asset: TaxAsset,
  ya: number,
  context: CapitalAllowanceContext,
): CapitalAllowanceYearResult | null {
  if (!canClaimAsset(asset)) return null;
  const table = context.table ?? YA2026_CAPITAL_ALLOWANCE;
  const startYa = trackingStartYa(asset);
  const disposalYa = asset.disposal ? yearOf(asset.disposal.date) : null;
  if (ya < startYa || (disposalYa != null && disposalYa < ya)) return null;

  const rate = table.rates[asset.asset_class];
  const ratio = qualifyingRatio(asset, table);
  const smallValue = (context.smallValueApplies ?? true) && smallValueEligible(asset, table);
  const opening = asset.opening_position;
  let cumulative = opening ? opening.qualifying_cost_to_date : 0;
  let residual = opening ? opening.residual_expenditure : 0;
  let made = opening ? opening.allowances_claimed_to_date : 0;
  let result: CapitalAllowanceYearResult | null = null;

  for (let y = startYa; y <= ya; y += 1) {
    const qc = qualifyingCostForYear(asset, context.ledger, y, table);
    const residualBf = residual;
    cumulative = round2(cumulative + qc);
    let ia = 0;
    let aa = 0;
    let sva = 0;
    let disposalValue = 0;
    let ba = 0;
    let bc = 0;
    if (y === disposalYa && asset.disposal) {
      const before = round2(residualBf + qc);
      disposalValue = round2(asset.disposal.proceeds * ratio);
      const diff = round2(disposalValue - before);
      ba = Math.max(-diff, 0);
      bc = Math.min(Math.max(diff, 0), made);
      residual = 0;
    } else if (smallValue) {
      sva = qc;
      residual = round2(residualBf + qc - sva);
    } else {
      ia = round2(rate.ia * qc);
      aa = round2(Math.max(Math.min(rate.aa * cumulative, residualBf + qc - ia), 0));
      residual = round2(residualBf + qc - ia - aa);
    }
    const total = round2(ia + aa + sva);
    made = round2(made + total);
    if (y !== ya) continue;

    const usage = assetUsage(asset, context.profiles, y);
    const share = usage.pct / 100;
    const warnings: string[] = [];
    if (asset.disposal && asset.disposal.date < addYears(asset.acquired_on, 2)) {
      warnings.push(
        "Disposed of within two years of purchase. LHDN may withdraw the allowances given (Schedule 3 paragraph 71).",
      );
    }
    if (asset.small_value_claim && smallValueEligible(asset, table) && !smallValue) {
      warnings.push(
        `Small value claims for this year already reach the RM${table.small_value_annual_cap.toLocaleString("en-MY")} cap, so this asset uses normal rates.`,
      );
    }
    if (!usage.confirmed) {
      warnings.push("Business share is not confirmed for this year of assessment.");
    }
    result = {
      ya: y,
      qualifying_cost_this_year: qc,
      cumulative_qualifying_cost: cumulative,
      residual_brought_forward: residualBf,
      ia,
      aa,
      small_value: sva,
      allowance_total: total,
      business_pct: usage.pct,
      business_pct_confirmed: usage.confirmed,
      claimable: round2(total * share),
      residual_carried_forward: residual,
      disposal_value: disposalValue,
      balancing_allowance: round2(ba * share),
      balancing_charge: round2(bc * share),
      warnings,
    };
  }
  return result;
}
