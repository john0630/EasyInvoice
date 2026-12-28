import { useState, type ReactNode } from "react";
import type { UsageProfile } from "@yisuan/tax";
import { formatRm } from "@/lib/taxDashboard";
import type { TaxLedgerLine } from "@/lib/taxStorage";
import { groupReviewLines, samePayeeLines } from "@/lib/bank/bankPage";
import {
  arrangeReviewLines,
  DEFAULT_REVIEW_VIEW,
  filterReviewLines,
  type ReviewDirection,
  type ReviewGroupBy,
  type ReviewSection,
  type ReviewSortBy,
  type ReviewView,
} from "@/lib/bank/reviewView";
import type { OpenDocument } from "@/lib/bank/invoiceMatch";
import type { BankLineRecord, PayeeRule, Proposal } from "@/lib/bank/types";
import type { RememberOption, ReviewProgress } from "@/hooks/useBankAccountant";
import { BankAiProgress } from "./BankAiProgress";
import { BankReviewRow } from "./BankReviewRow";

type Handlers = {
  onAccept: (line: BankLineRecord, proposal: Proposal, remember: RememberOption) => void;
  onReject: (line: BankLineRecord) => void;
  onAnswer: (line: BankLineRecord, answer: string, alsoSamePayee: boolean) => void;
  onUnpost: (line: BankLineRecord) => void;
};

/** An AI run in progress; `targets` are the line ids in the order they are sent. */
export type ReviewRun = {
  title: string;
  targets: string[];
  progress: ReviewProgress;
  stopping: boolean;
};

function canAccept(line: BankLineRecord): boolean {
  return line.proposal != null && line.proposal.action !== "needs_input";
}

function aiStateOf(run: ReviewRun | null, lineId: string): "working" | "queued" | null {
  if (!run) return null;
  if (run.progress.current.some((line) => line.id === lineId)) return "working";
  const index = run.targets.indexOf(lineId);
  return index >= run.progress.done + run.progress.current.length ? "queued" : null;
}

function Group({
  title,
  hint,
  lines,
  allLines,
  rowProps,
  handlers,
  busyId,
  run,
  selected,
  onSelect,
  collapsible = false,
  action,
}: {
  title: string;
  hint: string;
  lines: BankLineRecord[];
  allLines: BankLineRecord[];
  collapsible?: boolean;
  rowProps: { documents: OpenDocument[]; ledger: TaxLedgerLine[]; profiles: UsageProfile[]; ya: number };
  handlers: Handlers;
  busyId: string | null;
  run: ReviewRun | null;
  selected: ReadonlySet<string>;
  onSelect: (ids: string[], selected: boolean) => void;
  action?: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  if (lines.length === 0) return null;
  const allSelected = lines.every((line) => selected.has(line.id));
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            aria-label={`Select all in ${title}`}
            title="Select all in this group"
            className="mt-1 h-4 w-4 accent-brand"
            checked={allSelected}
            onChange={(event) => onSelect(lines.map((line) => line.id), event.target.checked)}
          />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {collapsible ? (
                <button
                  type="button"
                  aria-expanded={!collapsed}
                  onClick={() => setCollapsed((value) => !value)}
                  className="inline-flex items-center gap-1.5 text-left hover:underline"
                >
                  <span aria-hidden className="inline-block w-3 text-slate-400">
                    {collapsed ? "▸" : "▾"}
                  </span>
                  {title}
                </button>
              ) : (
                title
              )}{" "}
              <span className="font-normal text-slate-500">({lines.length})</span>
            </h3>
            <p className="text-xs text-slate-500">{hint}</p>
          </div>
        </div>
        {action}
      </div>
      {collapsed ? null : (
      <ul className="space-y-2">
        {lines.map((line) => {
          const aiState = aiStateOf(run, line.id);
          return (
            <BankReviewRow
              key={line.id}
              line={line}
              {...rowProps}
              busy={busyId === line.id || busyId === "all" || aiState != null}
              aiState={aiState}
              selected={selected.has(line.id)}
              onSelect={(value) => onSelect([line.id], value)}
              samePayeeCount={line.proposal?.question ? samePayeeLines(line, allLines).length : 0}
              onAccept={(proposal, remember) => handlers.onAccept(line, proposal, remember)}
              onReject={() => handlers.onReject(line)}
              onAnswer={(answer, alsoSamePayee) => handlers.onAnswer(line, answer, alsoSamePayee)}
            />
          );
        })}
      </ul>
      )}
    </section>
  );
}

