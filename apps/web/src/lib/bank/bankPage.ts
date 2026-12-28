import type { OpenDocument } from "./invoiceMatch";
import { round2 } from "./parsers/common";
import { normaliseCounterparty } from "./payeeRules";
import type { BankLineRecord, BankStatementRecord, Proposal } from "./types";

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

export type ReviewStatus = "needsInput" | "lowConfidence" | "ready";

/** Where a pending line sits in the review queue; lines not reviewed yet need input. */
export function reviewStatus(line: BankLineRecord): ReviewStatus {
  const proposal = line.proposal;
  if (!proposal || proposal.action === "needs_input" || proposal.question) return "needsInput";
  if (
    proposal.confidence === "high" ||
    proposal.origin === "rule" ||
    proposal.origin === "builtin" ||
    (proposal.origin === "invoice" && proposal.confidence !== "low")
  ) {
    return "ready";
  }
  return "lowConfidence";
}

/** Pending lines grouped the way the review queue shows them. */
export function groupReviewLines(lines: BankLineRecord[]): ReviewGroups {
  const groups: ReviewGroups = { needsInput: [], lowConfidence: [], ready: [], unreviewed: [] };
  for (const line of lines) {
    if (line.status !== "pending") continue;
    if (!line.proposal) groups.unreviewed.push(line);
    else groups[reviewStatus(line)].push(line);
  }
  const byDate = (a: BankLineRecord, b: BankLineRecord) =>
    a.date.localeCompare(b.date) || a.seq - b.seq;
  groups.needsInput.sort(byDate);
  groups.lowConfidence.sort(byDate);
  groups.ready.sort(byDate);
  groups.unreviewed.sort(byDate);
  return groups;
}

/**
 * Other pending payments to the same payee, in the same direction, whose
 * proposal came from the AI or that have none yet; matched, remembered and
 * user-set lines are left alone.
 */
export function samePayeeLines(line: BankLineRecord, lines: BankLineRecord[]): BankLineRecord[] {
  const key = normaliseCounterparty(line.counterparty);
  if (!key) return [];
  return lines.filter(
    (other) =>
      other.id !== line.id &&
      other.status === "pending" &&
      other.direction === line.direction &&
      (!other.proposal || other.proposal.origin === "ai") &&
      normaliseCounterparty(other.counterparty) === key,
  );
}

export function chunkLines<T>(lines: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let start = 0; start < lines.length; start += size) batches.push(lines.slice(start, start + size));
  return batches;
}

/**
 * New proposals applied to the stored copy of each target line. Lines the
 * user accepted, rejected or deleted while the proposals were being worked
 * out are left alone.
 */
export function withProposals(
  targets: BankLineRecord[],
  stored: BankLineRecord[],
  proposals: ReadonlyMap<string, Proposal>,
  choose: (current: BankLineRecord, next: Proposal) => Proposal | null = (_current, next) => next,
): BankLineRecord[] {
  const byId = new Map(stored.map((line) => [line.id, line]));
  const updated: BankLineRecord[] = [];
  for (const target of targets) {
    const current = byId.get(target.id);
    const next = proposals.get(target.id);
    if (!current || current.status !== "pending" || !next) continue;
    updated.push({ ...current, proposal: choose(current, next) });
  }
  return updated;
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
