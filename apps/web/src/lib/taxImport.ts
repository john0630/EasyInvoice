import { isBusinessOwnedByMe } from "./localCatalog";
import { loadTaxState, saveLedgerLine, type TaxLedgerLine } from "./taxStorage";

export const FORM_BE_IMPORT_BLOCKED =
  "Invoice import adds business income. Select business income in the tax wizard to use Form B before importing.";

export const OTHER_PARTY_IMPORT_BLOCKED =
  "This document was issued for a business that isn't yours, so it doesn't count toward your tax. Mark the business as yours in Settings → Businesses if that's wrong.";

export type ImportAmountInput = {
  kind: string;
  grand_total: number;
  amount_paid: number | null;
};

export type ImportDocumentRef = {
  kind: string;
  id: string;
};

export type ImportableDocument = ImportAmountInput &
  ImportDocumentRef & {
    number: string;
    issue_date: string;
    business_id?: string | null;
  };

export type ImportLedgerRef = {
  id: string;
  source_document_id?: string | null;
};

export type CanImportResult =
  | { ok: true }
  | { ok: false; reason: string; existingLineId?: string };

export type ImportedLedgerLine = TaxLedgerLine & {
  kind: "business_income";
  tax_treatment: "taxable";
  source: "invoice_import";
  source_document_id: string;
};

export type ImportDocumentResult =
  | { ok: true; line: ImportedLedgerLine }
  | { ok: false; reason: string; existingLineId?: string };

const SELF_BILLED_KINDS = new Set(["self_billed", "self-billed", "selfbilled"]);

export function importAmount(doc: ImportAmountInput): number {
  if (
    doc.kind === "receipt" &&
    doc.amount_paid != null &&
    doc.amount_paid !== 0
  ) {
    return doc.amount_paid;
  }
  return doc.grand_total;
}

export function issueDateYear(issueDate: string): number {
  return Number(issueDate.slice(0, 4));
}

export function canImportDocument(
  doc: ImportDocumentRef,
  ledger: ImportLedgerRef[],
): CanImportResult {
  if (doc.kind === "proforma") {
    return { ok: false, reason: "Proforma invoices cannot be imported" };
  }
  if (SELF_BILLED_KINDS.has(doc.kind)) {
    return { ok: false, reason: "Self-billed invoices cannot be imported" };
  }
  const existing = ledger.find((line) => line.source_document_id === doc.id);
  if (existing) {
    return {
      ok: false,
      reason: "Already imported",
      existingLineId: existing.id,
    };
  }
  return { ok: true };
}

export function buildImportedLedgerLine(
  doc: ImportableDocument,
  ya: number,
): ImportedLedgerLine {
  return {
    id: crypto.randomUUID(),
    ya,
    date: doc.issue_date,
    description: `${doc.kind} ${doc.number}`,
    amount: importAmount(doc),
    kind: "business_income",
    tax_treatment: "taxable",
    source: "invoice_import",
    source_document_id: doc.id,
  };
}

export async function importDocumentAsBusinessIncome(
  doc: ImportableDocument,
  ya = 2026,
): Promise<ImportDocumentResult> {
  if (issueDateYear(doc.issue_date) !== ya) {
    return { ok: false, reason: `Only YA ${ya} documents can be imported` };
  }
  if (!isBusinessOwnedByMe(doc.business_id)) {
    return { ok: false, reason: OTHER_PARTY_IMPORT_BLOCKED };
  }
  const state = loadTaxState();
  const year = state.years.find((item) => item.ya === ya);
  if (!year?.has_business) {
    return { ok: false, reason: FORM_BE_IMPORT_BLOCKED };
  }
  const check = canImportDocument(doc, state.ledger);
  if (!check.ok) return check;
  const line = buildImportedLedgerLine(doc, ya);
  await saveLedgerLine(line);
  return { ok: true, line };
}
