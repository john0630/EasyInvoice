import { describe, expect, it } from "vitest";
import { emptyTaxProfile, emptyTaxYear } from "./taxProfileDefaults";
import { buildTaxPack } from "./taxPack";
import { buildSummaryBreakdown, type BreakdownRow } from "./taxSummaryBreakdown";
import type { TaxLedgerLine, TaxState } from "./taxStorage";

function line(
  overrides: Pick<TaxLedgerLine, "id" | "kind" | "amount" | "description">,
): TaxLedgerLine {
  return {
    ya: 2026,
    date: "2026-06-01",
    tax_treatment: "taxable",
    source: "manual",
    ...overrides,
  };
}

function formBState(unabsorbed = 0): TaxState {
  const profile = emptyTaxProfile();
  profile.full_name = "Amina";
  const year = emptyTaxYear();
  year.has_business = true;
  year.unabsorbed_ca_brought_forward = unabsorbed;
  return {
    profile,
    years: [year],
    ledger: [
      line({ id: "i1", kind: "business_income", amount: 12000, description: "INV-1" }),
      line({ id: "i2", kind: "business_income", amount: 8000, description: "INV-2" }),
      line({ id: "e1", kind: "business_expense", amount: 5000, description: "Supplies" }),
    ],
    vault: [],
    books: [],
    assets: [],
    usageProfiles: [],
  };
}

function rows(state: TaxState): Record<string, BreakdownRow> {
  const summary = buildTaxPack(state).summary;
  if (!summary) throw new Error("expected a summary");
  return Object.fromEntries(
    buildSummaryBreakdown(summary).map((row) => [row.key, row]),
  );
}

describe("buildSummaryBreakdown", () => {
  it("splits business income into expenses, adjusted income, capital allowance, and profit", () => {
    const byKey = rows(formBState());
    expect(Object.keys(byKey)).toEqual([
      "business_income",
      "business_expenses",
      "adjusted_income",
      "capital_allowance",
      "business_profit",
      "aggregate_income",
      "reliefs",
      "chargeable_income",
      "progressive_tax",
      "rebate",
      "tax_for_year",
      "balance",
    ]);
    expect(byKey.business_income!.amount).toBe(20000);
    expect(byKey.business_income!.explanation[0]).toContain("2 business income lines");
    expect(byKey.business_expenses!.amount).toBe(-5000);
    expect(byKey.business_expenses!.explanation[0]).toContain(
      "1 business expense line totalling RM5,000",
    );
    expect(byKey.adjusted_income!.explanation[0]).toBe(
      "RM20,000 income − RM5,000 expenses = RM15,000.",
    );
    expect(byKey.capital_allowance!.explanation).toContain(
      "There is no capital allowance for this year.",
    );
    expect(byKey.business_profit!.amount).toBe(15000);
  });

  it("explains capital allowance capped at adjusted income with the rest carried forward", () => {
    const byKey = rows(formBState(20000));
    const text = byKey.capital_allowance!.explanation.join(" ");
    expect(byKey.capital_allowance!.amount).toBe(-15000);
    expect(text).toContain("RM20,000 is available");
    expect(text).toContain("RM15,000 of the RM20,000 available is used");
    expect(text).toContain("unused RM5,000 is carried forward to YA 2027");
    expect(byKey.business_profit!.amount).toBe(0);
  });

  it("lists claimed reliefs and the band-by-band tax", () => {
    const byKey = rows(formBState());
    expect(byKey.reliefs!.explanation).toContain("• Individual: RM9,000");
    expect(byKey.chargeable_income!.explanation[0]).toBe(
      "RM15,000 aggregate income − RM9,000 reliefs = RM6,000.",
    );
    expect(byKey.progressive_tax!.explanation).toEqual([
      "Chargeable income is split into bands, and each band is taxed at its own rate:",
      "• RM5,000 at 0% = RM0",
      "• RM1,000 at 1% = RM10",
      "Total: RM10.",
    ]);
  });

  it("caps the rebate at the tax charged", () => {
    const byKey = rows(formBState());
    expect(byKey.rebate!.amount).toBe(-10);
    expect(byKey.rebate!.explanation[1]).toContain("cannot exceed the tax charged");
    expect(byKey.tax_for_year!.amount).toBe(0);
  });
});
