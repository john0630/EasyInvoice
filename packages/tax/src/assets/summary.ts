import { YA2026_CAPITAL_ALLOWANCE, type CapitalAllowanceTable } from "../ya2026";
import {
  canClaimAsset,
  capitalAllowanceForYear,
  smallValueAssetIds,
  smallValueEligible,
  type CapitalAllowanceYearResult,
} from "./capitalAllowance";
import { round2, yearOf } from "./dates";
import { depreciationForYear, type DepreciationYearResult } from "./depreciation";
import { hirePurchaseForYear, type HirePurchaseYearResult } from "./hirePurchase";
import { assetUsage } from "./usage";
import type { AssetClass, EngineLedgerLine, TaxAsset, UsageProfile } from "./types";

export type AssetYearRow = {
  asset: TaxAsset;
  business_pct: number;
  business_pct_confirmed: boolean;
  small_value_applied: boolean;
  capital_allowance: CapitalAllowanceYearResult | null;
  depreciation: DepreciationYearResult | null;
  hire_purchase: HirePurchaseYearResult | null;
};

export type AssetClassRow = {
  asset_class: AssetClass;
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
};

export type AssetYearSummary = {
  ya: number;
  rows: AssetYearRow[];
  by_class: AssetClassRow[];
  additions: number;
  depreciation: number;
  disposal_proceeds: number;
  disposal_gains: number;
  disposal_losses: number;
  opening_nbv: number;
  closing_nbv: number;
  capital_allowance_claimable: number;
  balancing_allowance: number;
  balancing_charge: number;
  hp_opening_liability: number;
  hp_closing_liability: number;
  hp_due_within_12_months: number;
  hp_due_after_12_months: number;
  hp_instalments_paid: number;
  hp_interest: number;
  hp_interest_business: number;
  hp_interest_private: number;
  financed_drawn: number;
  /** Upfront cash (cost or deposit) paid from the business account for assets bought this YA. */
  cash_purchases: number;
  /** Upfront cost or deposit paid personally for assets bought this YA. */
  capital_introduced: number;
  warnings: { asset_id: string; message: string }[];
};

function upfrontPayment(asset: TaxAsset): number {
  return asset.financing.type === "cash" ? asset.cost : asset.financing.deposit;
}

