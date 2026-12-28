import { useRef, useState } from "react";
import { toast } from "sonner";
import { VaultDropzone } from "@/components/tax/vault/VaultDropzone";
import { formatRm } from "@/lib/taxDashboard";
import { LEDGER_KIND_LABELS } from "@/lib/taxLedgerPage";
import type { ReceiptReading } from "@/lib/bank/aiAccountant";
import { summariseMissingEvidence, type MissingEvidenceItem } from "@/lib/bank/evidence";
import { matchReceipt, type ReceiptCandidate } from "@/lib/bank/receiptMatch";
import { Spinner } from "./BankAiProgress";

type ReadReceipt = {
  key: string;
  file: File;
  receipt: ReceiptReading | null;
  error: string | null;
  candidates: ReceiptCandidate[];
  choice: string;
};

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

export function BankEvidenceTab({
  items,
  aiReady,
  onAttach,
  onReadReceipt,
  onSaveUnmatched,
}: {
  items: MissingEvidenceItem[];
  aiReady: boolean;
  onAttach: (item: MissingEvidenceItem, file: File) => Promise<void>;
  onReadReceipt: (file: File) => Promise<ReceiptReading>;
  onSaveUnmatched: (file: File) => Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reading, setReading] = useState<{ done: number; total: number; file: string } | null>(null);
  const [receipts, setReceipts] = useState<ReadReceipt[]>([]);
  const summary = summariseMissingEvidence(items);

  const attach = async (item: MissingEvidenceItem, file: File) => {
    setBusyId(item.bankLine.id);
    try {
      await onAttach(item, file);
      toast.success("Evidence attached");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setBusyId(null);
    }
  };

  const readAll = async (files: File[]) => {
    if (!aiReady) {
      toast.error("Enter an OpenAI API key so the AI can read the receipts");
      return;
    }
    const results: ReadReceipt[] = [];
    for (const [index, file] of files.entries()) {
      setReading({ done: index, total: files.length, file: file.name });
      const key = `${file.name}-${file.size}-${Date.now()}-${index}`;
      try {
        const receipt = await onReadReceipt(file);
        const candidates = matchReceipt(receipt, items);
        results.push({ key, file, receipt, error: null, candidates, choice: candidates[0]?.item.bankLine.id ?? "" });
      } catch (error) {
        results.push({
          key,
          file,
          receipt: null,
          error: error instanceof Error ? error.message : "Could not read the receipt",
          candidates: [],
          choice: "",
        });
      }
    }
    setReading(null);
    setReceipts((current) => [...results, ...current]);
  };

  const confirm = async (read: ReadReceipt) => {
    const candidate = read.candidates.find((item) => item.item.bankLine.id === read.choice);
    setBusyId(read.key);
    try {
      if (candidate) {
        await onAttach(candidate.item, read.file);
        toast.success(`Attached to ${candidate.item.bankLine.counterparty || "the payment"}`);
      } else {
        await onSaveUnmatched(read.file);
        toast.success("Saved to the vault as unclassified");
      }
      setReceipts((current) => current.filter((item) => item.key !== read.key));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the receipt");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
        {summary.count === 0
          ? "Every recorded bank line has its evidence."
          : `${summary.count} recorded line(s) without a receipt or invoice · ${formatRm(summary.total)} unsupported.`}
      </p>

      <VaultDropzone
        disabled={summary.count === 0}
        uploading={reading}
        onFiles={(files) => void readAll(files)}
        inputRef={inputRef}
        inputId="bank-receipt-input"
        prompt="Drag receipts here and the AI will match them"
        busyLabel="Reading receipt"
      />
      {reading ? (
        <div role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-slate-700">
          <Spinner className="h-4 w-4 text-violet-600" />
          The AI is reading {reading.file} and looking for the matching payment…
        </div>
      ) : null}

      {receipts.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">Confirm the matches</h3>
          <ul className="space-y-2">
            {receipts.map((read) => (
              <li key={read.key} className="rounded-xl border border-violet-200 bg-violet-50/50 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-900">{read.file.name}</span>
                  {read.receipt ? (
                    <span className="text-slate-600">
                      {read.receipt.vendor || "Unknown seller"} · {read.receipt.date ? formatDate(read.receipt.date) : "no date"} ·{" "}
                      {read.receipt.currency === "MYR" ? formatRm(read.receipt.total) : `${read.receipt.currency} ${read.receipt.total.toFixed(2)}`}
                    </span>
                  ) : (
                    <span className="text-rose-700">{read.error}</span>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select
                    className="min-w-56 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                    value={read.choice}
                    onChange={(event) =>
                      setReceipts((current) =>
                        current.map((item) => (item.key === read.key ? { ...item, choice: event.target.value } : item)),
                      )
                    }
                  >
                    {read.candidates.map((candidate) => (
                      <option key={candidate.item.bankLine.id} value={candidate.item.bankLine.id}>
                        {formatDate(candidate.item.bankLine.date)} · {candidate.item.bankLine.counterparty || candidate.item.bankLine.type_text} ·{" "}
                        {formatRm(candidate.item.bankLine.amount)}
                      </option>
                    ))}
                    <option value="">No match: save to the vault unclassified</option>
                  </select>
                  <button
                    type="button"
                    disabled={busyId != null}
                    onClick={() => void confirm(read)}
                    className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceipts((current) => current.filter((item) => item.key !== read.key))}
                    className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100"
                  >
                    Dismiss
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {items.length > 0 ? (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {items.map((item) => (
            <li key={item.bankLine.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
              <span className="w-20 shrink-0 text-xs text-slate-500">{formatDate(item.bankLine.date)}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium text-slate-900">{item.bankLine.counterparty || item.bankLine.type_text}</span>
                <span className="block text-xs text-slate-500">
                  {LEDGER_KIND_LABELS[item.ledgerLine.kind]}
                  {item.ledgerLine.statement_description ? ` · ${item.ledgerLine.statement_description}` : ""}
                </span>
              </span>
              <span className="w-28 text-right font-semibold tabular-nums">{formatRm(item.bankLine.amount)}</span>
              <label
                className={`rounded-lg border border-slate-200 px-3 py-1.5 font-medium ${
                  busyId === item.bankLine.id ? "text-slate-400" : "cursor-pointer text-brand hover:bg-slate-50"
                }`}
              >
                {busyId === item.bankLine.id ? "Uploading…" : "Upload"}
                <input
                  type="file"
                  className="sr-only"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                  disabled={busyId != null}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void attach(item, file);
                  }}
                />
              </label>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
