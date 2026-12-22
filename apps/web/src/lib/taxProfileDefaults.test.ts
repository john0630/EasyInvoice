import { describe, expect, it } from "vitest";
import { computeReliefs } from "@easy-invoice/tax";
import {
  ageOnYaEnd,
  emptyTaxProfile,
  toReliefProfile,
  wizardReliefLineId,
  wizardReliefSpendFromLedger,
  combinedReliefSpend,
  buildWizardReliefLine,
  dependentsMissingDateOfBirth,
} from "./taxProfileDefaults";
import type { TaxLedgerLine } from "./taxStorage";

describe("ageOnYaEnd", () => {
  it("returns null when the date of birth is empty", () => {
    expect(ageOnYaEnd("", 2026)).toBeNull();
  });

  it("returns null when the date of birth is invalid", () => {
    expect(ageOnYaEnd("not-a-date", 2026)).toBeNull();
  });

  it("returns age on 31 December of the YA", () => {
    expect(ageOnYaEnd("2016-06-01", 2026)).toBe(10);
    expect(ageOnYaEnd("2008-12-31", 2026)).toBe(18);
  });
});

describe("toReliefProfile", () => {
  it("lists dependents that are missing a valid date of birth", () => {
    const profile = emptyTaxProfile();
    profile.dependents = [
      {
        name: "No DOB",
        relationship: "child",
        date_of_birth: "",
        unmarried: true,
        studying: false,
        study_level: "none",
        disabled: false,
      },
    ];
    expect(dependentsMissingDateOfBirth(profile.dependents, 2026)).toHaveLength(1);
  });

  it("skips dependents with no valid date of birth so they do not grant child relief", () => {
    const profile = emptyTaxProfile();
    profile.dependents = [
      {
        name: "No DOB",
        relationship: "child",
        date_of_birth: "",
        unmarried: true,
        studying: false,
        study_level: "none",
        disabled: false,
      },
    ];
    const reliefProfile = toReliefProfile(profile, 2026);
    expect(reliefProfile.dependents).toEqual([]);
    const result = computeReliefs({ profile: reliefProfile, spend: {} });
    expect(result.claimed.child_under_18).toBe(0);
  });

  it("counts a child with a valid date of birth", () => {
    const profile = emptyTaxProfile();
    profile.dependents = [
      {
        name: "Alya",
        relationship: "child",
        date_of_birth: "2016-06-01",
        unmarried: true,
        studying: false,
        study_level: "none",
        disabled: false,
      },
    ];
    const result = computeReliefs({
      profile: toReliefProfile(profile, 2026),
      spend: {},
    });
    expect(result.claimed.child_under_18).toBe(2000);
  });
});

function reliefLine(
  overrides: Partial<TaxLedgerLine> & Pick<TaxLedgerLine, "id" | "amount">,
): TaxLedgerLine {
  return {
    ya: 2026,
    date: "2026-03-01",
    description: "Lifestyle",
    kind: "relief",
    tax_treatment: "relief",
    relief_type: "lifestyle",
    source: "upload",
    ...overrides,
  };
}

describe("wizard relief ledger", () => {
  it("loads only the wizard line and ignores other lifestyle lines", () => {
    const ledger = [
      reliefLine({
        id: "vault-1",
        amount: 200,
        vault_file_id: "file-1",
      }),
      reliefLine({
        id: wizardReliefLineId(2026, "lifestyle"),
        amount: 150,
        source: "manual",
      }),
    ];
    expect(wizardReliefSpendFromLedger(ledger, 2026)).toEqual({
      lifestyle: 150,
    });
  });

  it("uses the wizard total for a relief type and treats vault lines as evidence", () => {
    const ledger = [
      reliefLine({
        id: "vault-1",
        amount: 200,
        vault_file_id: "file-1",
      }),
    ];
    expect(
      combinedReliefSpend({ lifestyle: 150 }, ledger, 2026),
    ).toEqual({ lifestyle: 150 });
  });

  it("uses vault spend when the wizard has no total for that relief type", () => {
    const ledger = [
      reliefLine({
        id: "vault-1",
        amount: 200,
        vault_file_id: "file-1",
      }),
    ];
    expect(combinedReliefSpend({}, ledger, 2026)).toEqual({ lifestyle: 200 });
  });

  it("uses the higher housing property price instead of adding prices", () => {
    const ledger = [
      reliefLine({
        id: "vault-price",
        amount: 400000,
        relief_type: "housing_property_price",
        vault_file_id: "file-price",
      }),
    ];
    expect(
      combinedReliefSpend({ housing_property_price: 500000 }, ledger, 2026),
    ).toEqual({ housing_property_price: 500000 });
  });

  it("preserves vault_file_id when updating an existing wizard line", () => {
    const existing = reliefLine({
      id: wizardReliefLineId(2026, "lifestyle"),
      amount: 150,
      source: "manual",
      vault_file_id: "file-9",
    });
    expect(
      buildWizardReliefLine({
        ya: 2026,
        reliefType: "lifestyle",
        label: "Lifestyle",
        amount: 180,
        existing,
      }),
    ).toMatchObject({
      id: wizardReliefLineId(2026, "lifestyle"),
      amount: 180,
      vault_file_id: "file-9",
    });
  });
});
