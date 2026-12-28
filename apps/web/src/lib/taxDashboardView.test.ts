import { describe, expect, it } from "vitest";
import { emptyTaxProfile, emptyTaxYear } from "./taxProfileDefaults";
import { buildDashboard } from "./taxDashboard";
import {
  dashboardStatusLabel,
  filingChecklist,
  filingProgress,
  incomeShare,
  reliefShare,
  taxOutcomeLabel,
} from "./taxDashboardView";
import type { TaxState } from "./taxStorage";

function emptyState(overrides: Partial<TaxState> = {}): TaxState {
  return {
    profile: null,
    years: [],
    ledger: [],
    vault: [],
    books: [],
    assets: [],
    usageProfiles: [],
    ...overrides,
  };
}

describe("tax dashboard view helpers", () => {
  it("turns raw status values into readable labels", () => {
    expect(dashboardStatusLabel("draft")).toBe("Draft");
    expect(dashboardStatusLabel("in_progress")).toBe("In progress");
    expect(dashboardStatusLabel("pack_ready")).toBe("Ready for pack");
  });

  it("computes income and relief shares without overflowing", () => {
    expect(incomeShare(25000, 100000)).toBe(25);
    expect(incomeShare(10, 0)).toBe(0);
    expect(reliefShare(1700, 2500)).toBe(68);
    expect(reliefShare(0, 0)).toBe(0);
  });

  it("marks business records incomplete on an unfinished Form B file", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.tin = "IG123";
    profile.mykad_or_passport = "900101015555";
    const year = emptyTaxYear();
    year.has_employment = true;
    year.has_business = true;
    year.ea_gross = 60000;
    year.ea_pcb = 1000;

    const model = buildDashboard(emptyState({ profile, years: [year] }));
    const checks = filingChecklist(model);
    expect(checks.find((item) => item.id === "business")?.done).toBe(false);
    expect(checks.find((item) => item.id === "estimate")?.done).toBe(false);
    expect(filingProgress(model).percent).toBeLessThan(100);
    expect(taxOutcomeLabel(model)).toBe("Estimate not ready");
  });

  it("reports a ready tax outcome for a complete employment file", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.tin = "IG123";
    profile.mykad_or_passport = "900101015555";
    const year = emptyTaxYear();
    year.has_employment = true;
    year.ea_gross = 60000;
    year.ea_pcb = 1000;

    const model = buildDashboard(emptyState({ profile, years: [year] }));
    expect(model.computation).not.toBeNull();
    expect(taxOutcomeLabel(model)).not.toBe("Estimate not ready");
    expect(filingChecklist(model).find((item) => item.id === "salary")?.done).toBe(
      true,
    );
  });
});
