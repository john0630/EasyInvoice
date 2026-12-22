import { isExpenseHead } from "@easy-invoice/tax";
import {
  canImportDocument,
  issueDateYear,
  type ImportLedgerRef,
} from "./taxImport";
import type {
  TaxLedgerKind,
  TaxLedgerLine,
  TaxTreatment,
  TaxVaultFile,
} from "./taxStorage";

export const LEDGER_YA = 2026;

export const LEDGER_PAGE_SIZES = [10, 20, 50, 100] as const;
export type LedgerPageSize = (typeof LEDGER_PAGE_SIZES)[number];
export const DEFAULT_LEDGER_PAGE_SIZE: LedgerPageSize = 10;

export function isLedgerPageSize(value: number): value is LedgerPageSize {
  return (LEDGER_PAGE_SIZES as readonly number[]).includes(value);
}

export function paginateLedgerLines<T>(
  lines: T[],
  page: number,
  pageSize: number,
): {
  items: T[];
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
} {
  const size = pageSize > 0 ? pageSize : DEFAULT_LEDGER_PAGE_SIZE;
  const total = lines.length;
  const pageCount = Math.max(1, Math.ceil(total / size) || 1);
  const safePage = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const start = (safePage - 1) * size;
  return {
    items: lines.slice(start, start + size),
    page: safePage,
    pageCount,
    total,
    pageSize: size,
  };
}

export function ledgerPageForLineId(
  lines: { id: string }[],
  lineId: string,
  pageSize: number,
): number | null {
  const index = lines.findIndex((line) => line.id === lineId);
  if (index < 0) return null;
  const size = pageSize > 0 ? pageSize : DEFAULT_LEDGER_PAGE_SIZE;
  return Math.floor(index / size) + 1;
}

export const LEDGER_KINDS: TaxLedgerKind[] = [
  "employment",
  "business_income",
  "business_expense",
  "other_income",
  "relief",
  "personal",
  "donation",
  "zakat",
  "pcb",
  "capital_purchase",
  "drawing",
];

export const MANUAL_LEDGER_KINDS: TaxLedgerKind[] = [
  "business_income",
  "business_expense",
  "relief",
  "personal",
  "capital_purchase",
  "drawing",
];

export const WIZARD_LEDGER_KINDS: TaxLedgerKind[] = [
  "employment",
  "other_income",
  "donation",
  "zakat",
  "pcb",
];

export const WIZARD_LEDGER_KIND_COPY =
  "Employment, other income, donations, zakat, and PCB belong on the tax wizard.";

export type ImportListDocument = {
  id: string;
  kind: string;
  number: string;
  issue_date: string;
  grand_total: number;
  amount_paid: number | null;
};

export type IncomeImportItem = {
  doc: ImportListDocument;
  canImport: boolean;
  reason?: string;
  existingLineId?: string;
};

export type SelfBilledExpenseImportInvoice = {
  id: string;
  number: string;
  issue_date: string;
  status: "draft" | "ready";
  total_payable_amount: number;
};

export type SelfBilledExpenseImportItem = {
  invoice: SelfBilledExpenseImportInvoice;
  canImport: boolean;
};

export type ManualLedgerInput = {
  date: string;
  description: string;
  amount: string;
  kind: string;
  relief_type?: string;
  expense_head?: string;
};

export type ManualLedgerResult =
  | { ok: true; line: TaxLedgerLine }
  | { ok: false; error: string };

const INCOME_IMPORT_KINDS = new Set(["invoice", "receipt"]);
const SELF_BILLED_KINDS = new Set(["self_billed", "self-billed", "selfbilled"]);

export function taxTreatmentForKind(kind: TaxLedgerKind): TaxTreatment {
  if (kind === "relief") return "relief";
  if (kind === "personal") return "non_claimable";
  return "taxable";
}

export function isLedgerKind(value: string): value is TaxLedgerKind {
  return (LEDGER_KINDS as readonly string[]).includes(value);
}

export function isManualLedgerKind(value: string): value is TaxLedgerKind {
  return (MANUAL_LEDGER_KINDS as readonly string[]).includes(value);
}

export function isWizardLedgerKind(value: string): boolean {
  return (WIZARD_LEDGER_KINDS as readonly string[]).includes(value);
}

export function ledgerAttachmentForLine(
  line: Pick<TaxLedgerLine, "vault_file_id">,
  vault: TaxVaultFile[],
): TaxVaultFile | null {
  if (!line.vault_file_id) return null;
  return vault.find((file) => file.id === line.vault_file_id) ?? null;
}

export function ledgerLinesForYa(
  ledger: TaxLedgerLine[],
  ya: number,
): TaxLedgerLine[] {
  return ledger
    .filter((line) => line.ya === ya)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description));
}

export function listIncomeImportDocuments(
  docs: ImportListDocument[],
  ledger: ImportLedgerRef[],
  ya = LEDGER_YA,
): IncomeImportItem[] {
  return docs
    .filter(
      (doc) =>
        INCOME_IMPORT_KINDS.has(doc.kind) &&
        !SELF_BILLED_KINDS.has(doc.kind) &&
        issueDateYear(doc.issue_date) === ya &&
        canImportDocument(doc, ledger).ok,
    )
    .map((doc) => ({ doc, canImport: true }));
}

export function listSelfBilledExpenseImportDocuments(
  invoices: SelfBilledExpenseImportInvoice[],
  ledger: ImportLedgerRef[],
  ya = LEDGER_YA,
): SelfBilledExpenseImportItem[] {
  return invoices
    .filter(
      (invoice) =>
        invoice.status === "ready" &&
        issueDateYear(invoice.issue_date) === ya &&
        !ledger.some((line) => line.source_document_id === invoice.id),
    )
    .map((invoice) => ({ invoice, canImport: true }));
}

function parseAmount(value: string): number | null {
  if (value.trim() === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return amount;
}

export function buildManualLedgerLine(
  input: ManualLedgerInput,
  ya = LEDGER_YA,
): ManualLedgerResult {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false, error: "Date is required" };
  }
  if (!input.description.trim()) {
    return { ok: false, error: "Description is required" };
  }
  const amount = parseAmount(input.amount);
  if (amount == null) {
    return { ok: false, error: "Amount is required" };
  }
  if (isWizardLedgerKind(input.kind)) {
    return { ok: false, error: WIZARD_LEDGER_KIND_COPY };
  }
  if (!isManualLedgerKind(input.kind)) {
    return { ok: false, error: "Kind is required" };
  }
  const reliefType = input.relief_type?.trim() ?? "";
  if (input.kind === "relief" && !reliefType) {
    return { ok: false, error: "Relief type is required" };
  }
  const rawHead = input.expense_head?.trim() ?? "";
  if (rawHead && !isExpenseHead(rawHead)) {
    return { ok: false, error: "Unknown expense head" };
  }
  const expenseHead =
    input.kind === "capital_purchase" || rawHead === "capital_purchase"
      ? "capital_purchase"
      : input.kind === "business_expense"
        ? rawHead
        : "";
  const kind =
    expenseHead === "capital_purchase" ? "capital_purchase" : input.kind;
  return {
    ok: true,
    line: {
      id: crypto.randomUUID(),
      ya,
      date: input.date,
      description: input.description.trim(),
      amount,
      kind,
      tax_treatment: taxTreatmentForKind(kind),
      relief_type: kind === "relief" ? reliefType : null,
      source: "manual",
      expense_head: expenseHead,
      statement_description: "",
    },
  };
}
