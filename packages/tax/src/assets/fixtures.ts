import type { EngineLedgerLine, TaxAsset, UsageProfile } from "./types";

export function makeAsset(overrides: Partial<TaxAsset> = {}): TaxAsset {
  return {
    id: "asset-1",
    name: "Asset",
    asset_class: "office_equipment",
    acquired_on: "2026-01-15",
    cost: 10000,
    ownership: "own_name",
    paid_from: "business",
    vehicle: null,
    financing: { type: "cash" },
    small_value_claim: false,
    depreciation: { method: "straight_line", useful_life_years: 5 },
    opening_position: null,
    disposal: null,
    notes: "",
    ...overrides,
  };
}

export function makeProfile(
  assetId: string | null,
  years: { ya: number; pct: number }[],
  id = "profile-1",
): UsageProfile {
  return {
    id,
    name: "Profile",
    kind: "vehicle",
    asset_id: assetId,
    years: years.map(({ ya, pct }) => ({
      ya,
      method: "declared",
      business_pct: pct,
      odometer_start: null,
      odometer_end: null,
      business_km: null,
      basis_note: "",
      vault_file_id: null,
    })),
  };
}

/** Monthly instalment lines starting at `first` (YYYY-MM). */
export function instalments(
  assetId: string,
  first: string,
  amounts: number[],
): EngineLedgerLine[] {
  const [startYear, startMonth] = first.split("-").map(Number);
  return amounts.map((amount, index) => {
    const monthOffset = startMonth - 1 + index;
    const year = startYear + Math.floor(monthOffset / 12);
    const month = (monthOffset % 12) + 1;
    return {
      id: `${assetId}-inst-${index + 1}`,
      ya: year,
      date: `${year}-${String(month).padStart(2, "0")}-28`,
      amount,
      kind: "hp_instalment",
      asset_id: assetId,
    };
  });
}

/** Public Ruling 6/2015 Example 4: commercial vehicle on hire-purchase. */
export function publicRuling6of2015Example4(): { asset: TaxAsset; ledger: EngineLedgerLine[] } {
  const asset = makeAsset({
    id: "pr-6-2015",
    name: "Commercial vehicle",
    asset_class: "motor_vehicle",
    acquired_on: "2014-01-02",
    cost: 110300,
    vehicle: { commercial_licensed: true, condition: "new", registration_no: "" },
    financing: {
      type: "hire_purchase",
      deposit: 15000,
      amount_financed: 95300,
      total_interest: 9600,
      instalments: 48,
      first_instalment_on: "2014-01-31",
      interest_method: "straight_line",
      actual_interest_by_ya: [],
    },
  });
  const amounts = [...Array.from({ length: 47 }, () => 2185), 2205];
  return { asset, ledger: instalments(asset.id, "2014-01", amounts) };
}
