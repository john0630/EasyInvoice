import { useState } from "react";
import { Link } from "react-router-dom";
import { NavIcon } from "@/components/nav/NavIcon";
import { formatRm } from "@/lib/taxDashboard";
import { LEDGER_KIND_LABELS } from "@/lib/taxLedgerPage";
import type { EvidenceIndex } from "@/lib/taxPack";
import type { TaxLedgerLine } from "@/lib/taxStorage";

function Stat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number;
  tone?: "default" | "good" | "warn";
}) {
  const valueClass =
    tone === "good" ? "text-emerald-700" : tone === "warn" ? "text-amber-700" : "text-slate-900";
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${valueClass}`}>{value}</p>
    </div>
  );
}

export function PackEvidence({
  index,
  invoicesWithoutPdf,
  attaching,
  onAttach,
  onPreview,
  workingPaperNote,
}: {
  index: EvidenceIndex;
  invoicesWithoutPdf: TaxLedgerLine[];
  attaching: boolean;
  onAttach: () => void;
  onPreview: (fileId: string) => void;
  workingPaperNote: string;
}) {
  const [missingOnly, setMissingOnly] = useState(false);
  const fileCount = index.groups.reduce((sum, group) => sum + group.files.length, 0);
  const missingLines = index.ledgerLines.filter((line) => line.fileId == null);
  const backedLines = index.ledgerLines.length - missingLines.length;
  const visibleLines = missingOnly ? missingLines : index.ledgerLines;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Files in vault" value={fileCount} />
        <Stat label="Lines with evidence" value={backedLines} tone="good" />
        <Stat
          label="Lines missing evidence"
          value={missingLines.length}
          tone={missingLines.length > 0 ? "warn" : "default"}
        />
      </div>

      {invoicesWithoutPdf.length > 0 ? (
        <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <NavIcon name="alert" className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-amber-900">
              {invoicesWithoutPdf.length} imported invoice
              {invoicesWithoutPdf.length === 1 ? " has" : "s have"} no PDF in the vault
            </p>
            <p className="mt-0.5 text-xs leading-5 text-amber-800">
              {invoicesWithoutPdf.map((line) => line.description).join(", ")}. These invoices
              exist in YiSuan, so their PDFs can be generated and filed as income evidence.
            </p>
          </div>
          <button
            type="button"
            disabled={attaching}
            onClick={onAttach}
            className="shrink-0 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            {attaching ? "Attaching…" : "Attach invoice PDFs"}
          </button>
        </div>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Evidence files</h2>
          <Link to="/tax/vault" className="text-xs font-medium text-brand hover:underline">
            Open vault →
          </Link>
        </div>
        <p className="mt-0.5 text-xs leading-5 text-slate-500">
          Numbered as in the evidence index PDF. Select a file to preview it.
        </p>
        <div className="mt-3 space-y-4">
          {index.groups.map((group) => (
            <div key={group.key}>
              <p className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {group.label}
                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                  {group.files.length}
                </span>
              </p>
              {group.files.length === 0 ? (
                <p className="text-sm text-slate-400">No files in this group.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                  {group.files.map((file) => (
                    <li key={file.id}>
                      <button
                        type="button"
                        onClick={() => onPreview(file.id)}
                        className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50"
                      >
                        <span className="w-7 shrink-0 text-xs font-semibold tabular-nums text-slate-400">
                          {file.number}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-brand">
                            {file.filename}
                          </span>
                          {file.description ? (
                            <span className="block truncate text-xs text-slate-500">
                              {file.description}
                            </span>
                          ) : null}
                        </span>
                        {file.amount != null ? (
                          <span className="shrink-0 tabular-nums text-slate-700">
                            {formatRm(file.amount)}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Ledger lines</h2>
          <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
            {[
              { value: false, label: `All (${index.ledgerLines.length})` },
              { value: true, label: `Missing evidence (${missingLines.length})` },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={missingOnly === option.value}
                onClick={() => setMissingOnly(option.value)}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  missingOnly === option.value
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        {visibleLines.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            {missingOnly ? "Every ledger line has evidence." : "No ledger lines for this YA."}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 pr-3 font-medium">Description</th>
                  <th className="py-2 pr-3 text-right font-medium">Amount</th>
                  <th className="py-2 text-right font-medium">Evidence</th>
                </tr>
              </thead>
              <tbody>
                {visibleLines.map((line) => (
                  <tr key={line.id} className="border-b border-slate-100 last:border-0">
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums text-slate-500">
                      {line.date}
                    </td>
                    <td className="py-2 pr-3">
                      <span className="block text-slate-800">{line.description}</span>
                      <span className="block text-xs text-slate-400">
                        {LEDGER_KIND_LABELS[line.kind] ?? line.kind}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums text-slate-800">
                      {formatRm(line.amount)}
                    </td>
                    <td className="whitespace-nowrap py-2 text-right">
                      {line.fileId ? (
                        <button
                          type="button"
                          onClick={() => onPreview(line.fileId!)}
                          className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                        >
                          {line.evidence}
                        </button>
                      ) : (
                        <Link
                          to={`/tax/ledger#ledger-line-${line.id}`}
                          className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 hover:bg-amber-100"
                        >
                          Missing
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs text-slate-400">{workingPaperNote}</p>
    </div>
  );
}
