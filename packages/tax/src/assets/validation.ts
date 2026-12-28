import { YA2026_CAPITAL_ALLOWANCE, type CapitalAllowanceTable } from "../ya2026";
import { round2 } from "./dates";
import type { TaxAsset, UsageYear } from "./types";

export function validateAsset(
  asset: TaxAsset,
  table: CapitalAllowanceTable = YA2026_CAPITAL_ALLOWANCE,
): string[] {
  const errors: string[] = [];
  if (!asset.name.trim()) errors.push("Name is required.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asset.acquired_on)) errors.push("Purchase date is required.");
  if (!(asset.cost > 0)) errors.push("Cost must be more than 0.");
  if (asset.ownership === "spouse_or_family") {
    errors.push(
      "An asset in a spouse's or family member's name cannot go in your business register. Your business did not pay for it, so it cannot claim capital allowance.",
    );
  }
  if (asset.ownership === "sdn_bhd") {
    errors.push(
      "An asset owned by a Sdn Bhd belongs to the company. The company claims it on Form C; it cannot go in your personal business register.",
    );
  }
  if (asset.asset_class === "motor_vehicle" && !asset.vehicle) {
    errors.push("Vehicle details are required for a motor vehicle.");
  }
  if (asset.small_value_claim) {
    if (asset.cost > table.small_value_asset_limit) {
      errors.push(
        `Small value claims are only for assets costing RM${table.small_value_asset_limit.toLocaleString("en-MY")} or less.`,
      );
    }
    if (asset.financing.type !== "cash") {
      errors.push("Small value claims are not available for assets on hire-purchase or loan.");
    }
  }
  if (asset.financing.type !== "cash") {
    const terms = asset.financing;
    if (Math.abs(round2(terms.deposit + terms.amount_financed) - asset.cost) > 0.005) {
      errors.push("Deposit plus amount financed must equal the cost.");
    }
    if (!(terms.instalments > 0)) errors.push("Number of instalments is required.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(terms.first_instalment_on)) {
      errors.push("First instalment date is required.");
    }
    if (terms.total_interest < 0) errors.push("Total interest cannot be negative.");
  }
  if (!(asset.depreciation.useful_life_years > 0)) {
    errors.push("Useful life must be more than 0 years.");
  }
  if (asset.disposal) {
    if (asset.disposal.date < asset.acquired_on) {
      errors.push("Disposal date cannot be before the purchase date.");
    }
    if (asset.disposal.proceeds < 0) errors.push("Disposal proceeds cannot be negative.");
  }
  return errors;
}

export function validateUsageYear(entry: UsageYear): string[] {
  const errors: string[] = [];
  if (entry.method === "declared") {
    if (!(entry.business_pct >= 0 && entry.business_pct <= 100)) {
      errors.push("Business share must be between 0 and 100.");
    }
    return errors;
  }
  const start = entry.odometer_start;
  const end = entry.odometer_end;
  if (start == null || end == null) {
    errors.push("Odometer readings at the start and end of the year are required.");
    return errors;
  }
  if (end < start) errors.push("Odometer end reading cannot be below the start reading.");
  if (entry.business_km == null || entry.business_km < 0) {
    errors.push("Business kilometres are required.");
  } else if (entry.business_km > end - start) {
    errors.push("Business kilometres cannot exceed the distance driven.");
  }
  return errors;
}
