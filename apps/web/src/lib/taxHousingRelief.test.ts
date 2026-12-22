import { describe, expect, it } from "vitest";
import {
  computeHousingRelief,
  housingInterestCap,
  spaDateEligible,
} from "./taxHousingRelief";

describe("housingInterestCap", () => {
  it("uses RM7,000 when the home costs RM500,000 or less", () => {
    expect(housingInterestCap(500000)).toBe(7000);
    expect(housingInterestCap(320000)).toBe(7000);
  });

  it("uses RM5,000 when the home costs more than RM500,000 up to RM750,000", () => {
    expect(housingInterestCap(500000.01)).toBe(5000);
    expect(housingInterestCap(750000)).toBe(5000);
  });

  it("gives no cap when the price is missing or above RM750,000", () => {
    expect(housingInterestCap(0)).toBe(0);
    expect(housingInterestCap(750000.01)).toBe(0);
  });
});

describe("spaDateEligible", () => {
  it("accepts SPA dates from 1 January 2025 to 31 December 2027", () => {
    expect(spaDateEligible("2025-01-01")).toBe(true);
    expect(spaDateEligible("2026-06-15")).toBe(true);
    expect(spaDateEligible("2027-12-31")).toBe(true);
  });

  it("rejects dates outside that window or invalid dates", () => {
    expect(spaDateEligible("2024-12-31")).toBe(false);
    expect(spaDateEligible("2028-01-01")).toBe(false);
    expect(spaDateEligible("")).toBe(false);
    expect(spaDateEligible("15/06/2026")).toBe(false);
  });
});

describe("computeHousingRelief", () => {
  it("claims interest up to the cap when every condition is met", () => {
    const result = computeHousingRelief({
      firstHome: true,
      spaEligible: true,
      firstThreeYas: true,
      propertyPrice: 480000,
      interestPaid: 9200,
    });
    expect(result.eligible).toBe(true);
    expect(result.cap).toBe(7000);
    expect(result.claimed).toBe(7000);
    expect(result.unusedInterest).toBe(2200);
    expect(result.blockers).toEqual([]);
  });

  it("claims nothing and explains missing conditions", () => {
    const result = computeHousingRelief({
      firstHome: false,
      spaEligible: true,
      firstThreeYas: true,
      propertyPrice: 600000,
      interestPaid: 4000,
    });
    expect(result.eligible).toBe(false);
    expect(result.claimed).toBe(0);
    expect(result.blockers).toContain("This relief is only for a first home.");
  });
});
