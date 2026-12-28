import { describe, expect, it } from "vitest";
import { businessAdjustment, marginalTaxRate } from "../computation";
import { instalments, makeAsset, makeProfile } from "./fixtures";
import { findMissedClaims, type MissedClaimInput, type MissedClaimLedgerLine } from "./missedClaims";

function input(overrides: Partial<MissedClaimInput> = {}): MissedClaimInput {
  return {
    ya: 2026,
    form: "B",
    assets: [],
    profiles: [],
    ledger: [],
    marginal_rate: 0.11,
    capital_allowance_manual_override: 0,
    unabsorbed_ca_brought_forward: 0,
    prior_year_unabsorbed_ca: null,
    lifestyle_relief_room: 2500,
    has_employment: false,
    ...overrides,
  };
}

function line(overrides: Partial<MissedClaimLedgerLine>): MissedClaimLedgerLine {
  return {
    id: "line-1",
    ya: 2026,
    date: "2026-03-01",
    amount: 100,
    kind: "business_expense",
    expense_head: "office_expenses",
    description: "Stationery",
    ...overrides,
  };
}

function checks(result: ReturnType<typeof findMissedClaims>) {
  return result.findings.map((finding) => finding.check);
}

const car = makeAsset({
  id: "car",
  name: "Honda City",
  asset_class: "motor_vehicle",
  cost: 90000,
  vehicle: { commercial_licensed: false, condition: "new", registration_no: "VAA1234" },
});

describe("marginalTaxRate and businessAdjustment", () => {
  it("returns the rate on the next ringgit", () => {
    expect(marginalTaxRate(0)).toBe(0);
    expect(marginalTaxRate(5000)).toBe(0.01);
    expect(marginalTaxRate(60000)).toBe(0.11);
    expect(marginalTaxRate(3_000_000)).toBe(0.3);
  });

  it("limits capital allowance to adjusted income and carries the rest forward", () => {
    expect(
      businessAdjustment({
        business_income: 10000,
        business_expenses: 8000,
        capital_allowance: 3000,
        unabsorbed_ca_brought_forward: 500,
      }),
    ).toEqual({ adjusted_income: 2000, ca_available: 3500, ca_used: 2000, unabsorbed_ca_carried_forward: 1500 });
  });
});

