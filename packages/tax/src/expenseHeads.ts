export const UNCATEGORISED_EXPENSE_LABEL = "Uncategorised";

export const EXPENSE_HEADS = [
  { id: "purchases", label: "Purchases" },
  { id: "motor_vehicle_expenses", label: "Motor vehicle expenses" },
  { id: "utilities", label: "Utilities" },
  { id: "rent", label: "Rent" },
  { id: "office_expenses", label: "Office expenses" },
  { id: "professional_fees", label: "Professional fees" },
  { id: "advertising", label: "Advertising" },
  { id: "travel", label: "Travel" },
  { id: "insurance", label: "Insurance" },
  { id: "repairs_and_maintenance", label: "Repairs and maintenance" },
  { id: "bank_charges", label: "Bank charges" },
  { id: "telephone_and_internet", label: "Telephone and internet" },
  { id: "other_expenses", label: "Other expenses" },
  { id: "capital_purchase", label: "Capital purchase" },
] as const;

export type ExpenseHead = (typeof EXPENSE_HEADS)[number]["id"];

const HEAD_IDS = new Set<string>(EXPENSE_HEADS.map((item) => item.id));

export function isExpenseHead(value: string | null | undefined): value is ExpenseHead {
  return typeof value === "string" && HEAD_IDS.has(value);
}

export function expenseHeadLabel(
  value: string | null | undefined,
): string {
  if (!isExpenseHead(value)) return UNCATEGORISED_EXPENSE_LABEL;
  return EXPENSE_HEADS.find((item) => item.id === value)?.label ?? UNCATEGORISED_EXPENSE_LABEL;
}
