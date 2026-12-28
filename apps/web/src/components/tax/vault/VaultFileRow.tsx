import { Link } from "react-router-dom";
import { expenseHeadLabel } from "@yisuan/tax";
import { NavIcon } from "@/components/nav/NavIcon";
import { formatRm } from "@/lib/taxDashboard";
import type { TaxVaultFile } from "@/lib/taxStorage";
import type { TaxUploadCategory } from "@/lib/taxUploads";
import {
  VAULT_CATEGORY_LABELS,
  vaultFileType,
  vaultReliefLabel,
  type VaultFileType,
} from "@/lib/taxVaultPage";

export const VAULT_ROW_GRID =
  "md:grid md:grid-cols-[2.5rem_minmax(0,1fr)_6.5rem_9rem_8rem_7rem] md:items-center md:gap-4";

const CATEGORY_BADGE: Record<TaxUploadCategory | "", string> = {
  "": "bg-amber-50 text-amber-700 ring-amber-200",
  "business-income": "bg-emerald-50 text-emerald-700 ring-emerald-200",
  "business-expense": "bg-rose-50 text-rose-700 ring-rose-200",
  "tax-relief": "bg-blue-50 text-blue-700 ring-blue-200",
  personal: "bg-slate-100 text-slate-600 ring-slate-200",
  supporting: "bg-violet-50 text-violet-700 ring-violet-200",
};

const TYPE_ICON: Record<VaultFileType, { label: string; className: string }> = {
  pdf: { label: "PDF", className: "bg-rose-50 text-rose-600" },
  image: { label: "IMG", className: "bg-sky-50 text-sky-600" },
  other: { label: "FILE", className: "bg-slate-100 text-slate-500" },
};

export function VaultFileRow({
  file,
  ledgerLineId,
  active,
  deleting,
  onOpen,
  onDelete,
}: {
  file: TaxVaultFile;
  ledgerLineId: string | null;
  active: boolean;
  deleting: boolean;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const type = TYPE_ICON[vaultFileType(file)];
  const category = (file.category || "") as TaxUploadCategory | "";
  const details = [
    file.expense_head ? expenseHeadLabel(file.expense_head) : null,
    file.relief_type ? vaultReliefLabel(file.relief_type) : null,
  ].filter(Boolean);
  const title = file.description || file.original_filename;

  return (
    <li
      className={`px-4 py-3 transition-colors ${active ? "bg-blue-50/60" : "hover:bg-slate-50/70"}`}
    >
      <div className={`flex items-start gap-3 ${VAULT_ROW_GRID}`}>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold ${type.className}`}
        >
          {type.label}
        </span>

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onOpen}
            className="line-clamp-2 max-w-full text-left font-medium text-slate-900 hover:text-brand md:line-clamp-1 md:break-all"
          >
            {title}
          </button>
          <p className="truncate text-xs text-slate-500">
            {file.description ? file.original_filename : null}
            {file.description && details.length > 0 ? " · " : null}
            {details.join(" · ")}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs md:hidden">
            <span
              className={`inline-flex rounded-full px-2 py-0.5 font-medium ring-1 ring-inset ${CATEGORY_BADGE[category]}`}
            >
              {VAULT_CATEGORY_LABELS[category]}
            </span>
            <span className="tabular-nums text-slate-500">{file.date ?? "No date"}</span>
            {file.amount != null ? (
              <span className="font-semibold tabular-nums text-slate-900">
                {formatRm(file.amount)}
              </span>
            ) : null}
          </div>
        </div>

        <span className="hidden text-sm tabular-nums text-slate-500 md:block">
          {file.date ?? "No date"}
        </span>
        <span className="hidden md:block">
          <span
            className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${CATEGORY_BADGE[category]}`}
          >
            {VAULT_CATEGORY_LABELS[category]}
          </span>
        </span>
        <span className="hidden text-right text-sm font-semibold tabular-nums text-slate-900 md:block">
          {file.amount != null ? formatRm(file.amount) : "—"}
        </span>

        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={onOpen}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                category
                  ? "text-brand hover:bg-blue-50"
                  : "bg-amber-500 text-white hover:bg-amber-600"
              }`}
            >
              {category ? "Open" : "Classify"}
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={deleting}
              aria-label={deleting ? "Deleting…" : `Delete ${file.original_filename}`}
              title="Delete file"
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
            >
              <NavIcon name="trash" className="h-4 w-4" />
            </button>
          </span>
          {ledgerLineId ? (
            <Link
              to={`/tax/ledger#ledger-line-${ledgerLineId}`}
              className="whitespace-nowrap text-[11px] font-medium text-slate-500 hover:text-brand"
            >
              Ledger line →
            </Link>
          ) : null}
        </div>
      </div>
    </li>
  );
}
