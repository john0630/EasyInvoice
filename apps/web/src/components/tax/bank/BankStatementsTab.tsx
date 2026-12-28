import { useRef } from "react";
import { VaultDropzone } from "@/components/tax/vault/VaultDropzone";
import { formatRm } from "@/lib/taxDashboard";
import { continuityIssues } from "@/lib/bank/proof";
import { sortStatements } from "@/lib/bank/bankPage";
import type { BankLineRecord, BankStatementRecord } from "@/lib/bank/types";
import type { ReviewProgress } from "@/hooks/useBankAccountant";
import { BankAiProgress, Spinner } from "./BankAiProgress";

export type ImportProgress = {
  done: number;
  total: number;
  file: string;
  /** Set while records are being proposed for the file's lines. */
  review: ReviewProgress | null;
};

function formatDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

export function BankStatementsTab({
  statements,
  lines,
  importing,
  onFiles,
  onDelete,
}: {
  statements: BankStatementRecord[];
  lines: BankLineRecord[];
  importing: ImportProgress | null;
  onFiles: (files: File[]) => void;
  onDelete: (statement: BankStatementRecord) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sorted = sortStatements(statements);
  const gaps = continuityIssues(sorted);

  return (
    <div className="space-y-4">
      <VaultDropzone
        disabled={false}
        uploading={importing}
        onFiles={onFiles}
        inputRef={inputRef}
        inputId="bank-statement-input"
        accept=".pdf,application/pdf"
        prompt="Drag bank statement PDFs here"
        hint="Hong Leong statements are read directly; other banks are read by the AI accountant"
        busyLabel="Reading statement"
      />
      {importing ? (
        importing.review && importing.review.current.length > 0 ? (
          <BankAiProgress title={`Proposing records for ${importing.file}`} progress={importing.review} />
        ) : (
          <div role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-slate-700">
            <Spinner className="h-4 w-4 text-brand" />
            Reading {importing.file} and checking every balance…
          </div>
        )
      ) : null}
      <label
        htmlFor="bank-statement-input"
        className="inline-flex cursor-pointer rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark sm:hidden"
      >
        Choose statement PDFs
      </label>

      {gaps.length > 0 ? (
        <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {gaps.map((gap) => (
            <li key={gap.message}>{gap.message}</li>
          ))}
        </ul>
      ) : null}

      {sorted.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-600">
          No statements yet. Upload each month&apos;s PDF; the AI accountant checks every balance and
          proposes a ledger record for each line.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Period</th>
                <th className="px-3 py-2">Account</th>
                <th className="px-3 py-2 text-right">Opening</th>
                <th className="px-3 py-2 text-right">Closing</th>
                <th className="px-3 py-2 text-right">Lines</th>
                <th className="px-3 py-2">Check</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sorted.map((statement) => {
                const own = lines.filter((line) => line.statement_id === statement.id);
                const done = own.filter((line) => line.status !== "pending").length;
                const blocking = statement.proof.issues.filter((issue) => issue.code !== "no_footer");
                return (
                  <tr key={statement.id} className="align-top">
                    <td className="px-3 py-2 whitespace-nowrap">
                      {formatDate(statement.period_start)} – {formatDate(statement.period_end)}
                      <div className="text-xs text-slate-500">{statement.original_filename}</div>
                    </td>
                    <td className="px-3 py-2">
                      {statement.account_name || statement.bank}
                      <div className="text-xs text-slate-500">
                        ••••{statement.account_number.slice(-4)}
                        {statement.parse_method === "ai" ? " · read by AI" : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatRm(statement.opening_balance)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatRm(statement.closing_balance)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {done}/{own.length}
                    </td>
                    <td className="px-3 py-2">
                      {statement.proof.ok ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                          Balances agree
                        </span>
                      ) : (
                        <div>
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                            Needs attention
                          </span>
                          <ul className="mt-1 space-y-0.5 text-xs text-amber-800">
                            {blocking.map((issue) => (
                              <li key={`${issue.code}-${issue.message}`}>{issue.message}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onDelete(statement)}
                        className="text-xs font-medium text-rose-700 hover:underline"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
