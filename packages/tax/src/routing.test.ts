import { describe, expect, it } from "vitest";
import { resolveTaxForm } from "./routing";

describe("resolveTaxForm", () => {
  it("returns BE for employment only", () => {
    expect(
      resolveTaxForm({
        has_employment: true,
        has_business: false,
        has_other_income: false,
      }),
    ).toBe("BE");
  });

  it("returns B for business only", () => {
    expect(
      resolveTaxForm({
        has_employment: false,
        has_business: true,
        has_other_income: false,
      }),
    ).toBe("B");
  });

  it("returns B for employment plus business", () => {
    expect(
      resolveTaxForm({
        has_employment: true,
        has_business: true,
        has_other_income: true,
      }),
    ).toBe("B");
  });

  it("returns BE for other income without business", () => {
    expect(
      resolveTaxForm({
        has_employment: false,
        has_business: false,
        has_other_income: true,
      }),
    ).toBe("BE");
  });
});
