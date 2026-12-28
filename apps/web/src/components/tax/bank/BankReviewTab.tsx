import { useState, type ReactNode } from "react";
import type { UsageProfile } from "@yisuan/tax";
import { formatRm } from "@/lib/taxDashboard";
import type { TaxLedgerLine } from "@/lib/taxStorage";
import { groupReviewLines, samePayeeLines } from "@/lib/bank/bankPage";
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
  action,
}: {
  title: string;
  hint: string;
  lines: BankLineRecord[];
  allLines: BankLineRecord[];
  rowProps: { documents: OpenDocument[]; ledger: TaxLedgerLine[]; profiles: UsageProfile[]; ya: number };
  handlers: Handlers;
  busyId: string | null;
  run: ReviewRun | null;
  selected: ReadonlySet<string>;
  onSelect: (ids: string[], selected: boolean) => void;
  action?: ReactNode;
}) {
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
              {title} <span className="font-normal text-slate-500">({lines.length})</span>
            </h3>
            <p className="text-xs text-slate-500">{hint}</p>
          </div>
        </div>
        {action}
      </div>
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
    </section>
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
  const groups = groupReviewLines(lines);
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

      <Group
        title="Needs your input"
        hint="The accountant has a question or could not decide."
        lines={[...groups.needsInput, ...groups.unreviewed]}
        {...groupProps}
      />
      <Group
        title="Check these"
        hint="Low or medium confidence. Accept if it looks right, or edit."
        lines={groups.lowConfidence}
        {...groupProps}
      />
      <Group
        title="Ready"
        hint="Matched to an invoice or an existing entry, remembered, a standard bank item, or high confidence."
        lines={groups.ready}
        {...groupProps}
        action={
          <button
            type="button"
            disabled={locked}
            onClick={() => onAcceptLines(groups.ready)}
            className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            Accept all ready ({groups.ready.length})
          </button>
        }
      />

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