const VIEW_STORAGE_KEY = "yisuan-bank-review-view";

function loadReviewView(): ReviewView {
  try {
    const saved = JSON.parse(localStorage.getItem(VIEW_STORAGE_KEY) ?? "{}") as Partial<ReviewView>;
    return {
      ...DEFAULT_REVIEW_VIEW,
      groupBy: GROUP_OPTIONS.find((option) => option.value === saved.groupBy)?.value ?? DEFAULT_REVIEW_VIEW.groupBy,
      sortBy: SORT_OPTIONS.find((option) => option.value === saved.sortBy)?.value ?? DEFAULT_REVIEW_VIEW.sortBy,
    };
  } catch {
    return DEFAULT_REVIEW_VIEW;
  }
}

function saveReviewView(view: ReviewView) {
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify({ groupBy: view.groupBy, sortBy: view.sortBy }));
  } catch {
    // The view simply resets next time.
  }
}

function sectionSummary(section: ReviewSection): string {
  const parts: string[] = [];
  if (section.totalIn > 0) parts.push(`In ${formatRm(section.totalIn)}`);
  if (section.totalOut > 0) parts.push(`Out ${formatRm(section.totalOut)}`);
  if (section.needsInput > 0) parts.push(`${section.needsInput} need${section.needsInput === 1 ? "s" : ""} your input`);
  if (section.ready.length > 0) parts.push(`${section.ready.length} ready`);
  return parts.join(" · ");
}

const GROUP_OPTIONS: Array<{ value: ReviewGroupBy; label: string }> = [
  { value: "status", label: "Status" },
  { value: "payee", label: "Payee" },
  { value: "month", label: "Month" },
  { value: "none", label: "No grouping" },
];

const SORT_OPTIONS: Array<{ value: ReviewSortBy; label: string }> = [
  { value: "date_asc", label: "Date, oldest first" },
  { value: "date_desc", label: "Date, newest first" },
  { value: "amount_desc", label: "Amount, largest first" },
  { value: "amount_asc", label: "Amount, smallest first" },
  { value: "payee", label: "Payee, A to Z" },
];

const DIRECTION_OPTIONS: Array<{ value: ReviewDirection; label: string }> = [
  { value: "all", label: "All" },
  { value: "in", label: "Money in" },
  { value: "out", label: "Money out" },
];

