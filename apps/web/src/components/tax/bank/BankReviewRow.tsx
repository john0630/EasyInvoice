import { useState } from "react";
import { EXPENSE_HEADS, expenseHeadLabel, type UsageProfile } from "@yisuan/tax";
import { formatRm } from "@/lib/taxDashboard";
import { LEDGER_KIND_LABELS, taxTreatmentForKind } from "@/lib/taxLedgerPage";
import type { TaxLedgerKind, TaxLedgerLine } from "@/lib/taxStorage";
import type { OpenDocument } from "@/lib/bank/invoiceMatch";
import type { BankLineRecord, Proposal } from "@/lib/bank/types";
import type { RememberOption } from "@/hooks/useBankAccountant";
import { Spinner } from "./BankAiProgress";

const OUT_KINDS: TaxLedgerKind[] = [
  "business_expense",
  "capital_purchase",
  "drawing",
  "investment",
  "hp_instalment",
  "personal",
];
const IN_KINDS: TaxLedgerKind[] = ["business_income", "other_income", "capital_introduced"];

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm focus:border-brand focus:outline-none";

const CONFIDENCE_STYLES: Record<Proposal["confidence"], string> = {
  high: "bg-emerald-50 text-emerald-700",
  medium: "bg-sky-50 text-sky-700",
  low: "bg-amber-50 text-amber-800",
};

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

function profileLabel(profiles: UsageProfile[], id: string | null | undefined, ya: number): string {
  const profile = profiles.find((item) => item.id === id);
  if (!profile) return "";
  const pct = profile.years.find((year) => year.ya === ya)?.business_pct;
  return pct == null ? profile.name : `${profile.name} ${pct}% business`;
}

export function proposalSummary(
  proposal: Proposal | null,
  context: { documents: OpenDocument[]; ledger: TaxLedgerLine[]; profiles: UsageProfile[]; ya: number },
): string {
  if (!proposal) return "Not reviewed yet";
  if (proposal.action === "needs_input") return "Needs your input";
  if (proposal.action === "ignore") return "Not a ledger record";
  if (proposal.action === "link_invoice") {
    const doc = context.documents.find((item) => item.id === proposal.document_id);
    return doc ? `Payment for ${doc.kind} ${doc.number} · ${doc.buyer_name}` : "Payment for an invoice";
  }
  if (proposal.action === "link_ledger") {
    const line = context.ledger.find((item) => item.id === proposal.ledger_line_id);
    return line ? `Already in the ledger: ${line.description}` : "Already in the ledger";
  }
  const parts = [proposal.kind ? LEDGER_KIND_LABELS[proposal.kind] : "Record"];
  if (proposal.kind === "business_expense" && proposal.expense_head) {
    parts.push(expenseHeadLabel(proposal.expense_head));
  }
  if (proposal.tax_treatment === "exempt" && proposal.kind === "other_income") parts.push("exempt");
  const profile = profileLabel(context.profiles, proposal.usage_profile_id, context.ya);
  if (profile) parts.push(profile);
  return parts.join(" · ");
}

