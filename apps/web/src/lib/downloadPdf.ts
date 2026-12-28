import { pdf, type DocumentProps } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import {
  getPdfDocument,
  getSelfBilledPdfDocument,
  getTaxComputationPdfDocument,
  getTaxEvidenceIndexPdfDocument,
  getTaxFieldMapPdfDocument,
  getTaxPcbRebateZakatPdfDocument,
  getTaxReliefSchedulePdfDocument,
  getTaxStatementsPdfDocument,
  type PdfDocumentData,
  type SelfBilledPdfData,
  type TaxComputationPdfData,
  type TaxEvidenceIndexPdfData,
  type TaxFieldMapPdfData,
  type TaxPcbRebateZakatPdfData,
  type TaxReliefSchedulePdfData,
  type TaxStatementsPdfData,
} from "@yisuan/pdf";
import type { TemplateId } from "@yisuan/shared";

export function buildPdfFilename(documentNumber: string, issueDate: string): string {
  const safeNumber = (documentNumber.trim() || "draft").replace(/[/\\?%*:|"<>]/g, "-");
  const safeDate = issueDate.trim() || new Date().toISOString().slice(0, 10);
  return `${safeNumber}-${safeDate}.pdf`;
}

export async function renderPdfBlob(
  templateId: TemplateId,
  data: PdfDocumentData,
): Promise<Blob> {
  const doc = getPdfDocument(templateId, data) as ReactElement<DocumentProps>;
  return pdf(doc).toBlob();
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function renderSelfBilledPdfBlob(
  data: SelfBilledPdfData,
): Promise<Blob> {
  const doc = getSelfBilledPdfDocument(data) as ReactElement<DocumentProps>;
  return pdf(doc).toBlob();
}

export async function downloadSelfBilledPdf(
  data: SelfBilledPdfData,
  filename: string,
): Promise<void> {
  const blob = await renderSelfBilledPdfBlob(data);
  triggerBlobDownload(blob, filename);
}

export async function downloadTaxStatementsPdf(
  data: TaxStatementsPdfData,
  filename: string,
): Promise<void> {
  const doc = getTaxStatementsPdfDocument(data) as ReactElement<DocumentProps>;
  const blob = await pdf(doc).toBlob();
  triggerBlobDownload(blob, filename);
}

export function renderPdfDocumentBlob(doc: ReactElement): Promise<Blob> {
  return pdf(doc as ReactElement<DocumentProps>).toBlob();
}

async function downloadPdfDocument(
  doc: ReactElement<DocumentProps>,
  filename: string,
): Promise<void> {
  const blob = await renderPdfDocumentBlob(doc);
  triggerBlobDownload(blob, filename);
}

export async function downloadTaxComputationPdf(
  data: TaxComputationPdfData,
  filename: string,
): Promise<void> {
  await downloadPdfDocument(
    getTaxComputationPdfDocument(data) as ReactElement<DocumentProps>,
    filename,
  );
}

export async function downloadTaxReliefSchedulePdf(
  data: TaxReliefSchedulePdfData,
  filename: string,
): Promise<void> {
  await downloadPdfDocument(
    getTaxReliefSchedulePdfDocument(data) as ReactElement<DocumentProps>,
    filename,
  );
}

export async function downloadTaxFieldMapPdf(
  data: TaxFieldMapPdfData,
  filename: string,
): Promise<void> {
  await downloadPdfDocument(
    getTaxFieldMapPdfDocument(data) as ReactElement<DocumentProps>,
    filename,
  );
}

export async function downloadTaxPcbRebateZakatPdf(
  data: TaxPcbRebateZakatPdfData,
  filename: string,
): Promise<void> {
  await downloadPdfDocument(
    getTaxPcbRebateZakatPdfDocument(data) as ReactElement<DocumentProps>,
    filename,
  );
}

export async function downloadTaxEvidenceIndexPdf(
  data: TaxEvidenceIndexPdfData,
  filename: string,
): Promise<void> {
  await downloadPdfDocument(
    getTaxEvidenceIndexPdfDocument(data) as ReactElement<DocumentProps>,
    filename,
  );
}

export async function downloadPdf(
  templateId: TemplateId,
  data: PdfDocumentData,
  filename: string,
): Promise<void> {
  const blob = await renderPdfBlob(templateId, data);
  triggerBlobDownload(blob, filename);
}
