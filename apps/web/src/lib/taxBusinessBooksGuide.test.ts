import { describe, expect, it } from "vitest";
import {
  booksBalanceHint,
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
