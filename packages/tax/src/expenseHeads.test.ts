import { describe, expect, it } from "vitest";
import {
  EXPENSE_HEADS,
  UNCATEGORISED_EXPENSE_LABEL,
  expenseHeadLabel,
  isExpenseHead,
} from "./expenseHeads";

describe("expense heads", () => {
  it("lists the closed sole-proprietor heads in spec order", () => {
    expect(EXPENSE_HEADS.map((item) => item.id)).toEqual([
      "purchases",
      "motor_vehicle_expenses",
      "utilities",
      "rent",
      "office_expenses",
      "professional_fees",
      "advertising",
      "travel",
      "insurance",
      "repairs_and_maintenance",
      "bank_charges",
      "telephone_and_internet",
      "other_expenses",
      "capital_purchase",
    ]);
  });

  it("returns the statement label for a known head", () => {
    expect(expenseHeadLabel("motor_vehicle_expenses")).toBe(
      "Motor vehicle expenses",
    );
    expect(expenseHeadLabel("capital_purchase")).toBe("Capital purchase");
  });

  it("rejects an unknown head", () => {
    expect(isExpenseHead("supplies")).toBe(false);
    expect(isExpenseHead("purchases")).toBe(true);
    expect(isExpenseHead("")).toBe(false);
  });

  it("uses Uncategorised when no head is set", () => {
    expect(UNCATEGORISED_EXPENSE_LABEL).toBe("Uncategorised");
    expect(expenseHeadLabel("")).toBe("Uncategorised");
    expect(expenseHeadLabel(null)).toBe("Uncategorised");
  });
});
