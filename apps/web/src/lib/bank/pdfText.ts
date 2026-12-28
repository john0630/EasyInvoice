import type { PdfTextItem } from "./types";

type TextContentItem = { str?: string; transform?: number[]; width?: number };

/** The slice of the pdf.js API this module needs, so Node tests can pass the legacy build. */
export type PdfjsLike = {
  getDocument: (src: { data: Uint8Array }) => {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{
        getTextContent: () => Promise<{ items: unknown[] }>;
      }>;
      destroy?: () => Promise<void>;
    }>;
  };
};

export async function extractPdfTextItems(
  data: ArrayBuffer | Uint8Array,
  pdfjs: PdfjsLike,
): Promise<PdfTextItem[]> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const pdf = await pdfjs.getDocument({ data: bytes }).promise;
  const items: PdfTextItem[] = [];
  try {
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      for (const raw of content.items as TextContentItem[]) {
        if (typeof raw.str !== "string" || raw.str.trim() === "" || !raw.transform) continue;
        items.push({
          page: pageNo,
          x: raw.transform[4],
          y: raw.transform[5],
          width: raw.width ?? 0,
          str: raw.str,
        });
      }
    }
  } finally {
    await pdf.destroy?.();
  }
  return items;
}

/** Plain text per page, top to bottom, for the AI extraction fallback and receipt reading. */
export function itemsToPageText(items: PdfTextItem[]): string[] {
  const pages = new Map<number, PdfTextItem[]>();
  for (const item of items) {
    const list = pages.get(item.page) ?? [];
    list.push(item);
    pages.set(item.page, list);
  }
  return [...pages.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, list]) => {
      const sorted = [...list].sort((a, b) => b.y - a.y || a.x - b.x);
      const lines: string[] = [];
      let lastY: number | null = null;
      let current: string[] = [];
      for (const item of sorted) {
        if (lastY != null && Math.abs(lastY - item.y) > 1.5) {
          lines.push(current.join("  "));
          current = [];
        }
        current.push(item.str.trim());
        lastY = item.y;
      }
      if (current.length) lines.push(current.join("  "));
      return lines.join("\n");
    });
}
