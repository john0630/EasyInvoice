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

export const EXPENSE_HEAD_EXPLANATIONS: Record<ExpenseHead, string> = {
  purchases:
    "Goods bought for resale or used as trading stock. For a repair business, this includes laptop screens, batteries, SSDs, and other repair parts consumed in customer jobs.",
  motor_vehicle_expenses:
    "Running costs of a business vehicle, such as fuel, toll, parking, and servicing.",
  utilities: "Electricity, water, and similar costs for business premises.",
  rent: "Rent for a shop, office, or other business premises.",
  office_expenses:
    "Stationery, printing, and other day-to-day office or admin supplies.",
  professional_fees:
    "Accountant, lawyer, tax agent, and other professional charges.",
  advertising: "Ads, promotions, and other marketing costs.",
  travel: "Business travel costs other than ordinary vehicle running expenses.",
  insurance: "Business insurance premiums.",
  repairs_and_maintenance:
    "Repairing or maintaining the business's own equipment or premises. Customer repair parts belong under Purchases.",
  bank_charges: "Bank fees and similar account charges.",
  telephone_and_internet: "Phone and internet used for the business.",
  other_expenses: "Business costs that do not fit another head.",
  capital_purchase:
    "An asset kept for the business, such as tools, equipment, or a vehicle, that should be capitalised rather than claimed as a running expense.",
};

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

export function expenseHeadExplanation(
  value: string | null | undefined,
): string {
  if (!isExpenseHead(value)) return "";
  return EXPENSE_HEAD_EXPLANATIONS[value];
}
