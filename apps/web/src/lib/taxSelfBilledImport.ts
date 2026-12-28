import { calculateSelfBilledTotals } from "@yisuan/shared";
import { isExpenseHead } from "@yisuan/tax";
import type { SelfBilledPdfData } from "@yisuan/pdf";
import { buildPdfFilename, renderSelfBilledPdfBlob } from "./downloadPdf";
import { isBusinessOwnedByMe } from "./localCatalog";
import {
  OTHER_PARTY_IMPORT_BLOCKED,
  issueDateYear,
  type ImportLedgerRef,
} from "./taxImport";
import {
  deleteTaxVaultFile,
  loadTaxState,
  saveLedgerLine,
  type TaxLedgerLine,
  type TaxVaultFile,
} from "./taxStorage";
import {
  deleteTaxUpload,
  persistUploadedTaxVaultFile,
  uploadTaxFile,
  type TaxUploadResult,
} from "./taxUploads";

export const FORM_BE_SELF_BILLED_IMPORT_BLOCKED =
  "Self-billed expense import needs Form B. Select business income in the tax wizard before importing.";

export type SelfBilledExpenseInvoice = SelfBilledPdfData & {
  id: string;
  status: "draft" | "ready";
  total_payable_amount?: number;
  business_id?: string | null;
};

export type CanImportSelfBilledResult =
  | { ok: true }
  | { ok: false; reason: string; existingLineId?: string };

export type ImportedSelfBilledExpenseLine = TaxLedgerLine & {
  kind: "business_expense" | "capital_purchase";
  tax_treatment: "taxable";
  source: "invoice_import";
  source_document_id: string;
  vault_file_id: string;
};

export type ImportSelfBilledResult =
  | { ok: true; line: ImportedSelfBilledExpenseLine }
  | { ok: false; reason: string; existingLineId?: string };

export type SelfBilledImportDeps = {
  renderPdf?: (invoice: SelfBilledExpenseInvoice) => Promise<Blob>;
  uploadPdf?: (
    file: File,
    options: { ya: string; category: string },
  ) => Promise<TaxUploadResult>;
  saveVaultFile?: (file: TaxVaultFile) => Promise<void>;
  saveLedgerLine?: (line: TaxLedgerLine) => Promise<void>;
  deleteVaultFile?: (id: string) => Promise<void>;
};

export function selfBilledExpenseAmount(invoice: {
  line_items: SelfBilledExpenseInvoice["line_items"];
  totals?: SelfBilledExpenseInvoice["totals"];
  total_payable_amount?: number;
}): number {
  if (invoice.totals?.total_payable_amount != null) {
    return invoice.totals.total_payable_amount;
  }
  if (invoice.total_payable_amount != null) {
    return invoice.total_payable_amount;
  }
  return calculateSelfBilledTotals(invoice.line_items).total_payable_amount;
}

export function canImportSelfBilledExpense(
  invoice: { id: string; status: string },
  ledger: ImportLedgerRef[],
): CanImportSelfBilledResult {
  if (invoice.status !== "ready") {
    return {
      ok: false,
      reason: "Only ready self-billed invoices can be imported",
    };
  }
  const existing = ledger.find((line) => line.source_document_id === invoice.id);
  if (existing) {
    return {
      ok: false,
      reason: "Already imported",
      existingLineId: existing.id,
    };
  }
  return { ok: true };
}

export function buildImportedSelfBilledExpenseLine(
  invoice: {
    id: string;
    number: string;
    issue_date: string;
    line_items: SelfBilledExpenseInvoice["line_items"];
    totals?: SelfBilledExpenseInvoice["totals"];
    total_payable_amount?: number;
    expense_head?: string;
  },
  ya: number,
  vaultFileId: string,
): ImportedSelfBilledExpenseLine {
  const expenseHead = isExpenseHead(invoice.expense_head)
    ? invoice.expense_head
    : "";
  const kind =
    expenseHead === "capital_purchase" ? "capital_purchase" : "business_expense";
  return {
    id: crypto.randomUUID(),
    ya,
    date: invoice.issue_date,
    description: `self-billed ${invoice.number}`,
    amount: selfBilledExpenseAmount(invoice),
    kind,
    tax_treatment: "taxable",
    source: "invoice_import",
    source_document_id: invoice.id,
    vault_file_id: vaultFileId,
    expense_head: expenseHead,
    statement_description: "",
  };
}

async function defaultRenderPdf(
  invoice: SelfBilledExpenseInvoice,
): Promise<Blob> {
  return renderSelfBilledPdfBlob({
    ...invoice,
    totals: invoice.totals ?? calculateSelfBilledTotals(invoice.line_items),
  });
}

async function defaultDeleteVaultFile(id: string): Promise<void> {
  try {
    await deleteTaxUpload(id);
  } catch {
    // Continue so vault metadata can still be removed.
  }
  await deleteTaxVaultFile(id);
}

export async function importSelfBilledAsBusinessExpense(
  invoice: SelfBilledExpenseInvoice,
  ya = 2026,
  deps: SelfBilledImportDeps = {},
): Promise<ImportSelfBilledResult> {
  if (issueDateYear(invoice.issue_date) !== ya) {
    return { ok: false, reason: `Only YA ${ya} documents can be imported` };
  }
  if (!isBusinessOwnedByMe(invoice.business_id)) {
    return { ok: false, reason: OTHER_PARTY_IMPORT_BLOCKED };
  }
  const state = loadTaxState();
  const year = state.years.find((item) => item.ya === ya);
  if (!year?.has_business) {
    return { ok: false, reason: FORM_BE_SELF_BILLED_IMPORT_BLOCKED };
  }
  const check = canImportSelfBilledExpense(invoice, state.ledger);
  if (!check.ok) return check;

  const renderPdf = deps.renderPdf ?? defaultRenderPdf;
  const uploadPdf = deps.uploadPdf ?? uploadTaxFile;
  const persistVault = deps.saveVaultFile ?? persistUploadedTaxVaultFile;
  const persistLedger = deps.saveLedgerLine ?? saveLedgerLine;
  const removeVault = deps.deleteVaultFile ?? defaultDeleteVaultFile;

  const blob = await renderPdf(invoice);
  const filename = buildPdfFilename(invoice.number, invoice.issue_date);
  const file = new File([blob], filename, { type: "application/pdf" });
  const uploaded = await uploadPdf(file, {
    ya: String(ya),
    category: "business-expense",
  });
  const amount = selfBilledExpenseAmount(invoice);
  const description = `self-billed ${invoice.number}`;
  const vaultFile: TaxVaultFile = {
    id: uploaded.id,
    ya,
    original_filename: filename,
    mime_type: "application/pdf",
    category: "business-expense",
    relief_type: null,
    date: invoice.issue_date,
    amount,
    description,
    storage_path: uploaded.relativePath,
    expense_head: isExpenseHead(invoice.expense_head) ? invoice.expense_head : "",
  };

  try {
    if (deps.saveVaultFile) {
      await persistVault(vaultFile);
    } else {
      await persistUploadedTaxVaultFile(vaultFile);
    }
  } catch (error) {
    try {
      await removeVault(uploaded.id);
    } catch {
      // Keep the original vault error.
    }
    throw error instanceof Error ? error : new Error(String(error));
  }

  const line = buildImportedSelfBilledExpenseLine(invoice, ya, uploaded.id);
  try {
    await persistLedger(line);
  } catch (error) {
    try {
      await removeVault(uploaded.id);
    } catch {
      // Keep the original ledger error.
    }
    throw error instanceof Error ? error : new Error(String(error));
  }

  return { ok: true, line };
}