function EditForm({
  line,
  proposal,
  documents,
  profiles,
  onCancel,
  onSave,
}: {
  line: BankLineRecord;
  proposal: Proposal | null;
  documents: OpenDocument[];
  profiles: UsageProfile[];
  onCancel: () => void;
  onSave: (proposal: Proposal, remember: RememberOption) => void;
}) {
  const kinds = line.direction === "in" ? IN_KINDS : OUT_KINDS;
  const invoiceOptions =
    line.direction === "in"
      ? documents.filter((doc) => Math.abs(doc.grand_total - line.amount) < 0.005)
      : [];
  const [action, setAction] = useState<"post" | "link_invoice" | "ignore">(
    proposal?.action === "link_invoice" && invoiceOptions.length > 0
      ? "link_invoice"
      : proposal?.action === "ignore"
        ? "ignore"
        : "post",
  );
  const [kind, setKind] = useState<TaxLedgerKind>(
    proposal?.kind && kinds.includes(proposal.kind) ? proposal.kind : kinds[0],
  );
  const [head, setHead] = useState(proposal?.expense_head || "other_expenses");
  const [profileId, setProfileId] = useState(proposal?.usage_profile_id ?? "");
  const [description, setDescription] = useState(
    proposal?.statement_description || line.counterparty || line.type_text,
  );
  const [exempt, setExempt] = useState(proposal?.tax_treatment === "exempt");
  const [evidence, setEvidence] = useState<Proposal["evidence"]>(proposal?.evidence ?? "required");
  const [documentId, setDocumentId] = useState(proposal?.document_id ?? invoiceOptions[0]?.id ?? "");
  const [remember, setRemember] = useState(false);
  const [contains, setContains] = useState("");

  const save = () => {
    const base = {
      origin: "user" as const,
      confidence: "high" as const,
      explanation: "Set by you.",
      statement_description: description.trim().slice(0, 200),
    };
    if (action === "ignore") {
      onSave({ ...base, action: "ignore", evidence: "statement" }, null);
      return;
    }
    if (action === "link_invoice") {
      onSave(
        {
          ...base,
          action: "link_invoice",
          kind: "business_income",
          tax_treatment: "taxable",
          document_id: documentId,
          evidence: "required",
        },
        null,
      );
      return;
    }
    const isExpense = kind === "business_expense";
    onSave(
      {
        ...base,
        action: "post",
        kind,
        tax_treatment: kind === "other_income" && exempt ? "exempt" : taxTreatmentForKind(kind),
        expense_head: kind === "capital_purchase" ? "capital_purchase" : isExpense ? head : undefined,
        usage_profile_id: isExpense && profileId ? profileId : null,
        evidence,
      },
      remember ? { contains } : null,
    );
  };

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap gap-3 text-sm">
        {(["post", ...(invoiceOptions.length > 0 ? ["link_invoice"] : []), "ignore"] as const).map((value) => (
          <label key={value} className="inline-flex items-center gap-1.5">
            <input
              type="radio"
              name={`action-${line.id}`}
              checked={action === value}
              onChange={() => setAction(value as typeof action)}
            />
            {value === "post" ? "Record it" : value === "link_invoice" ? "Payment for an invoice" : "Not a record"}
          </label>
        ))}
      </div>

      {action === "link_invoice" ? (
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Invoice</span>
          <select className={inputClass} value={documentId} onChange={(event) => setDocumentId(event.target.value)}>
            {invoiceOptions.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.number} · {doc.buyer_name} · {formatDate(doc.issue_date)}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {action === "post" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block font-medium text-slate-700">Kind</span>
            <select className={inputClass} value={kind} onChange={(event) => setKind(event.target.value as TaxLedgerKind)}>
              {kinds.map((item) => (
                <option key={item} value={item}>
                  {LEDGER_KIND_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          {kind === "business_expense" ? (
            <label className="text-sm">
              <span className="mb-1 block font-medium text-slate-700">Category</span>
              <select className={inputClass} value={head} onChange={(event) => setHead(event.target.value)}>
                {EXPENSE_HEADS.filter((item) => item.id !== "capital_purchase").map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {kind === "business_expense" ? (
            <label className="text-sm">
              <span className="mb-1 block font-medium text-slate-700">Shared with private use</span>
              <select className={inputClass} value={profileId} onChange={(event) => setProfileId(event.target.value)}>
                <option value="">No, fully business</option>
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {kind === "other_income" ? (
            <label className="inline-flex items-center gap-2 self-end text-sm">
              <input type="checkbox" checked={exempt} onChange={(event) => setExempt(event.target.checked)} />
              Exempt from tax (e.g. bank interest)
            </label>
          ) : null}
          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block font-medium text-slate-700">Description in the accounts</span>
            <input className={inputClass} value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium text-slate-700">Evidence</span>
            <select
              className={inputClass}
              value={evidence}
              onChange={(event) => setEvidence(event.target.value as Proposal["evidence"])}
            >
              <option value="required">Receipt or invoice needed</option>
              <option value="statement">Bank statement is enough</option>
            </select>
          </label>
          <div className="text-sm sm:col-span-2">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
              Remember this for {line.counterparty || "this payee"}
            </label>
            {remember ? (
              <input
                className={`${inputClass} mt-2`}
                placeholder="Only when the bank text contains… (optional)"
                value={contains}
                onChange={(event) => setContains(event.target.value)}
              />
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={action === "link_invoice" && !documentId}
          className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Save and accept
        </button>
      </div>
    </div>
  );
}

export function BankReviewRow({
  line,
  documents,
  ledger,
  profiles,
  ya,
  busy,
  aiState = null,
  selected,
  onSelect,
  samePayeeCount = 0,
  onAccept,
  onReject,
  onAnswer,
  onUnpost,
}: {
  line: BankLineRecord;
  documents: OpenDocument[];
  ledger: TaxLedgerLine[];
  profiles: UsageProfile[];
  ya: number;
  busy: boolean;
  aiState?: "working" | "queued" | null;
  selected?: boolean;
  onSelect?: (selected: boolean) => void;
  /** Other pending payments to this payee that an answer could also cover. */
  samePayeeCount?: number;
  onAccept: (proposal: Proposal, remember: RememberOption) => void;
  onReject: () => void;
  onAnswer: (answer: string, alsoSamePayee: boolean) => void;
  onUnpost?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [answer, setAnswer] = useState("");
  const [alsoSamePayee, setAlsoSamePayee] = useState(false);
  const proposal = line.proposal;
  const canAccept = proposal != null && proposal.action !== "needs_input";
  const bankText = [
    line.counterparty ? line.type_text : "",
    ...line.details.filter((detail) => detail !== line.counterparty),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li
      className={`rounded-xl border p-3 transition-colors ${
        aiState === "working"
          ? "border-violet-300 bg-violet-50/60 ring-2 ring-violet-200"
          : selected
            ? "border-brand/40 bg-sky-50/40"
            : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start gap-3">
        {onSelect ? (
          <input
            type="checkbox"
            aria-label={`Select ${line.counterparty || line.type_text} on ${formatDate(line.date)}`}
            className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
            checked={selected ?? false}
            onChange={(event) => onSelect(event.target.checked)}
          />
        ) : null}
        <div className="w-20 shrink-0 text-xs text-slate-500">{formatDate(line.date)}</div>
        <div className="min-w-0 flex-1">
          <div className="font-medium text-slate-900">{line.counterparty || line.type_text}</div>
          <div className="truncate text-xs text-slate-500" title={bankText}>
            {bankText}
          </div>
          {aiState === "working" ? (
            <div className="mt-1.5 flex items-center gap-2 text-sm font-medium text-violet-800">
              <Spinner className="h-3.5 w-3.5" />
              The AI accountant is looking at this line…
            </div>
          ) : aiState === "queued" ? (
            <div className="mt-1.5 text-sm text-slate-500">Waiting for the AI accountant…</div>
          ) : null}
          <div className={`mt-1.5 flex flex-wrap items-center gap-2 text-sm ${aiState ? "opacity-50" : ""}`}>
            <span className="font-medium text-slate-800">
              {proposalSummary(proposal, { documents, ledger, profiles, ya })}
            </span>
            {proposal && proposal.action !== "needs_input" ? (
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${CONFIDENCE_STYLES[proposal.confidence]}`}>
                {proposal.origin === "rule"
                  ? "remembered"
                  : proposal.origin === "builtin"
                    ? "standard bank item"
                    : `${proposal.confidence} confidence`}
              </span>
            ) : null}
            {proposal?.evidence === "statement" ? (
              <span className="text-xs text-slate-500">statement is the evidence</span>
            ) : null}
          </div>
          {proposal?.owner_answer ? (
            <p className="mt-1 text-xs leading-5 text-slate-700">
              <span className="font-medium">You said:</span> “{proposal.owner_answer}”
            </p>
          ) : null}
          {proposal?.explanation ? <p className="mt-1 text-xs leading-5 text-slate-600">{proposal.explanation}</p> : null}
          {proposal?.question && !line.ledger_line_id ? (
            <form
              className="mt-2 flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (answer.trim()) onAnswer(answer.trim(), alsoSamePayee && samePayeeCount > 0);
              }}
            >
              <span className="w-full text-sm font-medium text-violet-800">{proposal.question}</span>
              <input
                className={`${inputClass} min-w-48 flex-1`}
                placeholder="e.g. delivery fee for a customer order"
                aria-label={proposal.question}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
              />
              <button
                type="submit"
                disabled={busy || !answer.trim()}
                className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60"
              >
                Send answer
              </button>
              {samePayeeCount > 0 ? (
                <label className="inline-flex w-full items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    className="accent-violet-600"
                    checked={alsoSamePayee}
                    onChange={(event) => setAlsoSamePayee(event.target.checked)}
                  />
                  Use this answer for the {samePayeeCount} other payment{samePayeeCount === 1 ? "" : "s"} to{" "}
                  {line.counterparty} as well
                </label>
              ) : null}
              <span className="w-full text-xs text-slate-500">
                The AI suggests a record from your answer. You still check it and click Accept.
              </span>
            </form>
          ) : null}
        </div>
        <div className={`w-28 shrink-0 text-right font-semibold tabular-nums ${line.direction === "in" ? "text-emerald-700" : "text-slate-900"}`}>
          {line.direction === "in" ? "+" : "−"}
          {formatRm(line.amount)}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap justify-end gap-2">
        {onUnpost ? (
          <button
            type="button"
            disabled={busy}
            onClick={onUnpost}
            className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-60"
          >
            Undo
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={onReject}
              className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-60"
            >
              Reject
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditing((value) => !value)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Edit
            </button>
            <button
              type="button"
              disabled={busy || !canAccept}
              onClick={() => proposal && onAccept(proposal, null)}
              className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
            >
              Accept
            </button>
          </>
        )}
      </div>

      {editing && !onUnpost ? (
        <EditForm
          line={line}
          proposal={proposal}
          documents={documents}
          profiles={profiles}
          onCancel={() => setEditing(false)}
          onSave={(edited, remember) => {
            setEditing(false);
            onAccept(edited, remember);
          }}
        />
      ) : null}
    </li>
  );
}
