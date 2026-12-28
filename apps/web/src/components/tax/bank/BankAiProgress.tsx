import type { ReviewProgress } from "@/hooks/useBankAccountant";
import type { BankLineRecord } from "@/lib/bank/types";

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block animate-spin rounded-full border-2 border-current border-r-transparent ${className}`}
    />
  );
}

function lineName(line: BankLineRecord): string {
  return line.counterparty || line.details[0] || line.type_text;
}

function workingOn(lines: BankLineRecord[]): string {
  const names = [...new Set(lines.map(lineName))];
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

export function BankAiProgress({
  title,
  progress,
  stopping = false,
  onStop,
}: {
  title: string;
  progress: ReviewProgress;
  stopping?: boolean;
  onStop?: () => void;
}) {
  const { done, total, current } = progress;
  const pct = total > 0 ? Math.max(4, Math.round((done / total) * 100)) : 0;
  const range =
    current.length === 0
      ? `${done} of ${total} done`
      : current.length === 1
        ? `line ${done + 1} of ${total}`
        : `lines ${done + 1}–${done + current.length} of ${total}`;

  return (
    <div role="status" aria-live="polite" className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <Spinner className="h-4 w-4 text-violet-600" />
        <span className="mr-auto font-medium text-violet-900">
          {title}: {range}
        </span>
        {onStop ? (
          <button
            type="button"
            disabled={stopping}
            onClick={onStop}
            className="rounded-lg border border-violet-200 bg-white px-3 py-1 text-xs font-medium text-violet-800 hover:bg-violet-100 disabled:opacity-60"
          >
            {stopping ? "Stopping after this batch…" : "Stop"}
          </button>
        ) : null}
      </div>
      {current.length > 0 ? (
        <p className="mt-1 truncate text-xs text-violet-800" title={current.map(lineName).join(", ")}>
          Working on {workingOn(current)}
        </p>
      ) : null}
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-violet-100">
        <div className="h-full rounded-full bg-violet-500 transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
