import { formatRm } from "@/lib/taxDashboard";
import type { TaxUploadCategory } from "@/lib/taxUploads";
import type { VaultFilter, VaultSummary as VaultSummaryData } from "@/lib/taxVaultPage";

const TILES: { category: TaxUploadCategory; label: string; accent: string }[] = [
  { category: "business-income", label: "Income", accent: "bg-emerald-500" },
  { category: "business-expense", label: "Expenses", accent: "bg-rose-500" },
  { category: "tax-relief", label: "Reliefs", accent: "bg-blue-500" },
  { category: "personal", label: "Personal", accent: "bg-slate-400" },
  { category: "supporting", label: "Supporting", accent: "bg-violet-500" },
];

export function VaultSummary({
  summary,
  filter,
  onFilter,
}: {
  summary: VaultSummaryData;
  filter: VaultFilter;
  onFilter: (filter: VaultFilter) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {TILES.map((tile) => {
        const data = summary.categories[tile.category];
        const active = filter === tile.category;
        return (
          <button
            key={tile.category}
            type="button"
            aria-pressed={active}
            onClick={() => onFilter(active ? "all" : tile.category)}
            className={`relative overflow-hidden rounded-2xl border bg-white p-4 text-left transition-shadow hover:shadow-md ${
              active ? "border-brand ring-2 ring-brand/20" : "border-slate-200"
            }`}
          >
            <span className={`absolute inset-y-0 left-0 w-1 ${tile.accent}`} />
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {tile.label}
            </p>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">
              {data.count}
              <span className="ml-1 text-sm font-normal text-slate-500">
                file{data.count === 1 ? "" : "s"}
              </span>
            </p>
            <p className="mt-0.5 text-xs tabular-nums text-slate-500">
              {data.amount > 0 ? formatRm(data.amount) : "No amounts"}
            </p>
          </button>
        );
      })}
    </div>
  );
}
