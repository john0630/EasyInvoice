import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { NavIcon } from "@/components/nav/NavIcon";
import { SlideOver } from "@/components/SlideOver";
import { RELIEF_SPEND_FIELDS } from "@/lib/taxProfileDefaults";
import type { TaxVaultFile } from "@/lib/taxStorage";
import { TAX_UPLOAD_CATEGORIES, fetchTaxUpload } from "@/lib/taxUploads";
import type { ClassificationInput } from "@/lib/taxVaultClassify";
import { VAULT_CATEGORY_LABELS, vaultFileType } from "@/lib/taxVaultPage";

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/30";

const CATEGORY_HINTS: Record<string, string> = {
  "business-income": "Adds a business income line to the ledger.",
  "business-expense": "Adds a business expense line to the ledger.",
  "tax-relief": "Adds a relief line to the ledger.",
  personal: "Recorded as personal spending. Not claimable.",
  supporting: "Kept as evidence only. No ledger line.",
};

type PreviewState =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "error"; message: string };

function VaultFilePreview({ file }: { file: TaxVaultFile }) {
  const [state, setState] = useState<PreviewState>({ status: "loading" });
  const type = vaultFileType(file);

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    setState({ status: "loading" });
    fetchTaxUpload(file.id)
      .then((blob) => {
        if (cancelled) return;
        const typed = blob.type ? blob : new Blob([blob], { type: file.mime_type });
        url = URL.createObjectURL(typed);
        setState({ status: "ready", url });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({
          status: "error",
          message: error instanceof Error ? error.message : "Preview failed",
        });
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.id, file.mime_type]);

  if (state.status === "loading") {
    return (
      <div className="flex h-full min-h-72 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">
        Loading preview…
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="flex h-full min-h-72 flex-col items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-6 text-center">
        <NavIcon name="alert" className="h-6 w-6 text-amber-600" />
        <p className="text-sm font-semibold text-amber-900">
          {state.message === "Upload not found" ? "The file is missing from storage" : state.message}
        </p>
        <p className="text-xs leading-5 text-amber-800">
          The record is still here, but the file itself could not be loaded. Upload the receipt
          again so it can be previewed and included in the MyTax pack zip.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-72 flex-col gap-2">
      {type === "image" ? (
        <div className="flex flex-1 items-center justify-center overflow-auto rounded-xl bg-slate-100 p-2">
          <img
            src={state.url}
            alt={file.description || file.original_filename}
            className="max-h-full max-w-full object-contain"
          />
        </div>
      ) : type === "pdf" ? (
        <iframe
          src={state.url}
          title={`Preview of ${file.original_filename}`}
          className="min-h-[60vh] w-full flex-1 rounded-xl border border-slate-200 bg-slate-100"
        />
      ) : (
        <div className="flex flex-1 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">
          No preview for this file type.
        </div>
      )}
      <a
        href={state.url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 self-start text-xs font-medium text-brand hover:underline"
      >
        <NavIcon name="external" className="h-3.5 w-3.5" />
        Open in new tab
      </a>
    </div>
  );
}

export function VaultFilePanel({
  file,
  form,
  busy,
  ledgerLineId,
  onChange,
  onSubmit,
  onDelete,
  onClose,
}: {
  file: TaxVaultFile;
  form: ClassificationInput;
  busy: boolean;
  ledgerLineId: string | null;
  onChange: (patch: Partial<ClassificationInput>) => void;
  onSubmit: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const amountOptional = form.category === "supporting";
  const classified = Boolean(file.category);

  return (
    <SlideOver
      title={classified ? "Evidence file" : "Classify file"}
      description={<span className="break-all">{file.original_filename}</span>}
      onClose={onClose}
      width="max-w-5xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-60"
            >
              <NavIcon name="trash" className="h-4 w-4" />
              Delete
            </button>
            {ledgerLineId ? (
              <Link
                to={`/tax/ledger#ledger-line-${ledgerLineId}`}
                className="text-sm font-medium text-slate-600 hover:text-brand"
              >
                View ledger line →
              </Link>
            ) : null}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="vault-classify-form"
              disabled={busy}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
            >
              {busy ? "Saving…" : classified ? "Save changes" : "Save classification"}
            </button>
          </div>
        </div>
      }
    >
      <div className="grid gap-5 md:h-full md:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="order-2 md:order-1">
          <VaultFilePreview file={file} />
        </div>
        <form
          id="vault-classify-form"
          className="order-1 space-y-3 md:order-2"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Category</span>
            <select
              className={inputClass}
              value={form.category}
              onChange={(event) =>
                onChange({
                  category: event.target.value,
                  relief_type: event.target.value === "tax-relief" ? form.relief_type : "",
                })
              }
              required
            >
              <option value="">Select category</option>
              {TAX_UPLOAD_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {VAULT_CATEGORY_LABELS[category]}
                </option>
              ))}
            </select>
            {CATEGORY_HINTS[form.category] ? (
              <span className="mt-1 block text-xs text-slate-500">
                {CATEGORY_HINTS[form.category]}
              </span>
            ) : null}
          </label>
          {form.category === "tax-relief" ? (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Relief type</span>
              <select
                className={inputClass}
                value={form.relief_type}
                onChange={(event) => onChange({ relief_type: event.target.value })}
                required
              >
                <option value="">Select relief type</option>
                {RELIEF_SPEND_FIELDS.map((field) => (
                  <option key={field.key} value={field.key}>
                    {field.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Description</span>
            <input
              type="text"
              className={inputClass}
              placeholder="What is this receipt for?"
              value={form.description}
              onChange={(event) => onChange({ description: event.target.value })}
              required
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Date</span>
              <input
                type="date"
                className={inputClass}
                value={form.date}
                onChange={(event) => onChange({ date: event.target.value })}
                required
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">
                Amount (RM)
                {amountOptional ? (
                  <span className="font-normal text-slate-400"> optional</span>
                ) : null}
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                className={inputClass}
                value={form.amount}
                onChange={(event) => onChange({ amount: event.target.value })}
                required={!amountOptional}
              />
            </label>
          </div>
        </form>
      </div>
    </SlideOver>
  );
}
