import type { ReactElement } from "react";
import type { TemplateId } from "@easy-invoice/shared";
import type { PdfDocumentData } from "./types";
import { ClassicPdf } from "./templates/Classic";
import { MinimalPdf } from "./templates/Minimal";
import { ModernPdf } from "./templates/Modern";
import { SelfBilledPdf } from "./templates/SelfBilled";
import { TaxStatementsPdf } from "./templates/TaxStatements";
import {
  TaxComputationPdf,
  TaxEvidenceIndexPdf,
  TaxFieldMapPdf,
  TaxPcbRebateZakatPdf,
  TaxReliefSchedulePdf,
} from "./templates/TaxPack";

export type { PdfDocumentData } from "./types";
export { SelfBilledPdf, type SelfBilledPdfData } from "./templates/SelfBilled";
export {
  TaxStatementsPdf,
  type TaxStatementsPdfData,
} from "./templates/TaxStatements";
export {
  TaxComputationPdf,
  TaxEvidenceIndexPdf,
  TaxFieldMapPdf,
  TaxPcbRebateZakatPdf,
  TaxReliefSchedulePdf,
  type TaxComputationPdfData,
  type TaxEvidenceIndexPdfData,
  type TaxFieldMapPdfData,
  type TaxPcbRebateZakatPdfData,
  type TaxReliefSchedulePdfData,
} from "./templates/TaxPack";

const TEMPLATES: Record<
  TemplateId,
  (props: { data: PdfDocumentData }) => ReactElement
> = {
  classic: ClassicPdf,
  minimal: MinimalPdf,
  modern: ModernPdf,
};

export function getSelfBilledPdfDocument(
  data: import("./templates/SelfBilled").SelfBilledPdfData,
): ReactElement {
  return SelfBilledPdf({ data });
}

export function getTaxStatementsPdfDocument(
  data: import("./templates/TaxStatements").TaxStatementsPdfData,
): ReactElement {
  return TaxStatementsPdf({ data });
}

export function getTaxComputationPdfDocument(
  data: import("./templates/TaxPack").TaxComputationPdfData,
): ReactElement {
  return TaxComputationPdf({ data });
}

export function getTaxReliefSchedulePdfDocument(
  data: import("./templates/TaxPack").TaxReliefSchedulePdfData,
): ReactElement {
  return TaxReliefSchedulePdf({ data });
}

export function getTaxFieldMapPdfDocument(
  data: import("./templates/TaxPack").TaxFieldMapPdfData,
): ReactElement {
  return TaxFieldMapPdf({ data });
}

export function getTaxPcbRebateZakatPdfDocument(
  data: import("./templates/TaxPack").TaxPcbRebateZakatPdfData,
): ReactElement {
  return TaxPcbRebateZakatPdf({ data });
}

export function getTaxEvidenceIndexPdfDocument(
  data: import("./templates/TaxPack").TaxEvidenceIndexPdfData,
): ReactElement {
  return TaxEvidenceIndexPdf({ data });
}

export function getPdfDocument(
  templateId: TemplateId,
  data: PdfDocumentData,
): ReactElement {
  const Template = TEMPLATES[templateId] ?? ClassicPdf;
  return Template({ data });
}
