import JSZip from "jszip";
import { calculateTotals, type DocumentFormData } from "@easy-invoice/shared";
import { sellerFromSettings } from "@/lib/documentDefaults";
import {
  businessToSeller,
  listBusinesses,
  type SellerInfo,
} from "@/lib/localCatalog";
import { getLocalDocument } from "@/lib/localStorage";
import { isSupabaseConfigured, type OrganizationSettings } from "@/lib/supabase";
import {
  buildPdfFilename,
  renderPdfBlob,
  triggerBlobDownload,
} from "@/lib/downloadPdf";

export type DocumentPdfSource = { form: DocumentFormData; seller: SellerInfo };

/** Seller shown on a document: its saved business in local mode, otherwise the organisation. */
export function resolveDocumentSeller(
  docId: string,
  orgId: string | null,
  settings: OrganizationSettings | null,
): SellerInfo {
  if (isSupabaseConfigured && orgId !== "local") {
    return sellerFromSettings(settings);
  }
  const local = getLocalDocument(docId);
  if (local?.business_id) {
    const business = listBusinesses().find((b) => b.id === local.business_id);
    if (business) return businessToSeller(business);
  }
  return sellerFromSettings(settings);
}

export async function renderDocumentPdf({
  form,
  seller,
}: DocumentPdfSource): Promise<Blob> {
  const totals = calculateTotals(form.line_items);
  return renderPdfBlob(form.template_id, {
    ...form,
    ...seller,
    totals,
    amount_paid: form.amount_paid ?? totals.grand_total,
  });
}

function uniqueZipFilename(base: string, used: Set<string>): string {
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  const stem = base.replace(/\.pdf$/i, "");
  let n = 2;
  while (used.has(`${stem}-${n}.pdf`)) n++;
  const unique = `${stem}-${n}.pdf`;
  used.add(unique);
  return unique;
}

export async function downloadDocumentPdfs(
  items: DocumentPdfSource[],
): Promise<void> {
  if (items.length === 0) return;

  if (items.length === 1) {
    const { form } = items[0];
    const blob = await renderDocumentPdf(items[0]);
    triggerBlobDownload(blob, buildPdfFilename(form.number, form.issue_date));
    return;
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of items) {
    const blob = await renderDocumentPdf(item);
    const filename = uniqueZipFilename(
      buildPdfFilename(item.form.number, item.form.issue_date),
      usedNames,
    );
    zip.file(filename, blob);
  }

  const zipBlob = await zip.generateAsync({ type: "blob" });
  triggerBlobDownload(
    zipBlob,
    `documents-${new Date().toISOString().slice(0, 10)}.zip`,
  );
}
