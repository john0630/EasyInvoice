import { buildPdfFilename } from "./downloadPdf";
import {
  renderDocumentPdf,
  type DocumentPdfSource,
} from "./bulkDownloadDocuments";
import {
  deleteTaxVaultFile,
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

export const INVOICE_EVIDENCE_CATEGORY = "business-income";

export type InvoiceEvidenceDeps = {
  renderPdf?: (source: DocumentPdfSource) => Promise<Blob>;
  uploadPdf?: (
    file: File,
    options: { ya: string; category: string },
  ) => Promise<TaxUploadResult>;
  saveVaultFile?: (file: TaxVaultFile) => Promise<void>;
  saveLedgerLine?: (line: TaxLedgerLine) => Promise<void>;
  deleteVaultFile?: (id: string) => Promise<void>;
};

/** An imported invoice line whose source document exists in the app but has no vault PDF yet. */
export function needsInvoiceEvidence(line: TaxLedgerLine): boolean {
  return (
    line.source === "invoice_import" &&
    line.kind === "business_income" &&
    Boolean(line.source_document_id) &&
    !line.vault_file_id
  );
}

export function invoiceLinesMissingEvidence(
  ledger: TaxLedgerLine[],
  ya: number,
): TaxLedgerLine[] {
  return ledger.filter((line) => line.ya === ya && needsInvoiceEvidence(line));
}

async function defaultDeleteVaultFile(id: string): Promise<void> {
  try {
    await deleteTaxUpload(id);
  } catch {
    // Continue so vault metadata can still be removed.
  }
  await deleteTaxVaultFile(id);
}

export async function attachInvoiceEvidence(
  line: TaxLedgerLine,
  source: DocumentPdfSource,
  deps: InvoiceEvidenceDeps = {},
): Promise<TaxLedgerLine> {
  const renderPdf = deps.renderPdf ?? renderDocumentPdf;
  const uploadPdf = deps.uploadPdf ?? uploadTaxFile;
  const persistVault = deps.saveVaultFile ?? persistUploadedTaxVaultFile;
  const persistLedger = deps.saveLedgerLine ?? saveLedgerLine;
  const removeVault = deps.deleteVaultFile ?? defaultDeleteVaultFile;

  const blob = await renderPdf(source);
  const filename = buildPdfFilename(source.form.number, source.form.issue_date);
  const file = new File([blob], filename, { type: "application/pdf" });
  const uploaded = await uploadPdf(file, {
    ya: String(line.ya),
    category: INVOICE_EVIDENCE_CATEGORY,
  });
  await persistVault({
    id: uploaded.id,
    ya: line.ya,
    original_filename: filename,
    mime_type: "application/pdf",
    category: INVOICE_EVIDENCE_CATEGORY,
    relief_type: null,
    date: line.date,
    amount: line.amount,
    description: line.description,
    storage_path: uploaded.relativePath,
  });

  const updated = { ...line, vault_file_id: uploaded.id };
  try {
    await persistLedger(updated);
  } catch (error) {
    try {
      await removeVault(uploaded.id);
    } catch {
      // Keep the original ledger error.
    }
    throw error instanceof Error ? error : new Error(String(error));
  }
  return updated;
}

export type AttachMissingResult = {
  attached: number;
  failed: { line: TaxLedgerLine; reason: string }[];
};

export async function attachMissingInvoiceEvidence(
  ledger: TaxLedgerLine[],
  ya: number,
  loadSource: (documentId: string) => Promise<DocumentPdfSource | null>,
  deps: InvoiceEvidenceDeps = {},
): Promise<AttachMissingResult> {
  const result: AttachMissingResult = { attached: 0, failed: [] };
  for (const line of invoiceLinesMissingEvidence(ledger, ya)) {
    try {
      const source = await loadSource(line.source_document_id!);
      if (!source) {
        result.failed.push({ line, reason: "Source document not found" });
        continue;
      }
      await attachInvoiceEvidence(line, source, deps);
      result.attached += 1;
    } catch (error) {
      result.failed.push({
        line,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return result;
}
