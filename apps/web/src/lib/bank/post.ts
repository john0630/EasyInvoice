import { taxTreatmentForKind } from "../taxLedgerPage";
import type { TaxLedgerLine } from "../taxStorage";
import { isGenericDetail } from "./parsers/common";
import type { BankLineRecord, BankStatementRecord, Proposal } from "./types";

export type PostDeps = {
  saveLedgerLine: (line: TaxLedgerLine) => Promise<void>;
  deleteLedgerLine: (id: string) => Promise<void>;
  saveBankLines: (lines: BankLineRecord[]) => Promise<void>;
  /** Imports an owned invoice or receipt as business income; null when it cannot be imported. */
  importDocument?: (documentId: string) => Promise<TaxLedgerLine | null>;
  /** Records the bank date and amount as the document's payment. */
  markDocumentPaid?: (documentId: string, paidAt: string, amount: number) => Promise<void>;
};

export type PostContext = {
  statement: Pick<BankStatementRecord, "vault_file_id"> | null;
  ledger: TaxLedgerLine[];
};

export function postedLedgerLineId(bankLineId: string): string {
  return `bank-${bankLineId}`;
}

function bankDescription(line: BankLineRecord): string {
  const purpose = line.details.find(
    (detail) =>
      detail !== line.counterparty &&
      !isGenericDetail(detail) &&
      !/\d{8,}/.test(detail) &&
      /[a-z]/i.test(detail),
  );
  return [line.counterparty || line.type_text, purpose].filter(Boolean).join(" – ").slice(0, 200);
}

export function buildPostedLedgerLine(
  line: BankLineRecord,
  proposal: Proposal,
  statement: PostContext["statement"],
): TaxLedgerLine {
  if (!proposal.kind) throw new Error("Choose what kind of record this is before posting.");
  const kind = proposal.kind;
  const isExpense = kind === "business_expense";
  return {
    id: postedLedgerLineId(line.id),
    ya: Number(line.date.slice(0, 4)),
    date: line.date,
    description: bankDescription(line),
    amount: line.amount,
    kind,
    tax_treatment: proposal.tax_treatment ?? taxTreatmentForKind(kind),
    source: "bank_statement",
    vault_file_id: proposal.evidence === "statement" ? (statement?.vault_file_id ?? null) : null,
    source_document_id: null,
    expense_head:
      kind === "capital_purchase" ? "capital_purchase" : isExpense ? (proposal.expense_head ?? "") : "",
    statement_description: proposal.statement_description.slice(0, 200),
    usage_profile_id: isExpense ? (proposal.usage_profile_id ?? null) : null,
    business_pct_override: isExpense ? (proposal.business_pct_override ?? null) : null,
    bank_line_id: line.id,
  };
}

async function linkInvoice(
  line: BankLineRecord,
  proposal: Proposal,
  context: PostContext,
  deps: PostDeps,
): Promise<TaxLedgerLine> {
  const documentId = proposal.document_id;
  if (!documentId) throw new Error("Choose the invoice this payment is for.");
  let ledgerLine = context.ledger.find((item) => item.source_document_id === documentId) ?? null;
  if (ledgerLine?.bank_line_id && ledgerLine.bank_line_id !== line.id) {
    throw new Error("This invoice is already linked to another bank payment.");
  }
  if (!ledgerLine) {
    ledgerLine = deps.importDocument ? await deps.importDocument(documentId) : null;
    if (!ledgerLine) throw new Error("The invoice could not be added to the ledger.");
  }
  const linked = { ...ledgerLine, bank_line_id: line.id };
  await deps.saveLedgerLine(linked);
  await deps.markDocumentPaid?.(documentId, line.date, line.amount);
  return linked;
}

async function linkLedger(
  line: BankLineRecord,
  proposal: Proposal,
  context: PostContext,
  deps: PostDeps,
): Promise<TaxLedgerLine> {
  const existing = context.ledger.find((item) => item.id === proposal.ledger_line_id);
  if (!existing) throw new Error("The ledger entry to link no longer exists.");
  if (existing.bank_line_id && existing.bank_line_id !== line.id) {
    throw new Error("That ledger entry is already linked to another bank line.");
  }
  const linked = { ...existing, bank_line_id: line.id };
  await deps.saveLedgerLine(linked);
  return linked;
}

/** Applies an accepted proposal: posts or links the ledger record and marks the bank line accepted. */
export async function acceptBankLine(
  line: BankLineRecord,
  proposal: Proposal,
  context: PostContext,
  deps: PostDeps,
): Promise<BankLineRecord> {
  if (line.ledger_line_id) throw new Error("This bank line is already in the ledger.");
  if (proposal.action === "needs_input") {
    throw new Error("Answer the question or edit the record before accepting.");
  }
  if (proposal.action === "ignore") {
    const ignored: BankLineRecord = { ...line, status: "ignored", proposal };
    await deps.saveBankLines([ignored]);
    return ignored;
  }
  let ledgerLine: TaxLedgerLine;
  if (proposal.action === "link_invoice") {
    ledgerLine = await linkInvoice(line, proposal, context, deps);
  } else if (proposal.action === "link_ledger") {
    ledgerLine = await linkLedger(line, proposal, context, deps);
  } else {
    if (context.ledger.some((item) => item.bank_line_id === line.id)) {
      throw new Error("This bank line is already in the ledger.");
    }
    ledgerLine = buildPostedLedgerLine(line, proposal, context.statement);
    await deps.saveLedgerLine(ledgerLine);
  }
  const accepted: BankLineRecord = {
    ...line,
    status: "accepted",
    proposal,
    ledger_line_id: ledgerLine.id,
  };
  try {
    await deps.saveBankLines([accepted]);
  } catch (error) {
    if (proposal.action === "post") await deps.deleteLedgerLine(ledgerLine.id).catch(() => {});
    throw error;
  }
  return accepted;
}

export async function rejectBankLine(line: BankLineRecord, deps: Pick<PostDeps, "saveBankLines">) {
  if (line.ledger_line_id) throw new Error("Undo the posting before rejecting this line.");
  const rejected: BankLineRecord = { ...line, status: "rejected" };
  await deps.saveBankLines([rejected]);
  return rejected;
}

/**
 * Returns a line to the review queue. A record posted from the statement is
 * deleted; a linked invoice or manual entry stays and only loses the link.
 */
export async function unpostBankLine(
  line: BankLineRecord,
  ledger: TaxLedgerLine[],
  deps: PostDeps,
): Promise<BankLineRecord> {
  const ledgerLine = ledger.find((item) => item.id === line.ledger_line_id);
  if (ledgerLine) {
    if (ledgerLine.source === "bank_statement") {
      await deps.deleteLedgerLine(ledgerLine.id);
    } else {
      await deps.saveLedgerLine({ ...ledgerLine, bank_line_id: null });
    }
  }
  const pending: BankLineRecord = { ...line, status: "pending", ledger_line_id: null };
  await deps.saveBankLines([pending]);
  return pending;
}
