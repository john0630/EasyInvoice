import { describe, expect, it } from "vitest";
import {
  capitalAllowanceForYear,
  depreciationForYear,
  hirePurchaseForYear,
  type EngineLedgerLine,
} from "@easy-invoice/tax";
import {
  assetFromAnswers,
  assistantPreview,
  emptyAssistantAnswers,
  instalmentDatesForYear,
  instalmentLedgerLines,
  suggestedOpeningPosition,
  type AssetAssistantAnswers,
} from "./taxAssetAssistant";
import type { TaxLedgerLine } from "./taxStorage";

const emptyState = { assets: [], usageProfiles: [], ledger: [] as TaxLedgerLine[] };

function carAnswers(overrides: Partial<AssetAssistantAnswers> = {}): AssetAssistantAnswers {
  return {
    ...emptyAssistantAnswers(2026),
    name: "Honda City",
    asset_class: "motor_vehicle",
    acquired_on: "2026-03-01",
    cost: 120000,
    paid_from: "personal",
    financing_type: "hire_purchase",
    deposit: 12000,
    total_interest: 9600,
    instalments: 48,
    first_instalment_on: "2026-04-01",
    mixed_use: true,
    business_pct: 70,
    useful_life_years: 5,
    ...overrides,
  };
}

describe("assetFromAnswers", () => {
  it("derives the amount financed from cost minus deposit", () => {
    const asset = assetFromAnswers(carAnswers(), "car");
    expect(asset.financing).toMatchObject({ type: "hire_purchase", deposit: 12000, amount_financed: 108000 });
    expect(asset.vehicle).toEqual({ commercial_licensed: false, condition: "new", registration_no: "" });
  });

  it("drops a small value claim on a financed asset", () => {
    const asset = assetFromAnswers(carAnswers({ small_value_claim: true }), "car");
    expect(asset.small_value_claim).toBe(false);
  });
});

describe("instalment schedule", () => {
  it("lists the instalments due in the year up to a date", () => {
    const asset = assetFromAnswers(carAnswers({ first_instalment_on: "2026-04-15" }), "car");
    expect(instalmentDatesForYear(asset, 2026, "2026-12-31")).toHaveLength(9);
    expect(instalmentDatesForYear(asset, 2026, "2026-06-30")).toEqual([
      "2026-04-15",
      "2026-05-15",
      "2026-06-15",
    ]);
    expect(instalmentDatesForYear(asset, 2027, "2027-12-31")).toHaveLength(12);
  });

  it("clamps the day to the end of shorter months", () => {
    const asset = assetFromAnswers(carAnswers({ first_instalment_on: "2026-01-31" }), "car");
    expect(instalmentDatesForYear(asset, 2026, "2026-12-31")[1]).toBe("2026-02-28");
  });

  it("skips months that already have an instalment recorded", () => {
    const asset = assetFromAnswers(carAnswers(), "car");
    const existing: TaxLedgerLine = {
      id: "manual",
      ya: 2026,
      date: "2026-04-03",
      description: "April",
      amount: 2450,
      kind: "hp_instalment",
      tax_treatment: "taxable",
      source: "manual",
      asset_id: "car",
    };
    const lines = instalmentLedgerLines(asset, 2026, "2026-12-31", [existing]);
    expect(lines).toHaveLength(8);
    expect(lines[0]).toMatchObject({ date: "2026-05-01", amount: 2450, kind: "hp_instalment", asset_id: "car" });
  });
});

describe("suggestedOpeningPosition", () => {
  it("returns nothing for an asset bought in the year", () => {
    expect(suggestedOpeningPosition(assetFromAnswers(carAnswers(), "car"), 2026)).toBeNull();
  });

  it("gives the same current-year figures as tracking from purchase for a cash asset", () => {
    const asset = assetFromAnswers(
      {
        ...emptyAssistantAnswers(2026),
        name: "Laptop",
        asset_class: "ict",
        acquired_on: "2024-07-01",
        cost: 6000,
        useful_life_years: 3,
      },
      "laptop",
    );
    const opening = suggestedOpeningPosition(asset, 2026)!;
    const withOpening = { ...asset, opening_position: opening };
    const ctx = { ledger: [], profiles: [] };
    expect(capitalAllowanceForYear(withOpening, 2026, ctx)).toEqual(
      capitalAllowanceForYear(asset, 2026, ctx),
    );
    expect(depreciationForYear(withOpening, 2026)?.closing_nbv).toBe(
      depreciationForYear(asset, 2026)?.closing_nbv,
    );
  });

  it("gives the same current-year figures as full tracking for a car on hire purchase", () => {
    const asset = assetFromAnswers(
      carAnswers({ acquired_on: "2024-03-01", first_instalment_on: "2024-04-01" }),
      "car",
    );
    const fullLedger: EngineLedgerLine[] = [];
    for (const ya of [2024, 2025, 2026]) {
      for (const date of instalmentDatesForYear(asset, ya, `${ya}-12-31`)) {
        fullLedger.push({ id: date, ya, date, amount: 2450, kind: "hp_instalment", asset_id: "car" });
      }
    }
    const thisYear = fullLedger.filter((line) => line.ya === 2026);
    const opening = suggestedOpeningPosition(asset, 2026)!;
    expect(opening.hp_principal_outstanding).toBe(108000 - 21 * 2250);
    const withOpening = { ...asset, opening_position: opening };
    const full = capitalAllowanceForYear(asset, 2026, { ledger: fullLedger, profiles: [] });
    const resumed = capitalAllowanceForYear(withOpening, 2026, { ledger: thisYear, profiles: [] });
    expect(resumed?.claimable).toBe(full?.claimable);
    expect(resumed?.residual_carried_forward).toBe(full?.residual_carried_forward);
    expect(hirePurchaseForYear(withOpening, thisYear, 2026)?.closing_liability).toBe(
      hirePurchaseForYear(asset, fullLedger, 2026)?.closing_liability,
    );
  });
});

describe("assistantPreview", () => {
  it("blocks an asset in a spouse's name", () => {
    const preview = assistantPreview(carAnswers({ ownership: "spouse_or_family" }), emptyState, 2026);
    expect(preview.errors.some((message) => message.includes("spouse"))).toBe(true);
    expect(preview.capitalAllowance).toBe(0);
  });

  it("previews capital allowance for a capped car on hire purchase at 70% business use", () => {
    const preview = assistantPreview(carAnswers(), emptyState, 2026);
    expect(preview.errors).toEqual([]);
    expect(preview.qualifyingCap).toBe(100000);
    expect(preview.capitalAllowance).toBe(7525);
    expect(preview.hpInterestBusiness).toBe(1260);
    expect(preview.hpClosingLiability).toBe(87750);
    expect(preview.guidance.some((message) => message.includes("capped at RM100,000"))).toBe(true);
    expect(preview.guidance.some((message) => message.includes("mileage log"))).toBe(true);
  });

  it("asks for opening figures for a financed asset bought before the year", () => {
    const preview = assistantPreview(
      carAnswers({ acquired_on: "2024-03-01", first_instalment_on: "2024-04-01" }),
      emptyState,
      2026,
    );
    expect(preview.errors.some((message) => message.includes("opening figures"))).toBe(true);
  });

  it("suggests the small value claim for a cheap cash asset", () => {
    const preview = assistantPreview(
      { ...emptyAssistantAnswers(2026), name: "Printer", cost: 1500 },
      emptyState,
      2026,
    );
    expect(preview.guidance.some((message) => message.includes("small value"))).toBe(true);
  });
});
