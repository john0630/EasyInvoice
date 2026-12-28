import { describe, expect, it } from "vitest";
import { vehicleGuideExample } from "./taxVehicleGuide";

describe("vehicleGuideExample", () => {
  it("matches the hand-worked RM120,000 car on hire purchase at 70% business use", () => {
    const example = vehicleGuideExample();
    // Cap RM100,000 for a new car costing up to RM150,000.
    expect(example.capBase).toBe(100000);
    // Deposit 12,000 + 11 x principal 1,800 = 31,800, scaled by 100,000 / 120,000.
    expect(example.qualifyingCost).toBe(26500);
    expect(example.initialAllowance).toBe(5300);
    expect(example.annualAllowance).toBe(5300);
    expect(example.capitalAllowance).toBe(7420);
    // Interest 16,200 / 60 = 270 a month, 11 months.
    expect(example.interest).toBe(2970);
    expect(example.interestBusiness).toBe(2079);
    expect(example.interestPrivate).toBe(891);
    expect(example.liability).toBe(88200);
    expect(example.depreciation).toBe(24000);
    expect(example.runningBusiness).toBe(4200);
    expect(example.runningPrivate).toBe(1800);
    expect(example.totalDeduction).toBe(13699);
  });
});
