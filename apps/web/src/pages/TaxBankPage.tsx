import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { NavIcon } from "@/components/nav/NavIcon";
import { BankEvidenceTab } from "@/components/tax/bank/BankEvidenceTab";
import { BankReviewTab, type ReviewRun } from "@/components/tax/bank/BankReviewTab";
import { BankStatementsTab, type ImportProgress } from "@/components/tax/bank/BankStatementsTab";
import { useAuth } from "@/hooks/useAuth";
import { useBankAccountant, type RememberOption, type ReviewProgress } from "@/hooks/useBankAccountant";
import { useOrganization } from "@/hooks/useOrganization";
import { currentYaForm } from "@/lib/taxDashboard";
import { samePayeeLines } from "@/lib/bank/bankPage";
import type { BankLineRecord, BankStatementRecord, Proposal } from "@/lib/bank/types";

type Tab = "statements" | "review" | "evidence";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function TaxBankPage() {
  const { user } = useAuth();
  const { orgId, settings } = useOrganization(user?.id);
  const accountant = useBankAccountant(orgId, settings);
  const { bank, tax } = accountant;
  const [tab, setTab] = useState<Tab>(bank.statements.length > 0 ? "review" : "statements");
  const [apiKey, setApiKey] = useState("");
  const [importing, setImporting] = useState<ImportProgress | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewRun, setReviewRun] = useState<ReviewRun | null>(null);
  const [activity, setActivity] = useState<ReviewProgress | null>(null);
  const stopRef = useRef(false);
  const aiReady = apiKey.trim().length > 0;

  if (currentYaForm(tax) !== "B") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="mb-3 text-2xl font-bold">Bank statements</h1>
        <p className="mb-6 text-slate-700">
          The AI accountant prepares business accounts, so it applies to Form B only.
        </p>
        <Link to="/tax/wizard" className="font-medium text-brand hover:underline">
          Open the tax wizard
        </Link>
      </div>
    );
  }

  const pendingCount = bank.lines.filter((line) => line.status === "pending").length;

  const handleFiles = async (files: File[]) => {
    const pdfs = files.filter((file) => file.name.toLowerCase().endsWith(".pdf"));
    if (pdfs.length === 0) {
      toast.error("Choose bank statement PDFs");
      return;
    }
    setImporting({ done: 0, total: pdfs.length, file: pdfs[0].name, review: null });
    let imported = 0;
    for (const [index, file] of pdfs.entries()) {
      setImporting({ done: index, total: pdfs.length, file: file.name, review: null });
      const onProgress = (review: ReviewProgress) =>
        setImporting((previous) => (previous ? { ...previous, review } : previous));
      try {
        let result = await accountant.importFiles(file, apiKey, false, onProgress);
        if (result.status === "duplicate") {
          const replace = window.confirm(
            `${file.name} covers the same period as ${result.existing.original_filename || "an imported statement"}. Replace it? Lines already in the ledger keep their records.`,
          );
          if (replace) result = await accountant.importFiles(file, apiKey, true, onProgress);
        }
        if (result.status === "error") toast.error(`${file.name}: ${result.error}`);
        if (result.status === "imported") {
          imported += 1;
          if (!result.record.proof.ok) {
            toast.warning(`${file.name}: the balances do not agree. Check the Statements tab.`);
          }
        }
      } catch (error) {
        toast.error(`${file.name}: ${errorMessage(error, "Import failed")}`);
      }
    }
    setImporting(null);
    if (imported > 0) {
      toast.success(`${imported} statement(s) read. Review the proposed records.`);
      setTab("review");
    }
  };

  const handleDeleteStatement = async (statement: BankStatementRecord) => {
    const posted = bank.lines.filter((line) => line.statement_id === statement.id && line.ledger_line_id).length;
    const message = posted
      ? `Delete this statement? ${posted} line(s) already in the ledger will be undone: records posted from the statement are deleted, and linked invoices or entries are kept but unlinked.`
      : "Delete this statement and its lines? The PDF stays in the vault.";
    if (!window.confirm(message)) return;
    try {
      await accountant.removeStatement(statement.id);
      toast.success("Statement deleted");
    } catch (error) {
      toast.error(errorMessage(error, "Delete failed"));
    }
  };

  const runAccountant = async (lines: BankLineRecord[], title: string, answers?: Record<string, string>) => {
    if (lines.length === 0 || reviewRun) return;
    stopRef.current = false;
    setReviewRun({
      title,
      targets: lines.map((line) => line.id),
      progress: { done: 0, total: lines.length, current: [] },
      stopping: false,
    });
    try {
      const result = await accountant.propose(lines, apiKey, {
        answers,
        onProgress: (progress) => setReviewRun((previous) => (previous ? { ...previous, progress } : previous)),
        shouldStop: () => stopRef.current,
      });
      if (result.stopped) toast.info(`Stopped after ${result.done} of ${result.total} line(s)`);
      else toast.success(`The AI accountant reviewed ${result.total} line(s)`);
    } catch (error) {
      toast.error(errorMessage(error, "The AI accountant could not finish"));
    } finally {
      setReviewRun(null);
    }
  };

  const stopAccountant = () => {
    stopRef.current = true;
    setReviewRun((previous) => (previous ? { ...previous, stopping: true } : previous));
  };

  const run = async (id: string, task: () => Promise<unknown>, success?: string) => {
    setBusyId(id);
    try {
      await task();
      if (success) toast.success(success);
    } catch (error) {
      toast.error(errorMessage(error, "Something went wrong"));
    } finally {
      setBusyId(null);
    }
  };

  const handlers = {
    onAccept: (line: BankLineRecord, proposal: Proposal, remember: RememberOption) =>
      void run(line.id, () => accountant.accept(line, proposal, remember)),
    onReject: (line: BankLineRecord) => void run(line.id, () => accountant.reject(line)),
    onAnswer: (line: BankLineRecord, answer: string, alsoSamePayee: boolean) => {
      const lines = alsoSamePayee ? [line, ...samePayeeLines(line, bank.lines)] : [line];
      void runAccountant(
        lines,
        "The AI accountant is using your answer",
        Object.fromEntries(lines.map((item) => [item.id, answer])),
      );
    },
    onUnpost: (line: BankLineRecord) =>
      void run(line.id, () => accountant.unpost(line), "Returned to the review queue"),
  };

  const acceptLines = (lines: BankLineRecord[]) =>
    void run("all", async () => {
      let accepted = 0;
      const failures: string[] = [];
      const toAccept = lines.filter((line) => line.proposal && line.proposal.action !== "needs_input");
      try {
        for (const [index, line] of toAccept.entries()) {
          setActivity({ done: index, total: toAccept.length, current: [line] });
          try {
            await accountant.accept(line, line.proposal!);
            accepted += 1;
          } catch (error) {
            failures.push(`${line.counterparty || line.type_text}: ${errorMessage(error, "failed")}`);
          }
        }
      } finally {
        setActivity(null);
      }
      if (accepted > 0) toast.success(`${accepted} line(s) recorded`);
      if (failures.length > 0) toast.error(failures.slice(0, 3).join("\n"));
    });

  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: "statements", label: "Statements", count: bank.statements.length },
    { id: "review", label: "Review", count: pendingCount },
    { id: "evidence", label: "Missing evidence", count: accountant.evidenceItems.length },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">Bank statements</h1>
        <p className="text-sm text-slate-600">
          Your AI accountant reads each statement, checks that every balance adds up, and proposes a
          record for each line. Nothing reaches the ledger until you accept it.
        </p>
      </header>

      <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3">
        <label className="block text-sm">
          <span className="mb-1 flex items-center gap-1.5 font-medium text-slate-700">
            <NavIcon name="sparkles" className="h-4 w-4 text-violet-600" />
            OpenAI API key
          </span>
          <input
            type="password"
            autoComplete="off"
            placeholder="sk-…"
            className="w-full max-w-md rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand focus:outline-none"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
        </label>
        <p className="mt-2 text-xs leading-5 text-slate-600">
          Used to categorise lines, read other banks&apos; statements and read receipts. Invoice
          matches, entries you already made and remembered payees work without it. Only the
          transaction lines are sent, with long reference numbers masked. The key stays in memory
          until this page is reloaded. Suggestions are working-paper help, not tax advice.
        </p>
      </div>

      <nav className="flex gap-1 border-b border-slate-200">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
              tab === item.id
                ? "border-brand text-brand"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            {item.label}
            {item.count ? (
              <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                {item.count}
              </span>
            ) : null}
          </button>
        ))}
      </nav>

      {tab === "statements" ? (
        <BankStatementsTab
          statements={bank.statements}
          lines={bank.lines}
          importing={importing}
          onFiles={(files) => void handleFiles(files)}
          onDelete={(statement) => void handleDeleteStatement(statement)}
        />
      ) : null}

      {tab === "review" ? (
        <BankReviewTab
          lines={bank.lines}
          rules={bank.rules}
          documents={accountant.openDocuments}
          ledger={tax.ledger}
          profiles={tax.usageProfiles}
          ya={accountant.context.ya}
          busyId={busyId}
          run={reviewRun}
          activity={activity}
          aiReady={aiReady}
          handlers={handlers}
          onAcceptLines={acceptLines}
          onRunAccountant={(lines, title) => void runAccountant(lines, title)}
          onStopAccountant={stopAccountant}
          onRecheck={(lines) => void run("all", () => accountant.recheck(lines), "Matches checked again")}
          onDeleteRule={(rule) => void run(rule.id, () => accountant.deletePayeeRule(rule.id), "Payee forgotten")}
        />
      ) : null}

      {tab === "evidence" ? (
        <BankEvidenceTab
          items={accountant.evidenceItems}
          aiReady={aiReady}
          onAttach={accountant.attachEvidence}
          onReadReceipt={(file) => accountant.readReceipt(file, apiKey)}
          onSaveUnmatched={accountant.saveUnmatchedReceipt}
        />
      ) : null}

      {tax.usageProfiles.length === 0 ? (
        <p className="text-xs text-slate-500">
          Car, phone, internet or home-office costs are shared with private use. Add a usage profile
          in{" "}
          <Link to="/tax/assets" className="font-medium text-brand hover:underline">
            Assets
          </Link>{" "}
          so only the business share is claimed.
        </p>
      ) : null}
    </div>
  );
}
