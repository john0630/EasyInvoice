import { monthIndex, round2, yearOf } from "./dates";
import { trackingStartYa } from "./hirePurchase";
import type { TaxAsset } from "./types";

export type DepreciationYearResult = {
  ya: number;
  opening_cost: number;
  additions: number;
  disposals_cost: number;
  closing_cost: number;
  opening_accumulated: number;
  charge: number;
  disposal_accumulated: number;
  closing_accumulated: number;
  opening_nbv: number;
  closing_nbv: number;
  disposal_proceeds: number;
  disposal_gain: number;
  disposal_loss: number;
};

function monthlyCharge(asset: TaxAsset): number {
  const months = Math.max(asset.depreciation.useful_life_years, 0) * 12;
  return months > 0 ? asset.cost / months : asset.cost;
}

/** Accumulated depreciation at the start of month `atMonth` (exclusive). */
function accumulatedAt(asset: TaxAsset, atMonth: number): number {
  const opening = asset.opening_position;
  const fromMonth = opening ? opening.first_ya * 12 : monthIndex(asset.acquired_on);
  const base = opening ? opening.accumulated_depreciation : 0;
  const end = asset.disposal ? Math.min(atMonth, monthIndex(asset.disposal.date)) : atMonth;
  const months = Math.max(end - fromMonth, 0);
  return Math.min(base + months * monthlyCharge(asset), asset.cost);
}

export function depreciationForYear(
  asset: TaxAsset,
  ya: number,
): DepreciationYearResult | null {
  const startYa = trackingStartYa(asset);
  const disposalYa = asset.disposal ? yearOf(asset.disposal.date) : null;
  if (ya < startYa || (disposalYa != null && disposalYa < ya)) return null;
  const acquiredHere = !asset.opening_position && yearOf(asset.acquired_on) === ya;
  const opening_cost = acquiredHere ? 0 : asset.cost;
  const additions = acquiredHere ? asset.cost : 0;
  const opening_accumulated = acquiredHere ? 0 : round2(accumulatedAt(asset, ya * 12));
  const yearEnd = accumulatedAt(asset, (ya + 1) * 12);
  const charge = round2(yearEnd - opening_accumulated);
  const accumulated = round2(opening_accumulated + charge);
  const disposedHere = disposalYa === ya && asset.disposal != null;
  const proceeds = disposedHere ? asset.disposal!.proceeds : 0;
  const nbvAtDisposal = round2(asset.cost - accumulated);
  const gain = disposedHere ? round2(proceeds - nbvAtDisposal) : 0;
  return {
    ya,
    opening_cost,
    additions,
    disposals_cost: disposedHere ? asset.cost : 0,
    closing_cost: disposedHere ? 0 : asset.cost,
    opening_accumulated,
    charge,
    disposal_accumulated: disposedHere ? accumulated : 0,
    closing_accumulated: disposedHere ? 0 : accumulated,
    opening_nbv: round2(opening_cost - opening_accumulated),
    closing_nbv: disposedHere ? 0 : round2(asset.cost - accumulated),
    disposal_proceeds: proceeds,
    disposal_gain: Math.max(gain, 0),
    disposal_loss: Math.max(-gain, 0),
  };
}
