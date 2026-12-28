import { useRef, type ReactNode } from "react";
import { expenseHeadLabel, type TaxAsset, type UsageProfile } from "@yisuan/tax";
import { NavIcon, type NavIconName } from "@/components/nav/NavIcon";
import { Switch } from "@/components/Switch";
import { LedgerLineShareNote } from "@/components/tax/LedgerLineShareNote";
import { ATTACHMENT_ACCEPT } from "@/components/tax/ledger/LedgerLineFields";
import { formatRm } from "@/lib/taxDashboard";
import { LEDGER_KIND_LABELS, formatClaimedAt } from "@/lib/taxLedgerPage";
import { RELIEF_SPEND_FIELDS } from "@/lib/taxProfileDefaults";
import type { TaxLedgerKind, TaxLedgerLine, TaxLedgerSource, TaxVaultFile } from "@/lib/taxStorage";

export const LEDGER_ROW_GRID =
  "md:grid md:grid-cols-[6.5rem_minmax(0,1fr)_9.5rem_8rem_11rem] md:items-start md:gap-4";

const KIND_BADGE: Record<TaxLedgerKind, string> = {
  employment: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  business_income: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  other_income: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  business_expense: "bg-rose-50 text-rose-700 ring-rose-200",
  capital_purchase: "bg-violet-50 text-violet-700 ring-violet-200",
  hp_instalment: "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200",
  relief: "bg-blue-50 text-blue-700 ring-blue-200",
  donation: "bg-teal-50 text-teal-700 ring-teal-200",
  zakat: "bg-teal-50 text-teal-700 ring-teal-200",
  pcb: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  personal: "bg-slate-100 text-slate-600 ring-slate-200",
  drawing: "bg-amber-50 text-amber-700 ring-amber-200",
  capital_introduced: "bg-cyan-50 text-cyan-700 ring-cyan-200",
  investment: "bg-sky-50 text-sky-700 ring-sky-200",
};

const SOURCE_LABELS: Record<TaxLedgerSource, string | null> = {
  manual: null,
  upload: "From upload",
  invoice_import: "Imported invoice",
  bank_statement: "From bank statement",
};

function reliefLabel(key: string): string {
  return RELIEF_SPEND_FIELDS.find((field) => field.key === key)?.label ?? key.replace(/_/g, " ");
}

function IconButton({
  icon,
  label,
  onClick,
  disabled,
  tone = "default",
}: {
  icon: NavIconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "default" | "danger" | "ai";
}) {
  const toneClass =
    tone === "danger"
      ? "hover:bg-rose-50 hover:text-rose-600"
      : tone === "ai"
        ? "hover:bg-violet-50 hover:text-violet-600"
        : "hover:bg-slate-100 hover:text-slate-900";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`rounded-lg p-1.5 text-slate-400 transition-colors disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent ${toneClass}`}
    >
      <NavIcon name={icon} className="h-4 w-4" />
    </button>
  );
}

