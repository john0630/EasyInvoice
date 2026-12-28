import { describe, expect, it } from "vitest";
import {
  capitalAllowanceForYear,
  qualifyingRatio,
  smallValueAssetIds,
} from "./capitalAllowance";
import { makeAsset, makeProfile, publicRuling6of2015Example4 } from "./fixtures";

describe("Public Ruling 6/2015 Example 4", () => {
  const { asset, ledger } = publicRuling6of2015Example4();
  const context = { ledger, profiles: [] };

  it.each([
    [2014, 38820, 7764, 7764, 23292],
    [2015, 23820, 4764, 12528, 29820],
    [2016, 23820, 4764, 17292, 31584],
    [2017, 23840, 4768, 22060, 28596],
    [2018, 0, 0, 22060, 6536],
    [2019, 0, 0, 6536, 0],
  ])("YA %i matches the ruling", (ya, qc, ia, aa, residual) => {
    const result = capitalAllowanceForYear(asset, ya, context)!;
    expect(result.qualifying_cost_this_year).toBe(qc);
    expect(result.ia).toBe(ia);
    expect(result.aa).toBe(aa);
    expect(result.residual_carried_forward).toBe(residual);
    expect(result.claimable).toBe(ia + aa);
  });

  it("claims only the deposit when no instalments are recorded", () => {
    const result = capitalAllowanceForYear(asset, 2014, { ledger: [], profiles: [] })!;
    expect(result.qualifying_cost_this_year).toBe(15000);
  });
});

describe("non-commercial vehicle cap (ACCA example)", () => {
  const car = makeAsset({
    id: "car",
    asset_class: "motor_vehicle",
    acquired_on: "2014-05-01",
    cost: 140000,
    vehicle: { commercial_licensed: false, condition: "new", registration_no: "" },
  });

  it("caps a new car costing RM150,000 or less at RM100,000", () => {
    const result = capitalAllowanceForYear(car, 2014, { ledger: [], profiles: [] })!;
    expect(result.qualifying_cost_this_year).toBe(100000);
    expect(result.ia).toBe(20000);
    expect(result.aa).toBe(20000);
  });

  it("caps a used car at RM50,000", () => {
    const used = makeAsset({
      ...car,
      vehicle: { commercial_licensed: false, condition: "used", registration_no: "" },
    });
    expect(qualifyingRatio(used)).toBeCloseTo(50000 / 140000);
  });

  it("caps a new car above RM150,000 at RM50,000", () => {
    const dear = makeAsset({ ...car, cost: 200000 });
    expect(qualifyingRatio(dear)).toBe(0.25);
  });

  it("scales the disposal value and limits the balancing charge to allowances made", () => {
    const sold = makeAsset({
      ...car,
      disposal: { date: "2021-04-30", proceeds: 20000, kind: "sold" },
    });
    const result = capitalAllowanceForYear(sold, 2021, { ledger: [], profiles: [] })!;
    expect(result.disposal_value).toBeCloseTo(14285.71, 2);
    expect(result.balancing_charge).toBeCloseTo(14285.71, 2);
    expect(result.ia + result.aa).toBe(0);
    expect(capitalAllowanceForYear(sold, 2022, { ledger: [], profiles: [] })).toBeNull();
  });
});

describe("business share", () => {
  const car = makeAsset({
    id: "car",
    asset_class: "motor_vehicle",
    acquired_on: "2026-03-01",
    cost: 80000,
    vehicle: { commercial_licensed: false, condition: "new", registration_no: "" },
  });

  it("scales the claim but not the residual expenditure", () => {
    const result = capitalAllowanceForYear(car, 2026, {
      ledger: [],
      profiles: [makeProfile("car", [{ ya: 2026, pct: 70 }])],
    })!;
    expect(result.allowance_total).toBe(32000);
    expect(result.claimable).toBe(22400);
    expect(result.residual_carried_forward).toBe(48000);
    expect(result.business_pct_confirmed).toBe(true);
  });

  it("uses an earlier year's share and flags it as unconfirmed", () => {
    const result = capitalAllowanceForYear(car, 2027, {
      ledger: [],
      profiles: [makeProfile("car", [{ ya: 2026, pct: 60 }])],
    })!;
    expect(result.business_pct).toBe(60);
    expect(result.business_pct_confirmed).toBe(false);
    expect(result.warnings.join(" ")).toContain("not confirmed");
  });

  it("warns when an asset is disposed of within two years", () => {
    const sold = makeAsset({
      ...car,
      disposal: { date: "2027-06-01", proceeds: 60000, kind: "sold" },
    });
    const result = capitalAllowanceForYear(sold, 2027, { ledger: [], profiles: [] })!;
    expect(result.warnings.join(" ")).toContain("paragraph 71");
  });
});

describe("small value assets", () => {
  it("claims 100% and fills the RM20,000 cap in purchase order", () => {
    const assets = Array.from({ length: 14 }, (_, index) =>
      makeAsset({
        id: `sva-${String(index).padStart(2, "0")}`,
        acquired_on: `2026-02-${String(index + 1).padStart(2, "0")}`,
        cost: 1500,
        small_value_claim: true,
      }),
    );
    const ids = smallValueAssetIds(assets);
    expect(ids.size).toBe(13);
    expect(ids.has("sva-13")).toBe(false);
    const claimed = capitalAllowanceForYear(assets[0], 2026, {
      ledger: [],
      profiles: [],
      smallValueApplies: true,
    })!;
    expect(claimed.small_value).toBe(1500);
    expect(claimed.residual_carried_forward).toBe(0);
    const reverted = capitalAllowanceForYear(assets[13], 2026, {
      ledger: [],
      profiles: [],
      smallValueApplies: false,
    })!;
    expect(reverted.small_value).toBe(0);
    expect(reverted.ia).toBe(300);
    expect(reverted.warnings.join(" ")).toContain("cap");
  });

  it("charges back the disposal value, limited to the allowance given", () => {
    const asset = makeAsset({
      cost: 1000,
      small_value_claim: true,
      disposal: { date: "2027-05-01", proceeds: 800, kind: "sold" },
    });
    const result = capitalAllowanceForYear(asset, 2027, { ledger: [], profiles: [] })!;
    expect(result.balancing_charge).toBe(800);
  });
});

describe("opening position", () => {
  it("continues from the residual brought in", () => {
    const asset = makeAsset({
      asset_class: "motor_vehicle",
      acquired_on: "2024-06-01",
      cost: 100000,
      vehicle: { commercial_licensed: false, condition: "new", registration_no: "" },
      opening_position: {
        first_ya: 2026,
        qualifying_cost_to_date: 100000,
        allowances_claimed_to_date: 60000,
        residual_expenditure: 40000,
        accumulated_depreciation: 30000,
        hp_principal_outstanding: 0,
      },
    });
    const result = capitalAllowanceForYear(asset, 2026, { ledger: [], profiles: [] })!;
    expect(result.qualifying_cost_this_year).toBe(0);
    expect(result.aa).toBe(20000);
    expect(result.residual_carried_forward).toBe(20000);
  });

  it("refuses assets that cannot be claimed", () => {
    const asset = makeAsset({ ownership: "sdn_bhd" });
    expect(capitalAllowanceForYear(asset, 2026, { ledger: [], profiles: [] })).toBeNull();
  });
});
