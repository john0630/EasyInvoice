import { describe, expect, it } from "vitest";
import {
  booksBalanceHint,
  buildWizardBooksLine,
  suggestedOpeningCapital,
  wizardBooksLineId,
} from "./taxBusinessBooksGuide";
import { emptyTaxBooks } from "./taxProfileDefaults";

describe("suggestedOpeningCapital", () => {
  it("equals opening assets minus opening payables", () => {
    expect(
      suggestedOpeningCapital({
        ...emptyTaxBooks(),
        opening_cash: 10000,
        opening_receivables: 2000,
        opening_assets: 3000,
        opening_payables: 1500,
      }),
    ).toBe(13500);
  });

  it("never returns a negative capital suggestion", () => {
    expect(
      suggestedOpeningCapital({
        ...emptyTaxBooks(),
        opening_payables: 500,
      }),
    ).toBe(0);
  });
});

describe("booksBalanceHint", () => {
  it("says the books balance when the difference is zero", () => {
    expect(booksBalanceHint(0)).toContain("balance");
  });

  it("explains a leftover difference in beginner language", () => {
    expect(booksBalanceHint(500)).toContain("RM500");
    expect(booksBalanceHint(-200)).toContain("RM200");
  });
});

describe("wizardBooksLineId", () => {
  it("builds stable wizard ids for capital purchases and drawings", () => {
    expect(wizardBooksLineId(2026, "capital_purchase")).toBe(
      "wizard-2026-capital-purchase",
    );
    expect(wizardBooksLineId(2026, "drawing")).toBe("wizard-2026-drawing");
  });
});

describe("buildWizardBooksLine", () => {
  it("keeps a claimed capital purchase claimed when the wizard amount is updated", () => {
    const existing = {
      id: wizardBooksLineId(2026, "capital_purchase"),
      ya: 2026,
      date: "2026-12-31",
      description: "Equipment and assets bought this year",
      amount: 1500,
      kind: "capital_purchase" as const,
      tax_treatment: "taxable" as const,
      source: "manual" as const,
      claimed: true,
      claimed_at: "2026-12-23T02:15:00.000Z",
    };

    expect(
      buildWizardBooksLine({
        ya: 2026,
        kind: "capital_purchase",
        amount: 1800,
        existing,
      }),
    ).toMatchObject({
      amount: 1800,
      claimed: true,
      claimed_at: "2026-12-23T02:15:00.000Z",
    });
  });
});