export function LedgerLineRow({
  line,
  attachment,
  previewUrl,
  profiles,
  assets,
  error,
  claimable,
  claiming,
  analysable,
  analysing,
  canAnalyse,
  deleting,
  editing,
  attaching = false,
  onClaimedChange,
  onAnalyse,
  onAttach,
  onEdit,
  onDelete,
  children,
}: {
  line: TaxLedgerLine;
  attachment: TaxVaultFile | null;
  previewUrl: string;
  profiles: UsageProfile[];
  assets: TaxAsset[];
  error?: string;
  claimable: boolean;
  claiming: boolean;
  analysable: boolean;
  analysing: boolean;
  canAnalyse: boolean;
  deleting: boolean;
  editing: boolean;
  attaching?: boolean;
  onClaimedChange: (claimed: boolean) => void;
  onAnalyse: () => void;
  /** Attaches a receipt, or replaces the one linked now. */
  onAttach?: (file: File) => void;
  onEdit: () => void;
  onDelete: () => void;
  children?: ReactNode;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const unlessDescription = (text: string | null | undefined) =>
    text && text.trim().toLowerCase() !== line.description.trim().toLowerCase() ? text : null;
  const details = [
    analysable ? expenseHeadLabel(line.expense_head) : null,
    unlessDescription(line.statement_description),
    line.relief_type ? unlessDescription(reliefLabel(line.relief_type)) : null,
    SOURCE_LABELS[line.source],
  ].filter(Boolean);
  const claimedAt = line.claimed ? formatClaimedAt(line.claimed_at) : "";
  const kindBadge = (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${KIND_BADGE[line.kind]}`}
    >
      {LEDGER_KIND_LABELS[line.kind]}
    </span>
  );

  return (
    <li
      id={`ledger-line-${line.id}`}
      className={`scroll-mt-40 px-4 py-3 transition-colors target:bg-amber-50 ${
        editing ? "bg-blue-50/60" : "hover:bg-slate-50/70"
      }`}
    >
      <div className={`flex flex-col gap-2 ${LEDGER_ROW_GRID}`}>
        <div className="flex items-center justify-between gap-2 md:block">
          <span className="text-sm tabular-nums text-slate-500">{line.date}</span>
          <span className="text-sm font-semibold tabular-nums text-slate-900 md:hidden">
            {formatRm(line.amount)}
          </span>
        </div>

        <div className="min-w-0">
          {previewUrl ? (
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex max-w-full items-center gap-1.5 font-medium text-brand hover:underline"
              title={attachment ? `Open ${attachment.original_filename}` : "Open source document"}
            >
              <NavIcon name="paperclip" className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{line.description}</span>
            </a>
          ) : (
            <p className="truncate font-medium text-slate-800">{line.description}</p>
          )}
          {details.length > 0 ? (
            <p className="mt-0.5 truncate text-xs text-slate-500">{details.join(" · ")}</p>
          ) : null}
          {claimedAt ? (
            <p className="mt-0.5 text-xs text-emerald-700">Paid {claimedAt}</p>
          ) : null}
          <div className="text-xs">
            <LedgerLineShareNote line={line} profiles={profiles} assets={assets} />
          </div>
          {error ? <p className="mt-1 text-xs text-rose-600">{error}</p> : null}
        </div>

        <div className="hidden md:block">{kindBadge}</div>

        <p className="hidden text-right text-sm font-semibold tabular-nums text-slate-900 md:block">
          {formatRm(line.amount)}
        </p>

        <div className="flex items-center justify-between gap-2 md:justify-end">
          <span className="flex items-center gap-3">
            <span className="md:hidden">{kindBadge}</span>
            {claimable ? (
              <span className="flex items-center gap-2 text-xs text-slate-500">
                <Switch
                  checked={Boolean(line.claimed)}
                  disabled={claiming}
                  label={line.claimed ? "Claimed. Select to unclaim" : "Mark as claimed"}
                  onChange={onClaimedChange}
                />
                <span className="md:hidden">{line.claimed ? "Claimed" : "Unclaimed"}</span>
              </span>
            ) : null}
          </span>
          <span className="flex items-center">
            {analysable ? (
              <IconButton
                icon="sparkles"
                tone="ai"
                label={
                  analysing
                    ? "Analysing…"
                    : canAnalyse
                      ? "Analyse category with AI"
                      : "Add an OpenAI key under AI categorise to analyse"
                }
                disabled={!canAnalyse || analysing}
                onClick={onAnalyse}
              />
            ) : null}
            {onAttach ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ATTACHMENT_ACCEPT}
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) onAttach(file);
                  }}
                />
                <IconButton
                  icon="paperclip"
                  label={
                    attaching
                      ? "Uploading…"
                      : attachment
                        ? `Replace ${attachment.original_filename}`
                        : "Attach receipt or evidence"
                  }
                  disabled={attaching}
                  onClick={() => fileInputRef.current?.click()}
                />
              </>
            ) : null}
            <IconButton icon="pencil" label="Edit line" onClick={onEdit} />
            <IconButton
              icon="trash"
              tone="danger"
              label={deleting ? "Deleting…" : "Delete line"}
              disabled={deleting}
              onClick={onDelete}
            />
          </span>
        </div>
      </div>
      {children ? <div className="mt-3">{children}</div> : null}
    </li>
  );
}
