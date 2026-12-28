import { useState, type ReactNode } from "react";
import type { UsageProfile } from "@yisuan/tax";
import { formatRm } from "@/lib/taxDashboard";
import type { TaxLedgerLine } from "@/lib/taxStorage";
import { groupReviewLines } from "@/lib/bank/bankPage";
import type { OpenDocument } from "@/lib/bank/invoiceMatch";
import type { BankLineRecord, PayeeRule, Proposal } from "@/lib/bank/types";
import type { RememberOption } from "@/hooks/useBankAccountant";
import { BankReviewRow } from "./BankReviewRow";

type Handlers = {
  onAccept: (line: BankLineRecord, proposal: Proposal, remember: RememberOption) => void;
  onReject: (line: BankLineRecord) => void;
  onAnswer: (line: BankLineRecord, answer: string) => void;
  onUnpost: (line: BankLineRecord) => void;
};

function Group({
  title,
  hint,
  lines,
  rowProps,
  handlers,
  busyId,
  action,
}: {
  title: string;
  hint: string;
  lines: BankLineRecord[];
  rowProps: { documents: OpenDocument[]; ledger: TaxLedgerLine[]; profiles: UsageProfile[]; ya: number };
  handlers: Handlers;
  busyId: string | null;
  action?: ReactNode;
}) {
  if (lines.length === 0) return null;
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            {title} <span className="font-normal text-slate-500">({lines.length})</span>
          </h3>
          <p className="text-xs text-slate-500">{hint}</p>
        </div>
        {action}
      </div>
      <ul className="space-y-2">
        {lines.map((line) => (
          <BankReviewRow
            key={line.id}
            line={line}
            {...rowProps}
            busy={busyId === line.id || busyId === "all"}
            onAccept={(proposal, remember) => handlers.onAccept(line, proposal, remember)}
            onReject={() => handlers.onReject(line)}
            onAnswer={(answer) => handlers.onAnswer(line, answer)}
          />
        ))}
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
  aiReady,
  handlers,
  onAcceptReady,
  onRunAccountant,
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
  aiReady: boolean;
  handlers: Handlers;
  onAcceptReady: (lines: BankLineRecord[]) => void;
  onRunAccountant: (lines: BankLineRecord[]) => void;
  onRecheck: (lines: BankLineRecord[]) => void;
  onDeleteRule: (rule: PayeeRule) => void;
}) {
  const [showDone, setShowDone] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const groups = groupReviewLines(lines);
  const done = lines
    .filter((line) => line.status !== "pending")
    .sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq);
  const rowProps = { documents, ledger, profiles, ya };
  const toAsk = [...groups.unreviewed, ...groups.needsInput.filter((line) => !line.proposal?.question)];
  const pending = lines.filter((line) => line.status === "pending");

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
            disabled={!aiReady || busyId != null}
            onClick={() => onRunAccountant(toAsk)}
            title={aiReady ? undefined : "Enter an OpenAI API key above"}
            className="rounded-lg bg-violet-600 px-3 py-1.5 font-medium text-white hover:bg-violet-700 disabled:opacity-60"
          >
            Ask the AI accountant ({toAsk.length})
          </button>
        ) : null}
        {pending.length > 0 ? (
          <button
            type="button"
            disabled={busyId != null}
            onClick={() => onRecheck(pending)}
            title="Look again for invoices, existing entries and remembered payees"
            className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            Check matches again
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setShowRules((value) => !value)}
          className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
        >
          Remembered payees ({rules.length})
        </button>
      </div>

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
        rowProps={rowProps}
        handlers={handlers}
        busyId={busyId}
      />
      <Group
        title="Check these"
        hint="Low or medium confidence. Accept if it looks right, or edit."
        lines={groups.lowConfidence}
        rowProps={rowProps}
        handlers={handlers}
        busyId={busyId}
      />
      <Group
        title="Ready"
        hint="Matched to an invoice or an existing entry, remembered, a standard bank item, or high confidence."
        lines={groups.ready}
        rowProps={rowProps}
        handlers={handlers}
        busyId={busyId}
        action={
          <button
            type="button"
            disabled={busyId != null}
            onClick={() => onAcceptReady(groups.ready)}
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
