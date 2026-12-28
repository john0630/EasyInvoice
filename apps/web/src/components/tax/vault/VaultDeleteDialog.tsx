import { useEffect, useRef } from "react";
import { useBackdropClose } from "@/hooks/useBackdropClose";
import { formatRm } from "@/lib/taxDashboard";
import type { TaxLedgerLine, TaxVaultFile } from "@/lib/taxStorage";

export function VaultDeleteDialog({
  file,
  linkedLines,
  deleting,
  onCancel,
  onConfirm,
}: {
  file: TaxVaultFile;
  linkedLines: TaxLedgerLine[];
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const backdrop = useBackdropClose(onCancel);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  useEffect(() => {
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onCancelRef.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  return (
    <div
      className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 px-4"
      {...backdrop}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="vault-delete-title"
        aria-describedby="vault-delete-body"
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
      >
        <h2 id="vault-delete-title" className="text-lg font-semibold text-slate-900">
          Delete this file?
        </h2>
        <div id="vault-delete-body" className="mt-2 space-y-3 text-sm text-slate-600">
          <p>
            <span className="font-medium text-slate-800 break-all">{file.original_filename}</span>{" "}
            will be removed from the vault and from storage. This cannot be undone.
          </p>
          {linkedLines.length > 0 ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
              <p className="font-medium text-rose-800">
                {linkedLines.length === 1
                  ? "This also deletes its ledger line:"
                  : `This also deletes ${linkedLines.length} ledger lines:`}
              </p>
              <ul className="mt-1.5 space-y-1 text-rose-700">
                {linkedLines.map((line) => (
                  <li key={line.id} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">
                      {line.date} · {line.description}
                    </span>
                    <span className="shrink-0 tabular-nums">{formatRm(line.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
          >
            {deleting ? "Deleting…" : "Delete file"}
          </button>
        </div>
      </div>
    </div>
  );
}
