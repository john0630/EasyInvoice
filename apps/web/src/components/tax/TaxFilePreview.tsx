import { useEffect, useState } from "react";
import { useBackdropClose } from "@/hooks/useBackdropClose";
import { formatRm } from "@/lib/taxDashboard";
import type { TaxVaultFile } from "@/lib/taxStorage";
import { fetchTaxUpload } from "@/lib/taxUploads";

type PreviewState =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "error"; message: string };

function previewKind(file: TaxVaultFile): "pdf" | "image" | "other" {
  const mime = file.mime_type.toLowerCase();
  const name = file.original_filename.toLowerCase();
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (mime.startsWith("image/") || /\.(png|jpe?g|gif|webp)$/.test(name)) return "image";
  return "other";
}

export function TaxFilePreview({
  file,
  onClose,
}: {
  file: TaxVaultFile;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<PreviewState>({ status: "loading" });
  const backdrop = useBackdropClose(onClose);
  const kind = previewKind(file);

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    setPreview({ status: "loading" });
    fetchTaxUpload(file.id)
      .then((blob) => {
        if (cancelled) return;
        const typed =
          kind === "pdf" && blob.type !== "application/pdf"
            ? new Blob([blob], { type: "application/pdf" })
            : blob;
        url = URL.createObjectURL(typed);
        setPreview({ status: "ready", url });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPreview({
          status: "error",
          message: error instanceof Error ? error.message : "Could not load the file",
        });
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.id, kind]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const details = [
    file.date,
    file.amount != null ? formatRm(file.amount) : null,
    file.description || null,
  ].filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4"
      {...backdrop}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tax-file-preview-title"
        className="flex h-[90vh] w-full max-w-4xl flex-col rounded-lg bg-white shadow-lg"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="min-w-0">
            <h2
              id="tax-file-preview-title"
              className="truncate text-base font-semibold text-slate-900"
            >
              {file.original_filename}
            </h2>
            {details.length > 0 ? (
              <p className="text-xs text-slate-500">{details.join(" · ")}</p>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {preview.status === "ready" ? (
              <>
                <a
                  href={preview.url}
                  download={file.original_filename}
                  className="text-sm border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50"
                >
                  Download
                </a>
                <a
                  href={preview.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50"
                >
                  Open in new tab
                </a>
              </>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="text-sm border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50"
            >
              Close
            </button>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-slate-100">
          {preview.status === "loading" ? (
            <p className="text-sm text-slate-500">Loading preview…</p>
          ) : preview.status === "error" ? (
            <p className="px-4 text-sm text-red-700">{preview.message}</p>
          ) : kind === "pdf" ? (
            <iframe
              title={file.original_filename}
              src={preview.url}
              className="h-full w-full border-0"
            />
          ) : kind === "image" ? (
            <img
              src={preview.url}
              alt={file.description || file.original_filename}
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <p className="px-4 text-sm text-slate-600">
              This file type cannot be previewed here. Use Download to open it.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
