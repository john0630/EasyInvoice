import { bankLineText, normaliseCounterparty } from "./payeeRules";
import type { ParsedBankLine, Proposal } from "./types";

/** An invoice or receipt of one of the user's own businesses that a deposit could pay. */
export type OpenDocument = {
  id: string;
  kind: string;
  number: string;
  buyer_name: string;
  issue_date: string;
  grand_total: number;
  currency: string;
};

const MAX_DAYS_AFTER_ISSUE = 60;

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);
}

function sameAmount(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.005;
}

/** Digit run of a document number without leading zeros: "BCTI-00000068" → "68". */
function numberCore(number: string): string {
  const runs = number.match(/\d+/g);
  if (!runs) return "";
  return runs[runs.length - 1].replace(/^0+/, "");
}

/** True when the bank text quotes the document number, in full or as its digit run. */
export function mentionsNumber(text: string, number: string): boolean {
  const compactText = text.replace(/[^A-Z0-9]/g, "");
  const compactNumber = number.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compactNumber.length >= 4 && compactText.includes(compactNumber)) return true;
  const core = numberCore(number);
  if (core.length < 3) return false;
  return (text.match(/\d+/g) ?? []).some((run) => run.replace(/^0+/, "") === core);
}

function namesMatch(counterparty: string | null, buyer: string): boolean {
  const payee = normaliseCounterparty(counterparty);
  const customer = normaliseCounterparty(buyer);
  if (!payee || !customer) return false;
  if (payee === customer) return true;
  const shorter = payee.length <= customer.length ? payee : customer;
  const longer = shorter === payee ? customer : payee;
  return shorter.length >= 6 && longer.startsWith(shorter);
}

function withinWindow(doc: OpenDocument, date: string): boolean {
  const days = daysBetween(doc.issue_date, date);
  return days >= 0 && days <= MAX_DAYS_AFTER_ISSUE;
}

function label(doc: OpenDocument): string {
  return `${doc.kind === "receipt" ? "receipt" : "invoice"} ${doc.number}`;
}

/**
 * Links a deposit to the invoice it pays. Tries the quoted number, then the
 * customer name with the date window, then the amount alone (low confidence).
 * `claimed` holds documents already linked to another bank line.
 */
export function matchInvoice(
  line: ParsedBankLine,
  documents: OpenDocument[],
  claimed: ReadonlySet<string> = new Set(),
): Proposal | null {
  if (line.direction !== "in") return null;
  const open = documents.filter(
    (doc) => !claimed.has(doc.id) && sameAmount(doc.grand_total, line.amount),
  );
  if (open.length === 0) return null;
  const text = bankLineText(line);

  const tiers: Array<{ docs: OpenDocument[]; why: (doc: OpenDocument) => string }> = [
    {
      docs: open.filter((doc) => mentionsNumber(text, doc.number)),
      why: (doc) => `The payment quotes ${label(doc)} and the amount matches.`,
    },
    {
      docs: open.filter(
        (doc) => namesMatch(line.counterparty, doc.buyer_name) && withinWindow(doc, line.date),
      ),
      why: (doc) =>
        `${doc.buyer_name} paid the exact amount of ${label(doc)} within ${MAX_DAYS_AFTER_ISSUE} days of issue.`,
    },
  ];
  for (const tier of tiers) {
    if (tier.docs.length === 0) continue;
    const ranked = [...tier.docs].sort(
      (a, b) => Math.abs(daysBetween(a.issue_date, line.date)) - Math.abs(daysBetween(b.issue_date, line.date)),
    );
    const [best, ...rest] = ranked;
    return {
      action: "link_invoice",
      origin: "invoice",
      kind: "business_income",
      tax_treatment: "taxable",
      document_id: best.id,
      candidates: rest.length > 0 ? ranked.map((doc) => doc.id) : undefined,
      statement_description: `Payment for ${label(best)}`,
      evidence: "required",
      confidence: rest.length > 0 ? "medium" : "high",
      explanation:
        rest.length > 0
          ? `${tier.why(best)} ${rest.length} other invoice(s) also fit; check which one was paid.`
          : tier.why(best),
    };
  }

  const amountOnly = open.filter((doc) => withinWindow(doc, line.date));
  if (amountOnly.length === 0) return null;
  const best = amountOnly[0];
  return {
    action: "link_invoice",
    origin: "invoice",
    kind: "business_income",
    tax_treatment: "taxable",
    document_id: best.id,
    candidates: amountOnly.length > 1 ? amountOnly.map((doc) => doc.id) : undefined,
    statement_description: `Payment for ${label(best)}`,
    evidence: "required",
    confidence: "low",
    explanation: `The amount matches ${label(best)}, but the payer name and reference do not. Confirm this is the customer's payment.`,
  };
}
