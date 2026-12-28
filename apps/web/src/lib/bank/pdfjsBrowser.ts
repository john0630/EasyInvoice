import type { PdfjsLike } from "./pdfText";

let loaded: Promise<typeof import("pdfjs-dist")> | null = null;

async function loadPdfjs(): Promise<typeof import("pdfjs-dist")> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

export function browserPdfjs(): Promise<PdfjsLike> {
  loaded ??= loadPdfjs();
  return loaded as unknown as Promise<PdfjsLike>;
}

/** Renders the first page of a PDF to a PNG data URL, for reading scanned receipts. */
export async function renderPdfFirstPage(data: ArrayBuffer, scale = 1.5): Promise<string> {
  loaded ??= loadPdfjs();
  const pdfjs = await loaded;
  const task = pdfjs.getDocument({ data: new Uint8Array(data) });
  const pdf = await task.promise;
  try {
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available");
    await page.render({ canvasContext: context, viewport, canvas }).promise;
    return canvas.toDataURL("image/png");
  } finally {
    await task.destroy();
  }
}
