import type { ReactElement } from "react";
import type { TemplateId } from "@easy-invoice/shared";
import type { PdfDocumentData } from "./types";
import { ClassicPdf } from "./templates/Classic";
import { MinimalPdf } from "./templates/Minimal";
import { ModernPdf } from "./templates/Modern";
import { SelfBilledPdf } from "./templates/SelfBilled";

export type { PdfDocumentData } from "./types";
export { SelfBilledPdf, type SelfBilledPdfData } from "./templates/SelfBilled";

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

export function getPdfDocument(
  templateId: TemplateId,
  data: PdfDocumentData,
): ReactElement {
  const Template = TEMPLATES[templateId] ?? ClassicPdf;
  return Template({ data });
}