export function assetYearSummary(
  assets: TaxAsset[],
  profiles: UsageProfile[],
  ledger: EngineLedgerLine[],
  ya: number,
  table: CapitalAllowanceTable = YA2026_CAPITAL_ALLOWANCE,
): AssetYearSummary {
  const smallValueIds = smallValueAssetIds(assets, table);
  const rows: AssetYearRow[] = [];
  const classes = new Map<AssetClass, AssetClassRow>();
  const summary: AssetYearSummary = {
    ya,
    rows,
    by_class: [],
    additions: 0,
    depreciation: 0,
    disposal_proceeds: 0,
    disposal_gains: 0,
    disposal_losses: 0,
    opening_nbv: 0,
    closing_nbv: 0,
    capital_allowance_claimable: 0,
    balancing_allowance: 0,
    balancing_charge: 0,
    hp_opening_liability: 0,
    hp_closing_liability: 0,
    hp_due_within_12_months: 0,
    hp_due_after_12_months: 0,
    hp_instalments_paid: 0,
    hp_interest: 0,
    hp_interest_business: 0,
    hp_interest_private: 0,
    financed_drawn: 0,
    cash_purchases: 0,
    capital_introduced: 0,
    warnings: [],
  };

  for (const asset of assets) {
    if (!canClaimAsset(asset)) continue;
    const depreciation = depreciationForYear(asset, ya);
    if (!depreciation) continue;
    const usage = assetUsage(asset, profiles, ya);
    const small_value_applied = smallValueEligible(asset, table) && smallValueIds.has(asset.id);
    const capital_allowance = capitalAllowanceForYear(asset, ya, {
      ledger,
      profiles,
      table,
      smallValueApplies: small_value_applied,
    });
    const hire_purchase = hirePurchaseForYear(asset, ledger, ya);
    rows.push({
      asset,
      business_pct: usage.pct,
      business_pct_confirmed: usage.confirmed,
      small_value_applied,
      capital_allowance,
      depreciation,
      hire_purchase,
    });

    summary.additions += depreciation.additions;
    summary.depreciation += depreciation.charge;
    summary.disposal_proceeds += depreciation.disposal_proceeds;
    summary.disposal_gains += depreciation.disposal_gain;
    summary.disposal_losses += depreciation.disposal_loss;
    summary.opening_nbv += depreciation.opening_nbv;
    summary.closing_nbv += depreciation.closing_nbv;
    if (capital_allowance) {
      summary.capital_allowance_claimable += capital_allowance.claimable;
      summary.balancing_allowance += capital_allowance.balancing_allowance;
      summary.balancing_charge += capital_allowance.balancing_charge;
      for (const message of capital_allowance.warnings) {
        summary.warnings.push({ asset_id: asset.id, message });
      }
    }
    if (hire_purchase) {
      const businessInterest = round2((hire_purchase.interest * usage.pct) / 100);
      summary.hp_opening_liability += hire_purchase.opening_liability;
      summary.hp_closing_liability += hire_purchase.closing_liability;
      summary.hp_due_within_12_months += hire_purchase.due_within_12_months;
      summary.hp_due_after_12_months += hire_purchase.due_after_12_months;
      summary.hp_instalments_paid += hire_purchase.instalments_paid_total;
      summary.hp_interest += hire_purchase.interest;
      summary.hp_interest_business += businessInterest;
      summary.hp_interest_private += round2(hire_purchase.interest - businessInterest);
      summary.financed_drawn += hire_purchase.drawn;
      if (hire_purchase.mismatch) {
        summary.warnings.push({
          asset_id: asset.id,
          message: `Recorded ${hire_purchase.instalments_recorded} instalment(s); the agreement expects ${hire_purchase.instalments_expected} this year. Unrecorded instalments are not claimed.`,
        });
      }
    }
    if (!asset.opening_position && yearOf(asset.acquired_on) === ya) {
      if (asset.paid_from === "personal") summary.capital_introduced += upfrontPayment(asset);
      else summary.cash_purchases += upfrontPayment(asset);
    }

    const row = classes.get(asset.asset_class) ?? {
      asset_class: asset.asset_class,
      opening_cost: 0,
      additions: 0,
      disposals_cost: 0,
      closing_cost: 0,
      opening_accumulated: 0,
      charge: 0,
      disposal_accumulated: 0,
      closing_accumulated: 0,
      opening_nbv: 0,
      closing_nbv: 0,
    };
    row.opening_cost = round2(row.opening_cost + depreciation.opening_cost);
    row.additions = round2(row.additions + depreciation.additions);
    row.disposals_cost = round2(row.disposals_cost + depreciation.disposals_cost);
    row.closing_cost = round2(row.closing_cost + depreciation.closing_cost);
    row.opening_accumulated = round2(row.opening_accumulated + depreciation.opening_accumulated);
    row.charge = round2(row.charge + depreciation.charge);
    row.disposal_accumulated = round2(row.disposal_accumulated + depreciation.disposal_accumulated);
    row.closing_accumulated = round2(row.closing_accumulated + depreciation.closing_accumulated);
    row.opening_nbv = round2(row.opening_nbv + depreciation.opening_nbv);
    row.closing_nbv = round2(row.closing_nbv + depreciation.closing_nbv);
    classes.set(asset.asset_class, row);
  }

  const rounded = Object.fromEntries(
    Object.entries(summary).map(([key, value]) => [
      key,
      typeof value === "number" && key !== "ya" ? round2(value) : value,
    ]),
  ) as AssetYearSummary;
  rounded.by_class = [...classes.values()].sort((a, b) =>
    a.asset_class.localeCompare(b.asset_class),
  );
  return rounded;
}
