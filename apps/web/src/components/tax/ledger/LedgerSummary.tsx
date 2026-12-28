import { formatRm } from "@/lib/taxDashboard";
import type { LedgerSummary as LedgerSummaryData } from "@/lib/taxLedgerPage";

function Tile({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: number;
  hint: string;
  accent: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4">
      <span className={`absolute inset-y-0 left-0 w-1 ${accent}`} />
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">{formatRm(value)}</p>
      <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

export function LedgerSummary({ summary }: { summary: LedgerSummaryData }) {
  const secondary = [
    { label: "Capital purchases", value: summary.capitalPurchases },
    { label: "Personal", value: summary.personal },
    { label: "Drawings", value: summary.drawings },
    ...(summary.other > 0 ? [{ label: "Other", value: summary.other }] : []),
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Income" value={summary.income} hint="Salary, business, and other" accent="bg-emerald-500" />
        <Tile label="Expenses" value={summary.expenses} hint="Business costs" accent="bg-rose-500" />
        <Tile label="Reliefs" value={summary.reliefs} hint="Spending that lowers tax" accent="bg-blue-500" />
        <Tile
          label="Unclaimed"
          value={summary.unclaimedExpenses}
          hint="Expenses not yet marked as paid"
          accent="bg-amber-500"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl bg-white px-4 py-2.5 text-sm ring-1 ring-slate-200">
        {secondary.map((item) => (
          <span key={item.label} className="text-slate-500">
            {item.label}{" "}
            <span className="font-semibold tabular-nums text-slate-800">{formatRm(item.value)}</span>
          </span>
        ))}
        <span className="ml-auto text-xs text-slate-400">
          {summary.lineCount} line{summary.lineCount === 1 ? "" : "s"} in this period
        </span>
      </div>
    </div>
  );
}
