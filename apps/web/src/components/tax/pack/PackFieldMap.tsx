import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import type { FieldMapRow } from "@yisuan/tax";
import { NavIcon } from "@/components/nav/NavIcon";
import { formatRm } from "@/lib/taxDashboard";
import {
  clipboardAmount,
  enteredCount,
  isEntered,
  loadEntered,
  saveEntered,
  toggleEntered,
  type EnteredMap,
} from "@/lib/taxPackEntered";

const COPIED_FLASH_MS = 1500;

function CopyButton({
  copied,
  label,
  onCopy,
}: {
  copied: boolean;
  label: string;
  onCopy: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={`Copy ${label}`}
      title="Copy amount"
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
        copied
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : "border-slate-200 bg-white text-slate-600 hover:border-brand hover:text-brand"
      }`}
    >
      <NavIcon name={copied ? "check" : "copy"} className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

function FieldTable({
  rows,
  entered,
  copiedKey,
  onCopy,
  onToggle,
  dimmed = false,
}: {
  rows: FieldMapRow[];
  entered: EnteredMap;
  copiedKey: string | null;
  onCopy: (row: FieldMapRow) => void;
  onToggle: (row: FieldMapRow) => void;
  dimmed?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="py-2 pl-1 pr-3 font-medium sm:w-16">
              <span className="sr-only sm:not-sr-only">Entered</span>
            </th>
            <th className="py-2 pr-2 font-medium sm:w-16">Code</th>
            <th className="py-2 font-medium">MyTax field</th>
            <th className="py-2 pr-3 text-right font-medium">Amount</th>
            <th className="py-2">
              <span className="sr-only">Copy</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const done = isEntered(entered, row);
            return (
              <tr
                key={row.key}
                className={`border-b border-slate-100 last:border-0 ${
                  done ? "bg-emerald-50/50" : dimmed ? "text-slate-400" : ""
                }`}
              >
                <td className="py-2 pl-1">
                  <input
                    type="checkbox"
                    checked={done}
                    onChange={() => onToggle(row)}
                    aria-label={`Mark ${row.label} as entered`}
                    className="h-4 w-4 cursor-pointer accent-emerald-600"
                  />
                </td>
                <td className="py-2 pr-2">
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                    {row.code}
                  </span>
                </td>
                <td className={`py-2 pr-3 ${done ? "text-slate-500 line-through decoration-slate-300" : ""}`}>
                  {row.label}
                </td>
                <td className="whitespace-nowrap py-2 pr-3 text-right font-semibold tabular-nums text-slate-900">
                  {formatRm(row.amount)}
                </td>
                <td className="py-2 text-right">
                  <CopyButton
                    copied={copiedKey === row.key}
                    label={row.label}
                    onCopy={() => onCopy(row)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function PackFieldMap({ ya, rows }: { ya: number; rows: FieldMapRow[] }) {
  const [entered, setEntered] = useState<EnteredMap>(() => loadEntered(ya));
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showZero, setShowZero] = useState(false);
  const copiedTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(copiedTimer.current), []);

  const { fields, zeroFields, workings } = useMemo(() => {
    const coded = rows.filter((row) => row.code);
    return {
      fields: coded.filter((row) => row.amount !== 0),
      zeroFields: coded.filter((row) => row.amount === 0),
      workings: rows.filter((row) => !row.code),
    };
  }, [rows]);

  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
        <p className="text-sm font-medium text-slate-800">No MyTax figures yet</p>
        <p className="mt-1 text-sm text-slate-500">
          The field map appears once the YA file is complete. Check the items to finish on
          the right, or open the{" "}
          <Link to="/tax/wizard" className="font-medium text-brand hover:underline">
            tax wizard
          </Link>
          .
        </p>
      </div>
    );
  }

  const done = enteredCount(entered, fields);
  const percent = fields.length === 0 ? 0 : Math.round((done / fields.length) * 100);

  const update = (next: EnteredMap) => {
    setEntered(next);
    saveEntered(ya, next);
  };

  const copy = async (row: FieldMapRow) => {
    try {
      await navigator.clipboard.writeText(clipboardAmount(row.amount));
      setCopiedKey(row.key);
      window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopiedKey(null), COPIED_FLASH_MS);
    } catch {
      toast.error("Could not copy. Select the amount and copy it manually.");
    }
  };

  const tableProps = {
    entered,
    copiedKey,
    onCopy: (row: FieldMapRow) => void copy(row),
    onToggle: (row: FieldMapRow) => update(toggleEntered(entered, row)),
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Enter these in MyTax</h2>
            <p className="mt-0.5 text-xs leading-5 text-slate-500">
              Copy puts a plain number on your clipboard, ready to paste. Tick each field once
              it is entered.
            </p>
          </div>
          <div className="min-w-44 text-right">
            <p className="text-xs font-medium text-slate-600">
              {done} of {fields.length} entered
            </p>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        </div>

        <div className="mt-4">
          <FieldTable rows={fields} {...tableProps} />
        </div>

        {zeroFields.length > 0 ? (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <button
              type="button"
              aria-expanded={showZero}
              onClick={() => setShowZero((value) => !value)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              <NavIcon
                name="chevronDown"
                className={`h-3.5 w-3.5 transition-transform ${showZero ? "rotate-180" : ""}`}
              />
              {showZero ? "Hide" : "Show"} {zeroFields.length} field
              {zeroFields.length === 1 ? "" : "s"} at RM0
            </button>
            {showZero ? (
              <div className="mt-2">
                <FieldTable rows={zeroFields} dimmed {...tableProps} />
              </div>
            ) : null}
          </div>
        ) : null}

        {done > 0 ? (
          <button
            type="button"
            onClick={() => update({})}
            className="mt-3 text-xs font-medium text-slate-500 hover:text-rose-600"
          >
            Clear all ticks
          </button>
        ) : null}
      </section>

      {workings.length > 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">Workings</h2>
          <p className="mt-0.5 text-xs leading-5 text-slate-500">
            How the figures above are reached. For your records; not entered in MyTax.
          </p>
          <dl className="mt-3 divide-y divide-slate-100">
            {workings.map((row) => (
              <div key={row.key} className="flex items-baseline justify-between gap-4 py-2 text-sm">
                <dt className="text-slate-600">{row.label.replace(/\s*\(working[^)]*\)\s*$/i, "")}</dt>
                <dd className="whitespace-nowrap font-medium tabular-nums text-slate-800">
                  {formatRm(row.amount)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </div>
  );
}