describe("findMissedClaims", () => {
  it("is silent for a clean file", () => {
    const result = findMissedClaims(input({ ledger: [line({})] }));
    expect(result).toEqual({ findings: [], blocking: 0, warnings: 0, estimated_total: 0 });
  });

  it("blocks an unlinked capital purchase and estimates the missed allowance", () => {
    const result = findMissedClaims(
      input({
        ledger: [
          line({ id: "cap", kind: "capital_purchase", expense_head: "capital_purchase", amount: 10000, description: "Printer" }),
          line({ id: "linked", kind: "capital_purchase", expense_head: "capital_purchase", amount: 5000 }),
        ],
        assets: [makeAsset({ id: "a", source_ledger_line_id: "linked" })],
      }),
    );
    const unlinked = result.findings.filter((finding) => finding.check === "unlinked_capital_purchase");
    expect(unlinked).toHaveLength(1);
    expect(unlinked[0]).toMatchObject({ severity: "blocking", target_id: "cap", estimated_tax_effect: 330 });
    expect(result.blocking).toBe(1);
  });

  it("blocks assets that cannot be claimed and financed assets with missing terms", () => {
    const result = findMissedClaims(
      input({
        assets: [
          makeAsset({ id: "spouse", ownership: "spouse_or_family" }),
          makeAsset({
            id: "hp",
            financing: {
              type: "hire_purchase",
              deposit: 1000,
              amount_financed: 9000,
              total_interest: 500,
              instalments: 0,
              first_instalment_on: "",
              interest_method: "straight_line",
              actual_interest_by_ya: [],
            },
          }),
        ],
      }),
    );
    expect(checks(result)).toEqual(
      expect.arrayContaining(["ownership_not_claimable", "financing_terms_missing"]),
    );
    expect(result.blocking).toBe(2);
  });

  it("warns when a prior-year asset has a 0% share this year, and when the share is unconfirmed", () => {
    const older = makeAsset({ id: "older", acquired_on: "2025-02-01" });
    const zero = findMissedClaims(
      input({ assets: [older], profiles: [makeProfile("older", [{ ya: 2025, pct: 80 }, { ya: 2026, pct: 0 }])] }),
    );
    const finding = zero.findings.find((item) => item.check === "share_missing_for_asset");
    expect(finding?.estimated_tax_effect).toBeGreaterThan(0);

    const unconfirmed = findMissedClaims(
      input({ assets: [older], profiles: [makeProfile("older", [{ ya: 2025, pct: 80 }])] }),
    );
    expect(unconfirmed.findings.find((item) => item.check === "share_missing_for_asset")?.message).toContain(
      "last year's business share (80%)",
    );
  });

  it("warns about a vehicle with no running costs and stays silent once petrol is recorded", () => {
    const profiles = [makeProfile("car", [{ ya: 2026, pct: 70 }])];
    profiles[0].years[0].vault_file_id = "log";
    const without = findMissedClaims(input({ assets: [car], profiles }));
    expect(checks(without)).toContain("vehicle_running_costs_missing");

    const withPetrol = findMissedClaims(
      input({
        assets: [car],
        profiles,
        ledger: [line({ expense_head: "motor_vehicle_expenses", description: "Petrol" })],
      }),
    );
    expect(checks(withPetrol)).not.toContain("vehicle_running_costs_missing");
  });

  it("warns about missing hire-purchase instalments with interest and allowance at stake", () => {
    const hpCar = makeAsset({
      ...car,
      financing: {
        type: "hire_purchase",
        deposit: 10000,
        amount_financed: 80000,
        total_interest: 12000,
        instalments: 60,
        first_instalment_on: "2026-01-31",
        interest_method: "straight_line",
        actual_interest_by_ya: [],
      },
    });
    const result = findMissedClaims(
      input({
        assets: [hpCar],
        profiles: [makeProfile("car", [{ ya: 2026, pct: 100 }])],
        ledger: [
          ...instalments("car", "2026-01", Array.from({ length: 10 }, () => 1533.33)),
          line({ expense_head: "motor_vehicle_expenses" }),
        ],
      }),
    );
    const finding = result.findings.find((item) => item.check === "instalments_missing");
    expect(finding?.message).toContain("10 of 12");
    // 2 instalments x (interest 200 + principal 1333.33 x 40%) x 11%
    expect(finding?.estimated_tax_effect).toBeCloseTo(2 * (200 + 1333.33 * 0.4) * 0.11, 1);
  });

  it("warns about car and phone costs claimed in full without a profile", () => {
    const result = findMissedClaims(
      input({ ledger: [line({ expense_head: "motor_vehicle_expenses", amount: 300, description: "Petrol" })] }),
    );
    expect(result.findings.find((item) => item.check === "shared_cost_without_profile")?.message).toContain(
      "RM300.00",
    );
    const withProfile = findMissedClaims(
      input({
        profiles: [makeProfile(null, [{ ya: 2026, pct: 60 }])],
        ledger: [line({ expense_head: "motor_vehicle_expenses", amount: 300 })],
      }),
    );
    expect(checks(withProfile)).not.toContain("shared_cost_without_profile");
  });

  it("asks for a mileage log and flags a private car above 80%", () => {
    const noLog = findMissedClaims(input({ profiles: [makeProfile(null, [{ ya: 2026, pct: 60 }])] }));
    expect(checks(noLog)).toContain("share_needs_log");

    const profile = makeProfile("car", [{ ya: 2026, pct: 90 }]);
    profile.years[0].vault_file_id = "log";
    const high = findMissedClaims(input({ assets: [car], profiles: [profile] }));
    expect(high.findings.find((item) => item.check === "share_needs_log")?.message).toContain("90%");
  });

  it("suggests a small value claim when room remains", () => {
    const result = findMissedClaims(input({ assets: [makeAsset({ id: "cam", cost: 1500 })] }));
    const finding = result.findings.find((item) => item.check === "small_value_not_used");
    // Normal rates give 30% (450); a small value claim gives 1500.
    expect(finding?.estimated_tax_effect).toBeCloseTo((1500 - 450) * 0.11, 2);
    const claimed = findMissedClaims(
      input({ assets: [makeAsset({ id: "cam", cost: 1500, small_value_claim: true })] }),
    );
    expect(checks(claimed)).not.toContain("small_value_not_used");
  });

  it("flags unabsorbed allowance not brought forward", () => {
    const result = findMissedClaims(input({ prior_year_unabsorbed_ca: 4000, unabsorbed_ca_brought_forward: 1000 }));
    expect(result.findings[0]).toMatchObject({ check: "unabsorbed_ca_not_brought_forward", estimated_tax_effect: 330 });
    expect(checks(findMissedClaims(input({ prior_year_unabsorbed_ca: 4000, unabsorbed_ca_brought_forward: 4000 })))).toEqual([]);
  });

  it("flags fines, capital-looking expenses, and the manual override", () => {
    const result = findMissedClaims(
      input({
        capital_allowance_manual_override: 2000,
        ledger: [
          line({ id: "f", description: "Saman parking JPJ", amount: 150 }),
          line({ id: "f2", description: "Saman parking JPJ", amount: 150, non_deductible_reason: "fine" }),
          line({ id: "c", description: "Laptop", amount: 4500, expense_head: "office_expenses" }),
          line({ id: "stock", description: "Stock", amount: 4500, expense_head: "purchases" }),
        ],
      }),
    );
    expect(result.findings.map((item) => item.id)).toEqual([
      "fine_claimed:f",
      "expense_looks_capital:c",
      "manual_capital_allowance",
    ]);
  });

  it("suggests lifestyle relief for the private part of internet bills", () => {
    const profile = { ...makeProfile(null, [{ ya: 2026, pct: 60 }], "net"), kind: "internet" as const, name: "Home fibre" };
    const ledger = [line({ expense_head: "telephone_and_internet", amount: 1200, description: "Unifi" })];
    const result = findMissedClaims(input({ profiles: [profile], ledger }));
    const finding = result.findings.find((item) => item.check === "lifestyle_relief_private_share");
    expect(finding?.message).toContain("RM480.00");
    expect(finding?.estimated_tax_effect).toBeCloseTo(480 * 0.11, 2);
    expect(checks(findMissedClaims(input({ profiles: [profile], ledger, lifestyle_relief_room: 0 })))).not.toContain(
      "lifestyle_relief_private_share",
    );
  });

  it("explains commuting petrol and the travel allowance exemption on Form BE", () => {
    const result = findMissedClaims(
      input({
        form: "BE",
        has_employment: true,
        ledger: [line({ kind: "personal", expense_head: "", description: "Petrol Shell" })],
      }),
    );
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].message).toContain("RM6,000");
  });
});
