import type { TaxLedgerKind, TaxLedgerLine } from "../taxStorage";
import type { BankDirection, ParsedBankLine, Proposal } from "./types";

const OUT_KINDS = new Set<TaxLedgerKind>([
  "business_expense",
  "capital_purchase",
  "personal",
  "drawing",
  "hp_instalment",
  "investment",
]);
const IN_KINDS = new Set<TaxLedgerKind>(["business_income", "other_income", "capital_introduced"]);

const MAX_DAYS_APART = 7;

export function ledgerKindDirection(kind: TaxLedgerKind): BankDirection | null {
  if (OUT_KINDS.has(kind)) return "out";
  if (IN_KINDS.has(kind)) return "in";
  return null;
}

function daysApart(a: string, b: string): number {
  return Math.abs(Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000));
}

/**
 * Finds a ledger line the user already entered for this bank movement: same
 * direction and amount, dated within a week, and not yet tied to a bank line.
 * `claimed` holds ledger line ids already proposed for other bank lines.
 */
export function matchLedgerLine(
  line: ParsedBankLine,
  ledger: TaxLedgerLine[],
  claimed: ReadonlySet<string> = new Set(),
): Proposal | null {
  const matches = ledger
    .filter(
      (item) =>
        !item.bank_line_id &&
        !claimed.has(item.id) &&
        item.source !== "bank_statement" &&
        ledgerKindDirection(item.kind) === line.direction &&
        Math.abs(item.amount - line.amount) < 0.005 &&
        daysApart(item.date, line.date) <= MAX_DAYS_APART,
    )
    .sort((a, b) => daysApart(a.date, line.date) - daysApart(b.date, line.date));
  if (matches.length === 0) return null;
  const [best, ...rest] = matches;
  return {
    action: "link_ledger",
    origin: "ledger",
    kind: best.kind,
    tax_treatment: best.tax_treatment,
    expense_head: best.expense_head,
    ledger_line_id: best.id,
    candidates: rest.length > 0 ? matches.map((item) => item.id) : undefined,
    statement_description: best.statement_description || best.description,
    evidence: best.kind === "capital_introduced" ? "statement" : "required",
    confidence: rest.length > 0 ? "medium" : "high",
    explanation:
      rest.length > 0
        ? `You already recorded "${best.description}" for this amount, and ${rest.length} other entry(ies) also fit. Linking avoids counting it twice.`
        : `You already recorded "${best.description}" on ${best.date} for this amount. Linking avoids counting it twice.`,
  };
}
