import { describe, expect, it } from "vitest";
import { depreciationForYear } from "./depreciation";
import { makeAsset, makeProfile, publicRuling6of2015Example4 } from "./fixtures";
import { expectedInstalments, hirePurchaseForYear } from "./hirePurchase";
import { odometerBusinessPct, splitLine } from "./usage";
import { validateAsset, validateUsageYear } from "./validation";

describe("depreciationForYear", () => {
  const asset = makeAsset({ cost: 60000, acquired_on: "2026-07-15" });

  it("charges months owned in the purchase year", () => {
    const result = depreciationForYear(asset, 2026)!;
    expect(result.additions).toBe(60000);
    expect(result.charge).toBe(6000);
    expect(result.closing_nbv).toBe(54000);
  });

  it("charges a full year afterwards", () => {
    expect(depreciationForYear(asset, 2027)!.charge).toBe(12000);
  });

  it("stops at disposal and reports the loss", () => {
    const sold = makeAsset({
      ...asset,
      disposal: { date: "2027-04-10", proceeds: 50000, kind: "sold" },
    });
    const result = depreciationForYear(sold, 2027)!;
    expect(result.charge).toBe(3000);
    expect(result.disposal_loss).toBe(1000);
    expect(result.closing_cost).toBe(0);
    expect(result.closing_nbv).toBe(0);
    expect(depreciationForYear(sold, 2028)).toBeNull();
  });

  it("never depreciates below zero", () => {
    expect(depreciationForYear(asset, 2032)!.closing_nbv).toBe(0);
    expect(depreciationForYear(asset, 2032)!.charge).toBe(0);
  });
});

describe("hirePurchaseForYear", () => {
  const { asset, ledger } = publicRuling6of2015Example4();

  it("splits instalments into principal and interest", () => {
    const result = hirePurchaseForYear(asset, ledger, 2014)!;
    expect(result.principal_paid).toBe(23820);
    expect(result.interest).toBe(2400);
    expect(result.drawn).toBe(95300);
    expect(result.closing_liability).toBe(71480);
    expect(result.mismatch).toBe(false);
  });

  it("clears the liability with the last instalment", () => {
    const result = hirePurchaseForYear(asset, ledger, 2017)!;
    expect(result.opening_liability).toBe(23840);
    expect(result.closing_liability).toBe(0);
    expect(result.due_within_12_months).toBe(0);
  });

  it("flags missing instalments", () => {
    const result = hirePurchaseForYear(asset, ledger.slice(0, 10), 2014)!;
    expect(result.instalments_expected).toBe(12);
    expect(result.instalments_recorded).toBe(10);
    expect(result.mismatch).toBe(true);
  });

  it("counts expected instalments across years", () => {
    if (asset.financing.type === "cash") throw new Error("fixture");
    expect(expectedInstalments(asset.financing, 2017)).toBe(12);
    expect(expectedInstalments(asset.financing, 2018)).toBe(0);
  });
});

describe("usage", () => {
  it("derives the share from odometer readings", () => {
    expect(
      odometerBusinessPct({
        ya: 2026,
        method: "odometer",
        business_pct: 0,
        odometer_start: 10000,
        odometer_end: 30000,
        business_km: 14000,
        basis_note: "",
        vault_file_id: null,
      }),
    ).toBe(70);
  });

  it("splits a linked line into business and private shares", () => {
    const split = splitLine(
      {
        id: "l1",
        ya: 2026,
        date: "2026-03-01",
        amount: 300,
        kind: "business_expense",
        expense_head: "motor_vehicle_expenses",
        usage_profile_id: "profile-1",
      },
      [makeProfile(null, [{ ya: 2026, pct: 70 }])],
    );
    expect(split.business_amount).toBe(210);
    expect(split.private_amount).toBe(90);
  });

  it("lets an override win and flags unlinked mixed-use lines", () => {
    const base = {
      id: "l1",
      ya: 2026,
      date: "2026-03-01",
      amount: 50,
      kind: "business_expense",
      expense_head: "motor_vehicle_expenses",
    };
    expect(splitLine({ ...base, business_pct_override: 100 }, []).business_amount).toBe(50);
    expect(splitLine(base, []).confirmed).toBe(false);
  });

  it("links an unlinked mixed-use line to the only matching profile", () => {
    const car = { ...makeProfile("car", [{ ya: 2026, pct: 60 }], "car-use"), kind: "vehicle" as const };
    const phone = { ...makeProfile(null, [{ ya: 2026, pct: 40 }], "phone"), kind: "phone" as const };
    const petrol = {
      id: "l1",
      ya: 2026,
      date: "2026-03-01",
      amount: 100,
      kind: "business_expense",
      expense_head: "motor_vehicle_expenses",
    };
    expect(splitLine(petrol, [car, phone])).toMatchObject({ business_amount: 60, profile_id: "car-use" });
    expect(
      splitLine({ ...petrol, expense_head: "telephone_and_internet" }, [car, phone]),
    ).toMatchObject({ business_amount: 40, profile_id: "phone" });
    const secondCar = { ...car, id: "car-2", asset_id: "car-2" };
    expect(splitLine(petrol, [car, secondCar])).toMatchObject({ business_amount: 100, confirmed: false });
    expect(splitLine({ ...petrol, expense_head: "rent" }, [car])).toMatchObject({ business_amount: 100, confirmed: true });
  });
});

describe("validation", () => {
  it("refuses assets that cannot be claimed and inconsistent finance", () => {
    const errors = validateAsset(
      makeAsset({
        ownership: "spouse_or_family",
        financing: {
          type: "hire_purchase",
          deposit: 1000,
          amount_financed: 5000,
          total_interest: 500,
          instalments: 12,
          first_instalment_on: "2026-02-01",
          interest_method: "straight_line",
          actual_interest_by_ya: [],
        },
        small_value_claim: true,
      }),
    );
    expect(errors.join(" ")).toContain("spouse");
    expect(errors.join(" ")).toContain("Deposit plus amount financed");
    expect(errors.join(" ")).toContain("Small value");
  });

  it("refuses business km above the distance driven", () => {
    expect(
      validateUsageYear({
        ya: 2026,
        method: "odometer",
        business_pct: 0,
        odometer_start: 100,
        odometer_end: 200,
        business_km: 150,
        basis_note: "",
        vault_file_id: null,
      }),
    ).toContain("Business kilometres cannot exceed the distance driven.");
  });
});
