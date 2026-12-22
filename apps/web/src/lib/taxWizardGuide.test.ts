import { describe, expect, it } from "vitest";
import {
  RELIEF_GUIDE_GROUPS,
  WIZARD_STEPS,
  formExplanation,
  friendlyGapLabel,
  isWizardStepId,
  reliefFieldCap,
  targetForGap,
} from "./taxWizardGuide";
import { RELIEF_SPEND_FIELDS } from "./taxProfileDefaults";

describe("tax wizard guide", () => {
  it("defines seven clickable steps numbered 1 to 7", () => {
    expect(WIZARD_STEPS).toHaveLength(7);
    expect(WIZARD_STEPS.map((step) => step.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(isWizardStepId(1)).toBe(true);
    expect(isWizardStepId(7)).toBe(true);
    expect(isWizardStepId(0)).toBe(false);
    expect(isWizardStepId(8)).toBe(false);
  });

  it("maps blocking gaps to the step that can fix them", () => {
    expect(targetForGap("TIN")).toEqual({ kind: "step", step: 1 });
    expect(targetForGap("Income sources")).toEqual({ kind: "step", step: 2 });
    expect(targetForGap("EA gross and PCB")).toEqual({ kind: "step", step: 3 });
    expect(targetForGap("Business income or zero-business confirmation")).toEqual({
      kind: "step",
      step: 4,
    });
    expect(targetForGap("Dependent date of birth")).toEqual({
      kind: "step",
      step: 6,
    });
    expect(targetForGap("Unclassified vault files")).toEqual({ kind: "vault" });
  });

  it("explains Form BE and Form B in plain language", () => {
    expect(formExplanation("BE")).toContain("Form BE");
    expect(formExplanation("B")).toContain("Form B");
  });

  it("covers every relief spend field in a guide group", () => {
    const grouped = new Set(RELIEF_GUIDE_GROUPS.flatMap((group) => group.keys));
    for (const field of RELIEF_SPEND_FIELDS) {
      expect(grouped.has(field.key)).toBe(true);
    }
  });

  it("shows YA 2026 caps for common reliefs", () => {
    expect(reliefFieldCap("lifestyle")).toBe(2500);
    expect(reliefFieldCap("epf")).toBe(4000);
    expect(reliefFieldCap("socso_eis")).toBe(350);
    expect(reliefFieldCap("housing_property_price")).toBeNull();
  });

  it("rewrites gap names into newbie-friendly actions", () => {
    expect(friendlyGapLabel("TIN")).toContain("Tax Identification Number");
    expect(friendlyGapLabel("EA gross and PCB")).toContain("Form EA");
  });
});
