import { YA2026_RELIEF_CAPS } from "@easy-invoice/tax";

export const HOUSING_SPA_START = "2025-01-01";
export const HOUSING_SPA_END = "2027-12-31";

export type HousingReliefInput = {
  firstHome: boolean;
  spaEligible: boolean;
  firstThreeYas: boolean;
  propertyPrice: number;
  interestPaid: number;
};

export type HousingReliefResult = {
  eligible: boolean;
  cap: number;
  claimed: number;
  unusedInterest: number;
  blockers: string[];
};

export function housingInterestCap(price: number): number {
  if (price > 0 && price <= 500000) return YA2026_RELIEF_CAPS.housing_loan_low;
  if (price > 500000 && price <= 750000) return YA2026_RELIEF_CAPS.housing_loan_mid;
  return 0;
}

export function spaDateEligible(isoDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  return isoDate >= HOUSING_SPA_START && isoDate <= HOUSING_SPA_END;
}

export function computeHousingRelief(
  input: HousingReliefInput,
): HousingReliefResult {
  const blockers: string[] = [];
  if (!input.firstHome) blockers.push("This relief is only for a first home.");
  if (!input.spaEligible) {
    blockers.push("The SPA date must be from 1 January 2025 to 31 December 2027.");
  }
  if (!input.firstThreeYas) {
    blockers.push("This must be one of the first 3 consecutive years of assessment.");
  }
  const cap = housingInterestCap(input.propertyPrice);
  if (input.propertyPrice <= 0) {
    blockers.push("Enter the home purchase price from the SPA.");
  } else if (cap <= 0) {
    blockers.push("Homes above RM750,000 do not qualify for this interest relief.");
  }
  if (input.interestPaid <= 0) {
    blockers.push("Enter the housing loan interest paid this year.");
  }

  const eligible =
    input.firstHome &&
    input.spaEligible &&
    input.firstThreeYas &&
    cap > 0;
  const claimed = eligible
    ? Math.min(Math.max(input.interestPaid, 0), cap)
    : 0;

  return {
    eligible,
    cap,
    claimed,
    unusedInterest: Math.max(input.interestPaid - claimed, 0),
    blockers,
  };
}