function ReviewToolbar({
  view,
  shown,
  total,
  onChange,
}: {
  view: ReviewView;
  shown: number;
  total: number;
  onChange: (patch: Partial<ReviewView>) => void;
}) {
  const selectClass =
    "rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 focus:border-brand focus:outline-none";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <input
        type="search"
        aria-label="Search bank lines"
        placeholder="Search payee, details or amount"
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 focus:border-brand focus:outline-none sm:w-64"
        value={view.search}
        onChange={(event) => onChange({ search: event.target.value })}
      />
      <label className="inline-flex items-center gap-1.5 text-slate-600">
        Group by
        <select
          className={selectClass}
          value={view.groupBy}
          onChange={(event) => onChange({ groupBy: event.target.value as ReviewGroupBy })}
        >
          {GROUP_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="inline-flex items-center gap-1.5 text-slate-600">
        Sort
        <select
          className={selectClass}
          value={view.sortBy}
          onChange={(event) => onChange({ sortBy: event.target.value as ReviewSortBy })}
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <div role="group" aria-label="Money in or out" className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
        {DIRECTION_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={view.direction === option.value}
            onClick={() => onChange({ direction: option.value })}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
              view.direction === option.value ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      {shown < total ? (
        <span className="text-xs text-slate-500">
          Showing {shown} of {total}
        </span>
      ) : null}
    </div>
  );
}

export function BankReviewTab({
  lines,
  rules,
  documents,
  ledger,
  profiles,
  ya,
  busyId,
  run,
  activity,
  aiReady,
  handlers,
  onAcceptLines,
  onRunAccountant,
  onStopAccountant,
  onRecheck,
  onDeleteRule,
}: {
  lines: BankLineRecord[];
  rules: PayeeRule[];
  documents: OpenDocument[];
  ledger: TaxLedgerLine[];
  profiles: UsageProfile[];
  ya: number;
  busyId: string | null;
  run: ReviewRun | null;
  /** Lines being recorded in the ledger by "Accept all" or "Accept selected". */
  activity: ReviewProgress | null;
  aiReady: boolean;
  handlers: Handlers;
  onAcceptLines: (lines: BankLineRecord[]) => void;
  onRunAccountant: (lines: BankLineRecord[], title: string) => void;
  onStopAccountant: () => void;
  onRecheck: (lines: BankLineRecord[]) => void;
  onDeleteRule: (rule: PayeeRule) => void;
}) {
  const [showDone, setShowDone] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [view, setView] = useState<ReviewView>(loadReviewView);
  const groups = groupReviewLines(lines);
  const visible = filterReviewLines(lines, view);
  const sections = arrangeReviewLines(visible, view);
  const changeView = (patch: Partial<ReviewView>) =>
    setView((previous) => {
      const next = { ...previous, ...patch };
      saveReviewView(next);
      return next;
    });
  const done = lines
    .filter((line) => line.status !== "pending")
    .sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq);
  const rowProps = { documents, ledger, profiles, ya };
  const toAsk = [...groups.unreviewed, ...groups.needsInput.filter((line) => !line.proposal?.question)];
  const pending = lines.filter((line) => line.status === "pending");
  const selectedLines = pending.filter((line) => selectedIds.has(line.id));
  const selected = new Set(selectedLines.map((line) => line.id));
  const acceptable = selectedLines.filter(canAccept);
  const locked = busyId != null || run != null;

  const select = (ids: string[], value: boolean) =>
    setSelectedIds((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (value) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const clearSelection = () => setSelectedIds(new Set());
  const groupProps = { allLines: lines, rowProps, handlers, busyId, run, selected, onSelect: select };
  const buttonClass =
    "rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
        <span className="mr-auto text-slate-700">
          {pending.length === 0
            ? "Every bank line has been reviewed."
            : `${pending.length} line(s) to review · ${formatRm(pending.reduce((sum, line) => sum + line.amount, 0))}`}
        </span>
        {toAsk.length > 0 ? (
          <button
            type="button"
            disabled={!aiReady || locked}
            onClick={() => onRunAccountant(toAsk, "The AI accountant is reviewing")}
            title={aiReady ? "Ask about every line that has no suggestion yet" : "Enter an OpenAI API key above"}
            className="rounded-lg bg-violet-600 px-3 py-1.5 font-medium text-white hover:bg-violet-700 disabled:opacity-60"
          >
            Ask the AI accountant ({toAsk.length})
          </button>
        ) : null}
        {pending.length > 0 ? (
          <button
            type="button"
            disabled={locked}
            onClick={() => onRecheck(pending)}
            title="Look again for invoices, existing entries and remembered payees"
            className={buttonClass}
          >
            Check matches again
          </button>
        ) : null}
        <button type="button" onClick={() => setShowRules((value) => !value)} className={buttonClass}>
          Remembered payees ({rules.length})
        </button>
      </div>

      {run ? (
        <BankAiProgress
          title={run.title}
          progress={run.progress}
          stopping={run.stopping}
          onStop={run.targets.length > 1 ? onStopAccountant : undefined}
        />
      ) : activity ? (
        <BankAiProgress title="Recording in the ledger" progress={activity} />
      ) : null}

      {selectedLines.length > 0 ? (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-brand/30 bg-sky-50 px-4 py-2.5 text-sm shadow-sm">
          <span className="mr-auto font-medium text-slate-800">
            {selectedLines.length} selected ·{" "}
            {formatRm(selectedLines.reduce((sum, line) => sum + line.amount, 0))}
          </span>
          <button
            type="button"
            disabled={!aiReady || locked}
            onClick={() => {
              onRunAccountant(selectedLines, "The AI accountant is checking the selected lines");
              clearSelection();
            }}
            title={
              aiReady
                ? "Lines matched to an invoice, an existing entry or a remembered payee keep that match"
                : "Enter an OpenAI API key above"
            }
            className="rounded-lg bg-violet-600 px-3 py-1.5 font-medium text-white hover:bg-violet-700 disabled:opacity-60"
          >
            Ask the AI about selected ({selectedLines.length})
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => {
              onRecheck(selectedLines);
              clearSelection();
            }}
            className={buttonClass}
          >
            Check matches again
          </button>
          {acceptable.length > 0 ? (
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                onAcceptLines(acceptable);
                clearSelection();
              }}
              title={
                acceptable.length < selectedLines.length
                  ? "Lines that still need your input are skipped"
                  : undefined
              }
              className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
            >
              Accept selected ({acceptable.length})
            </button>
          ) : null}
          <button
            type="button"
            onClick={clearSelection}
            className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100"
          >
            Clear
          </button>
        </div>
      ) : null}

      {showRules ? (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">
          {rules.length === 0 ? (
            <li className="px-4 py-3 text-slate-500">
              Tick “Remember this” when editing a line and the accountant will reuse your decision.
            </li>
          ) : (
            rules.map((rule) => (
              <li key={rule.id} className="flex items-center gap-3 px-4 py-2">
                <span className="mr-auto">
                  <span className="font-medium">{rule.counterparty_key || "Any payee"}</span>
                  {rule.contains ? <span className="text-slate-500"> containing “{rule.contains}”</span> : null}
                  <span className="text-slate-500">
                    {" "}
                    → {rule.decision.statement_description || rule.decision.kind}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onDeleteRule(rule)}
                  className="text-xs font-medium text-rose-700 hover:underline"
                >
                  Forget
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}

      {pending.length > 0 ? (
        <ReviewToolbar view={view} shown={visible.length} total={pending.length} onChange={changeView} />
      ) : null}

      {pending.length > 0 && visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
          No lines match.{" "}
          <button
            type="button"
            onClick={() => changeView({ direction: "all", search: "" })}
            className="font-medium text-brand hover:underline"
          >
            Clear the filters
          </button>
        </p>
      ) : null}

      {sections.map((item) => (
        <Group
          key={`${view.groupBy}-${item.key}`}
          title={item.title}
          hint={item.hint ?? sectionSummary(item)}
          lines={item.lines}
          collapsible={view.groupBy !== "status" && view.groupBy !== "none"}
          {...groupProps}
          action={
            item.ready.length > 0 ? (
              <button
                type="button"
                disabled={locked}
                onClick={() => onAcceptLines(item.ready)}
                className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
              >
                {item.key === "ready" ? "Accept all ready" : "Accept ready"} ({item.ready.length})
              </button>
            ) : undefined
          }
        />
      ))}

      {done.length > 0 ? (
        <section className="space-y-2">
          <button
            type="button"
            onClick={() => setShowDone((value) => !value)}
            className="text-sm font-medium text-slate-700 hover:underline"
          >
            {showDone ? "Hide" : "Show"} reviewed lines ({done.length})
          </button>
          {showDone ? (
            <ul className="space-y-2">
              {done.map((line) => (
                <BankReviewRow
                  key={line.id}
                  line={line}
                  {...rowProps}
                  busy={busyId === line.id}
                  onAccept={() => {}}
                  onReject={() => {}}
                  onAnswer={() => {}}
                  onUnpost={() => handlers.onUnpost(line)}
                />
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
