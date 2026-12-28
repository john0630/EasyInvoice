import type { OpenDocument } from "./invoiceMatch";
import { round2 } from "./parsers/common";
import type { BankLineRecord, BankStatementRecord } from "./types";

export type SourceDocument = {
  id: string;
  kind: string;
  number: string;
  buyer_name?: string | null;
  issue_date: string;
  grand_total: number | string;
  currency?: string | null;
  business_id?: string | null;
};

/** Invoices and receipts of the user's own businesses that deposits can be matched to. */
export function openDocumentsFrom(
  docs: SourceDocument[],
  otherPartyIds: ReadonlySet<string>,
): OpenDocument[] {
  return docs
    .filter(
      (doc) =>
        (doc.kind === "invoice" || doc.kind === "receipt") &&
        !(doc.business_id && otherPartyIds.has(doc.business_id)),
    )
    .map((doc) => ({
      id: doc.id,
      kind: doc.kind,
      number: doc.number,
      buyer_name: doc.buyer_name ?? "",
      issue_date: doc.issue_date,
      grand_total: Number(doc.grand_total),
      currency: doc.currency || "MYR",
    }));
}

export type ReviewGroups = {
  needsInput: BankLineRecord[];
  lowConfidence: BankLineRecord[];
  ready: BankLineRecord[];
  unreviewed: BankLineRecord[];
};

/** Pending lines grouped the way the review queue shows them. */
export function groupReviewLines(lines: BankLineRecord[]): ReviewGroups {
  const groups: ReviewGroups = { needsInput: [], lowConfidence: [], ready: [], unreviewed: [] };
  for (const line of lines) {
    if (line.status !== "pending") continue;
    const proposal = line.proposal;
    if (!proposal) groups.unreviewed.push(line);
    else if (proposal.action === "needs_input" || proposal.question) groups.needsInput.push(line);
    else if (
      proposal.confidence === "high" ||
      proposal.origin === "rule" ||
      proposal.origin === "builtin" ||
      (proposal.origin === "invoice" && proposal.confidence !== "low")
    ) {
      groups.ready.push(line);
    } else groups.lowConfidence.push(line);
  }
  const byDate = (a: BankLineRecord, b: BankLineRecord) =>
    a.date.localeCompare(b.date) || a.seq - b.seq;
  groups.needsInput.sort(byDate);
  groups.lowConfidence.sort(byDate);
  groups.ready.sort(byDate);
  groups.unreviewed.sort(byDate);
  return groups;
}

export function sortStatements(statements: BankStatementRecord[]): BankStatementRecord[] {
  return [...statements].sort((a, b) => a.period_start.localeCompare(b.period_start));
}

/**
 * Bank balance at the end of `isoDate`, from a proven statement whose period
 * covers that day; null when no imported statement covers it.
 */
export function statementBalanceAt(
  statements: BankStatementRecord[],
  lines: BankLineRecord[],
  isoDate: string,
): number | null {
  const statement = statements.find(
    (item) => item.proof.ok && item.period_start <= isoDate && isoDate <= item.period_end,
  );
  if (!statement) return null;
  const movement = lines
    .filter((line) => line.statement_id === statement.id && line.date <= isoDate)
    .reduce((sum, line) => sum + (line.direction === "in" ? line.amount : -line.amount), 0);
  return round2(statement.opening_balance + movement);
}

export function yearEndDate(ya: number): string {
  return `${ya}-12-31`;
}
