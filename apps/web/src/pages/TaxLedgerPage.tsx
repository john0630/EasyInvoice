import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { KIND_LABELS, type DocumentKind } from "@easy-invoice/shared";
import { EXPENSE_HEADS, expenseHeadLabel } from "@easy-invoice/tax";
import { useAuth } from "@/hooks/useAuth";
import { useDocumentOps } from "@/hooks/useDocument";
import { useOrganization } from "@/hooks/useOrganization";
import { useSelfBilled } from "@/hooks/useSelfBilled";
import {
  FORM_BE_IMPORT_BLOCKED,
  importAmount,
  importDocumentAsBusinessIncome,
} from "@/lib/taxImport";
import {
  DEFAULT_LEDGER_PAGE_SIZE,
  LEDGER_PAGE_SIZES,
  LEDGER_YA,
  MANUAL_LEDGER_KINDS,
  WIZARD_LEDGER_KIND_COPY,
  buildManualLedgerLine,
  isLedgerPageSize,
  ledgerAttachmentForLine,
  ledgerLinesForYa,
  ledgerPageForLineId,
  paginateLedgerLines,
  listIncomeImportDocuments,
  listSelfBilledExpenseImportDocuments,
  type ImportListDocument,
  type ManualLedgerInput,
  type SelfBilledExpenseImportInvoice,
} from "@/lib/taxLedgerPage";
import {
  FORM_BE_SELF_BILLED_IMPORT_BLOCKED,
  importSelfBilledAsBusinessExpense,
  type SelfBilledExpenseInvoice,
} from "@/lib/taxSelfBilledImport";
import type { StoredSelfBilledInvoice } from "@/lib/selfBilledStorage";
import {
  applyCategoriseAccept,
  canAnalyseWithOpenAi,
  isExpenseLikeKind,
  requestLedgerCategorisation,
  type CategoriseSuggestion,
} from "@/lib/taxOpenAiCategorise";
import { DEFAULT_YA, RELIEF_SPEND_FIELDS, emptyTaxYear } from "@/lib/taxProfileDefaults";
import { syncAcceptedCategoryToSources } from "@/lib/taxCategorySync";
import { deleteLedgerRecord } from "@/lib/taxLedgerDelete";
import { saveManualLedgerLineWithAttachment } from "@/lib/taxManualLedgerSave";
import {
  loadTaxState,
  saveLedgerLine,
  type TaxLedgerKind,
  type TaxLedgerLine,
  type TaxVaultFile,
} from "@/lib/taxStorage";
import { refreshTaxUploadUrls, taxUploadUrl } from "@/lib/taxUploads";
import type { DbDocument } from "@/lib/supabase";

const inputClass =
  "w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand/30 text-sm";

const KIND_LABELS_LEDGER: Record<TaxLedgerKind, string> = {
  employment: "Employment",
  business_income: "Business income",
  business_expense: "Business expense",
  other_income: "Other income",
  relief: "Relief",
  personal: "Personal",
  donation: "Donation",
  zakat: "Zakat",
  pcb: "PCB",
  capital_purchase: "Capital purchase",
  drawing: "Drawing",
};

const EMPTY_FORM: ManualLedgerInput = {
  date: "",
  description: "",
  amount: "",
  kind: "business_income",
  relief_type: "",
  expense_head: "",
};

type LineReview = {
  lineId: string;
  suggestion: CategoriseSuggestion;
  draftHead: string;
  draftDescription: string;
  draftKind: CategoriseSuggestion["suggested_kind"];
};

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function toImportDoc(doc: DbDocument): ImportListDocument {
  return {
    id: doc.id,
    kind: doc.kind,
    number: doc.number,
    issue_date: doc.issue_date,
    grand_total: Number(doc.grand_total),
    amount_paid: doc.amount_paid == null ? null : Number(doc.amount_paid),
  };
}

function toSelfBilledImportInvoice(
  invoice: StoredSelfBilledInvoice,
): SelfBilledExpenseInvoice {
  return {
    ...invoice,
    total_payable_amount: invoice.totals.total_payable_amount,
  };
}

function toSelfBilledListInvoice(
  invoice: StoredSelfBilledInvoice,
): SelfBilledExpenseImportInvoice {
  return {
    id: invoice.id,
    number: invoice.number,
    issue_date: invoice.issue_date,
    status: invoice.status,
    total_payable_amount: invoice.totals.total_payable_amount,
  };
}

function formatRm(amount: number): string {
  return `RM${amount}`;
}

export function TaxLedgerPage() {
  const { user } = useAuth();
  const { orgId, settings } = useOrganization(user?.id);
  const { listDocuments } = useDocumentOps(orgId, settings);
  const { listInvoices } = useSelfBilled(orgId, settings);
  const [ledger, setLedger] = useState<TaxLedgerLine[]>([]);
  const [vault, setVault] = useState<TaxVaultFile[]>([]);
  const [hasBusiness, setHasBusiness] = useState(false);
  const [docs, setDocs] = useState<ImportListDocument[]>([]);
  const [selfBilled, setSelfBilled] = useState<StoredSelfBilledInvoice[]>([]);
  const [form, setForm] = useState<ManualLedgerInput>({
    ...EMPTY_FORM,
    date: todayIso(),
  });
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{
    reason: string;
    existingLineId?: string;
  } | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [analysingId, setAnalysingId] = useState<string | null>(null);
  const [reviews, setReviews] = useState<LineReview[]>([]);
  const [reviewErrors, setReviewErrors] = useState<Record<string, string>>({});
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState(DEFAULT_LEDGER_PAGE_SIZE);
  const ledgerLinesRef = useRef<HTMLElement | null>(null);
  const scrollLedgerLinesAfterPageChange = useRef(false);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const [attachment, setAttachment] = useState<File | null>(null);

  const goToLedgerPage = (page: number) => {
    scrollLedgerLinesAfterPageChange.current = true;
    setLedgerPage(page);
  };

  const reloadLedger = () => {
    const state = loadTaxState();
    setLedger(state.ledger);
    setVault(state.vault);
    const year =
      state.years.find((item) => item.ya === DEFAULT_YA) ?? emptyTaxYear();
    setHasBusiness(year.has_business);
  };

  useEffect(() => {
    reloadLedger();
    void refreshTaxUploadUrls().then(() => {
      setVault(loadTaxState().vault);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = (await listDocuments()) as DbDocument[];
        if (!cancelled) setDocs(data.map(toImportDoc));
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Failed to load documents",
        );
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [listDocuments, orgId]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await listInvoices();
        if (!cancelled) setSelfBilled(data);
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Failed to load self-billed invoices",
        );
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [listInvoices, orgId]);

  const yearLines = useMemo(
    () => ledgerLinesForYa(ledger, LEDGER_YA),
    [ledger],
  );
  const pagedLines = useMemo(
    () => paginateLedgerLines(yearLines, ledgerPage, ledgerPageSize),
    [yearLines, ledgerPage, ledgerPageSize],
  );

  useEffect(() => {
    if (pagedLines.page !== ledgerPage) setLedgerPage(pagedLines.page);
  }, [pagedLines.page, ledgerPage]);

  useEffect(() => {
    if (!scrollLedgerLinesAfterPageChange.current) return;
    scrollLedgerLinesAfterPageChange.current = false;
    ledgerLinesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [ledgerPage, pagedLines.items]);

  useEffect(() => {
    const showHashedLine = () => {
      const hash = window.location.hash;
      if (!hash.startsWith("#ledger-line-")) return;
      const lineId = hash.slice("#ledger-line-".length);
      const page = ledgerPageForLineId(yearLines, lineId, ledgerPageSize);
      if (page) setLedgerPage(page);
    };
    showHashedLine();
    window.addEventListener("hashchange", showHashedLine);
    return () => window.removeEventListener("hashchange", showHashedLine);
  }, [yearLines, ledgerPageSize]);

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith("#ledger-line-")) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: "center" });
  }, [pagedLines.page, pagedLines.items]);

  const importItems = useMemo(
    () => listIncomeImportDocuments(docs, ledger, LEDGER_YA),
    [docs, ledger],
  );
  const selfBilledImportItems = useMemo(
    () =>
      listSelfBilledExpenseImportDocuments(
        selfBilled.map(toSelfBilledListInvoice),
        ledger,
        LEDGER_YA,
      ),
    [selfBilled, ledger],
  );

  const handleManualSave = async () => {
    const result = buildManualLedgerLine(form, LEDGER_YA);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setSaving(true);
    try {
      await saveManualLedgerLineWithAttachment(result.line, attachment);
      reloadLedger();
      setForm({ ...EMPTY_FORM, date: todayIso(), expense_head: "" });
      setAttachment(null);
      if (attachmentInputRef.current) attachmentInputRef.current.value = "";
      toast.success("Ledger line saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (line: TaxLedgerLine) => {
    if (!confirm("Delete this ledger line?")) return;
    setDeletingId(line.id);
    try {
      await deleteLedgerRecord(line);
      reloadLedger();
      toast.success("Ledger line deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed");
    } finally {
      setDeletingId(null);
    }
  };

  const handleImport = async (doc: ImportListDocument) => {
    setImportingId(doc.id);
    try {
      const result = await importDocumentAsBusinessIncome(doc, LEDGER_YA);
      reloadLedger();
      if (!result.ok) {
        setDuplicate({
          reason: result.reason,
          existingLineId: result.existingLineId,
        });
        toast.error(result.reason);
        return;
      }
      setDuplicate(null);
      toast.success("Imported as business income");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setImportingId(null);
    }
  };

  const analyseLines = async (lines: TaxLedgerLine[]) => {
    if (!canAnalyseWithOpenAi(apiKey)) {
      toast.error("Enter an OpenAI API key");
      return;
    }
    const nextErrors: Record<string, string> = { ...reviewErrors };
    for (const line of lines) {
      setAnalysingId(line.id);
      const invoice = selfBilled.find(
        (item) => item.id === line.source_document_id,
      );
      const result = await requestLedgerCategorisation({
        apiKey,
        line,
        selfBilled: invoice
          ? {
              number: invoice.number,
              supplier_name: invoice.supplier.name,
              descriptions: invoice.line_items
                .map((item) => item.description.trim())
                .filter(Boolean),
            }
          : undefined,
      });
      if (!result.ok) {
        nextErrors[line.id] = result.error;
        setReviewErrors({ ...nextErrors });
        if (result.error.toLowerCase().includes("api key") || result.error.includes("401")) {
          toast.error(result.error);
          break;
        }
        continue;
      }
      delete nextErrors[line.id];
      setReviewErrors({ ...nextErrors });
      setReviews((current) => {
        const without = current.filter((item) => item.lineId !== line.id);
        return [
          ...without,
          {
            lineId: line.id,
            suggestion: result.suggestion,
            draftHead: result.suggestion.expense_head,
            draftDescription: result.suggestion.statement_description,
            draftKind: result.suggestion.suggested_kind,
          },
        ];
      });
    }
    setAnalysingId(null);
  };

  const handleAcceptReview = async (review: LineReview) => {
    const line = ledger.find((item) => item.id === review.lineId);
    if (!line) return;
    const expenseHead =
      review.draftKind === "capital_purchase"
        ? "capital_purchase"
        : review.draftHead;
    if (review.draftKind !== "personal" && !EXPENSE_HEADS.some((head) => head.id === expenseHead)) {
      toast.error("Unknown expense head");
      return;
    }
    try {
      const accepted = applyCategoriseAccept(line, {
        expense_head: (expenseHead || "other_expenses") as CategoriseSuggestion["expense_head"],
        statement_description: review.draftDescription,
        suggested_kind: review.draftKind,
      });
      await saveLedgerLine(accepted);
      await syncAcceptedCategoryToSources(accepted);
      setReviews((current) =>
        current.filter((item) => item.lineId !== review.lineId),
      );
      reloadLedger();
      try {
        setSelfBilled(await listInvoices());
      } catch {
        // Ledger and vault already saved; the self-billed editor reloads on open.
      }
      toast.success("Category saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    }
  };

  const handleSelfBilledImport = async (invoiceId: string) => {
    const invoice = selfBilled.find((item) => item.id === invoiceId);
    if (!invoice) {
      toast.error("Self-billed invoice not found");
      return;
    }
    setImportingId(invoice.id);
    try {
      const result = await importSelfBilledAsBusinessExpense(
        toSelfBilledImportInvoice(invoice),
        LEDGER_YA,
      );
      reloadLedger();
      if (!result.ok) {
        setDuplicate({
          reason: result.reason,
          existingLineId: result.existingLineId,
        });
        toast.error(result.reason);
        return;
      }
      setDuplicate(null);
      toast.success("Imported as business expense");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Import failed");
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold mb-2">Tax ledger</h1>
      <p className="text-sm text-slate-600 mb-6">
        Income, expenses, reliefs, and other lines for YA {LEDGER_YA}.
      </p>

      <section className="mb-8 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
        <h2 className="text-lg font-semibold">OpenAI categorisation</h2>
        <p className="text-sm text-slate-600">
          Suggestions are working-paper help. You remain responsible for the YA
          file. The key stays in memory until this page is reloaded.
        </p>
        <label className="block text-sm">
          <span className="mb-1 block text-slate-600">OpenAI API key</span>
          <input
            type="password"
            autoComplete="off"
            className={inputClass}
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={!canAnalyseWithOpenAi(apiKey) || analysingId != null}
          className="px-4 py-2 rounded-lg bg-brand text-white text-sm font-medium disabled:opacity-60"
          onClick={() => {
            void analyseLines(
              yearLines.filter((line) => isExpenseLikeKind(line.kind)),
            );
          }}
        >
          {analysingId ? "Analysing…" : "Analyse with OpenAI"}
        </button>
        {!canAnalyseWithOpenAi(apiKey) ? (
          <p className="text-sm text-slate-500">
            Enter an OpenAI API key to analyse ledger categories.
          </p>
        ) : null}
      </section>

      <section ref={ledgerLinesRef} id="ledger-lines" className="mb-8 scroll-mt-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-semibold">Ledger lines</h2>
          {yearLines.length > 0 ? (
            <label className="text-sm text-slate-600">
              <span className="mr-2">Lines per page</span>
              <select
                className="rounded-lg border border-slate-200 px-2 py-1 text-sm"
                value={ledgerPageSize}
                onChange={(event) => {
                  const nextSize = Number(event.target.value);
                  if (!isLedgerPageSize(nextSize)) return;
                  setLedgerPageSize(nextSize);
                  setLedgerPage(1);
                }}
              >
                {LEDGER_PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        {yearLines.length === 0 ? (
          <p className="text-sm text-slate-500">No ledger lines for YA {LEDGER_YA} yet.</p>
        ) : (
          <ul className="space-y-2">
            {pagedLines.items.map((line) => {
              const attachment = ledgerAttachmentForLine(line, vault);
              const previewUrl = attachment ? taxUploadUrl(attachment.id) : "";
              return (
              <li
                key={line.id}
                id={`ledger-line-${line.id}`}
                className="rounded-lg border border-slate-200 bg-white px-4 py-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    {attachment && previewUrl ? (
                      <a
                        href={previewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-brand"
                      >
                        {line.description}
                      </a>
                    ) : (
                      <p className="font-medium text-slate-800">{line.description}</p>
                    )}
                    <p className="text-sm text-slate-500">
                      {line.date} · {KIND_LABELS_LEDGER[line.kind]}
                      {line.relief_type ? ` · ${line.relief_type}` : ""} ·{" "}
                      {line.source}
                      {attachment ? ` · ${attachment.original_filename}` : ""}
                    </p>
                    {isExpenseLikeKind(line.kind) ? (
                      <p className="text-sm text-slate-600">
                        {expenseHeadLabel(line.expense_head)}
                        {line.statement_description
                          ? ` · ${line.statement_description}`
                          : ""}
                      </p>
                    ) : null}
                    {reviewErrors[line.id] ? (
                      <p className="text-sm text-red-500">{reviewErrors[line.id]}</p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="font-medium">{formatRm(line.amount)}</p>
                    {isExpenseLikeKind(line.kind) ? (
                      <button
                        type="button"
                        disabled={
                          !canAnalyseWithOpenAi(apiKey) || analysingId != null
                        }
                        className="text-xs text-brand disabled:opacity-60"
                        onClick={() => {
                          void analyseLines([line]);
                        }}
                      >
                        {analysingId === line.id ? "Analysing…" : "Analyse"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={deletingId === line.id}
                      className="text-xs text-red-400 disabled:opacity-60"
                      onClick={() => {
                        void handleDelete(line);
                      }}
                    >
                      {deletingId === line.id ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </div>
                {reviews
                  .filter((review) => review.lineId === line.id)
                  .map((review) => (
                    <div
                      key={review.lineId}
                      className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
                    >
                      <p className="text-sm text-slate-700">
                        Current: {expenseHeadLabel(line.expense_head)} ·{" "}
                        {KIND_LABELS_LEDGER[line.kind]}
                      </p>
                      <p className="text-sm text-slate-600">
                        {review.suggestion.category_valid
                          ? "Current category looks acceptable."
                          : "Current category should be reviewed."}{" "}
                        {review.suggestion.reason}
                      </p>
                      <label className="block text-sm">
                        <span className="mb-1 block text-slate-600">
                          Suggested expense head
                        </span>
                        <select
                          className={inputClass}
                          value={review.draftHead}
                          onChange={(event) =>
                            setReviews((current) =>
                              current.map((item) =>
                                item.lineId === review.lineId
                                  ? { ...item, draftHead: event.target.value }
                                  : item,
                              ),
                            )
                          }
                        >
                          {EXPENSE_HEADS.map((head) => (
                            <option key={head.id} value={head.id}>
                              {head.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-sm">
                        <span className="mb-1 block text-slate-600">
                          Statement description
                        </span>
                        <input
                          className={inputClass}
                          value={review.draftDescription}
                          onChange={(event) =>
                            setReviews((current) =>
                              current.map((item) =>
                                item.lineId === review.lineId
                                  ? {
                                      ...item,
                                      draftDescription: event.target.value,
                                    }
                                  : item,
                              ),
                            )
                          }
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="mb-1 block text-slate-600">
                          Suggested kind
                        </span>
                        <select
                          className={inputClass}
                          value={review.draftKind}
                          onChange={(event) =>
                            setReviews((current) =>
                              current.map((item) =>
                                item.lineId === review.lineId
                                  ? {
                                      ...item,
                                      draftKind: event.target
                                        .value as CategoriseSuggestion["suggested_kind"],
                                    }
                                  : item,
                              ),
                            )
                          }
                        >
                          <option value="business_expense">Business expense</option>
                          <option value="capital_purchase">Capital purchase</option>
                          <option value="personal">Personal</option>
                        </select>
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="px-3 py-1.5 rounded-lg bg-brand text-white text-sm font-medium"
                          onClick={() => {
                            void handleAcceptReview(review);
                          }}
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm"
                          onClick={() =>
                            setReviews((current) =>
                              current.filter(
                                (item) => item.lineId !== review.lineId,
                              ),
                            )
                          }
                        >
                          Keep current
                        </button>
                      </div>
                    </div>
                  ))}
              </li>
              );
            })}
          </ul>
        )}
        {yearLines.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
            <p>
              Showing {(pagedLines.page - 1) * pagedLines.pageSize + 1}–
              {Math.min(pagedLines.page * pagedLines.pageSize, pagedLines.total)} of{" "}
              {pagedLines.total}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-60"
                disabled={pagedLines.page <= 1}
                onClick={() => goToLedgerPage(Math.max(1, pagedLines.page - 1))}
              >
                Previous
              </button>
              <span>
                Page {pagedLines.page} of {pagedLines.pageCount}
              </span>
              <button
                type="button"
                className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-60"
                disabled={pagedLines.page >= pagedLines.pageCount}
                onClick={() =>
                  goToLedgerPage(Math.min(pagedLines.pageCount, pagedLines.page + 1))
                }
              >
                Next
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="mb-8">
        <h2 className="text-lg font-semibold mb-3">Add a line</h2>
        <form
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleManualSave();
          }}
        >
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Date</span>
            <input
              type="date"
              className={inputClass}
              value={form.date}
              onChange={(event) =>
                setForm((current) => ({ ...current, date: event.target.value }))
              }
              required
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Description</span>
            <input
              type="text"
              className={inputClass}
              value={form.description}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              required
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Amount</span>
            <input
              type="number"
              min="0"
              step="0.01"
              className={inputClass}
              value={form.amount}
              onChange={(event) =>
                setForm((current) => ({ ...current, amount: event.target.value }))
              }
              required
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Kind</span>
            <select
              className={inputClass}
              value={form.kind}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  kind: event.target.value,
                  relief_type:
                    event.target.value === "relief" ? current.relief_type : "",
                  expense_head:
                    event.target.value === "capital_purchase"
                      ? "capital_purchase"
                      : event.target.value === "business_expense"
                        ? current.expense_head
                        : "",
                }))
              }
              required
            >
              {MANUAL_LEDGER_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {KIND_LABELS_LEDGER[kind]}
                </option>
              ))}
            </select>
          </label>
          {(form.kind === "business_expense" ||
            form.kind === "capital_purchase") && (
            <label className="block text-sm">
              <span className="mb-1 block text-slate-600">
                Expense head (optional)
              </span>
              <select
                className={inputClass}
                value={form.expense_head ?? ""}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    expense_head: event.target.value,
                    kind:
                      event.target.value === "capital_purchase"
                        ? "capital_purchase"
                        : current.kind === "capital_purchase" &&
                            event.target.value !== "capital_purchase"
                          ? "business_expense"
                          : current.kind,
                  }))
                }
              >
                <option value="">Leave blank</option>
                {EXPENSE_HEADS.map((head) => (
                  <option key={head.id} value={head.id}>
                    {head.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">
              Attachment / evidence (optional)
            </span>
            <input
              ref={attachmentInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              className={inputClass}
              onChange={(event) =>
                setAttachment(event.target.files?.[0] ?? null)
              }
            />
            <span className="mt-1 block text-xs text-slate-500">
              PDF, JPG, PNG, or WEBP up to 10 MB. The file is stored in the vault
              and linked to this line.
            </span>
            {attachment ? (
              <span className="mt-1 block text-xs text-slate-600">
                Selected: {attachment.name}
              </span>
            ) : null}
          </label>
          {form.kind === "relief" && (
            <label className="block text-sm">
              <span className="mb-1 block text-slate-600">Relief type</span>
              <select
                className={inputClass}
                value={form.relief_type ?? ""}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    relief_type: event.target.value,
                  }))
                }
                required
              >
                <option value="">Select relief type</option>
                {RELIEF_SPEND_FIELDS.map((field) => (
                  <option key={field.key} value={field.key}>
                    {field.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="text-sm text-slate-500">{WIZARD_LEDGER_KIND_COPY}</p>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-brand text-white text-sm font-medium disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save line"}
          </button>
        </form>
      </section>

      <section className="mb-8">
        <details className="group rounded-lg border border-slate-200 bg-white">
          <summary className="cursor-pointer list-none px-4 py-3 text-lg font-semibold text-slate-800 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center justify-between gap-3">
              <span>
                Import invoices and receipts
                {importItems.length > 0 ? ` (${importItems.length})` : ""}
              </span>
              <span className="text-sm font-normal text-slate-500 group-open:hidden">
                Expand
              </span>
              <span className="hidden text-sm font-normal text-slate-500 group-open:inline">
                Collapse
              </span>
            </span>
          </summary>
          <div className="border-t border-slate-200 px-4 py-3">
            <p className="text-sm text-slate-600 mb-3">
              Saved YA {LEDGER_YA} invoices and receipts that are not yet imported
              can be added as business income.
            </p>
            {!hasBusiness ? (
              <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {FORM_BE_IMPORT_BLOCKED}
              </p>
            ) : null}
            {duplicate && (
              <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {duplicate.reason}
                {duplicate.existingLineId ? (
                  <>
                    {" "}
                    <a
                      href={`#ledger-line-${duplicate.existingLineId}`}
                      className="font-medium text-brand"
                    >
                      View existing line
                    </a>
                  </>
                ) : null}
              </p>
            )}
            {importItems.length === 0 ? (
              <p className="text-sm text-slate-500">
                No saved invoices or receipts to import.
              </p>
            ) : (
              <ul className="space-y-2">
                {importItems.map((item) => {
                  const kindLabel =
                    KIND_LABELS[item.doc.kind as DocumentKind] ?? item.doc.kind;
                  return (
                    <li
                      key={item.doc.id}
                      className="rounded-lg border border-slate-200 bg-white px-4 py-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-medium text-slate-800">
                            {kindLabel} {item.doc.number}
                          </p>
                          <p className="text-sm text-slate-500">
                            {item.doc.issue_date} · {formatRm(importAmount(item.doc))}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!hasBusiness || importingId === item.doc.id}
                          className="px-3 py-1.5 rounded-lg bg-brand text-white text-sm font-medium disabled:opacity-60"
                          onClick={() => handleImport(item.doc)}
                        >
                          {importingId === item.doc.id ? "Importing…" : "Import"}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-4 text-sm">
              <Link to="/documents" className="text-brand font-medium">
                Open documents
              </Link>
            </p>
          </div>
        </details>
      </section>

      <section>
        <h2 className="text-lg font-semibold mb-3">Import self-billed expenses</h2>
        <p className="text-sm text-slate-600 mb-3">
          Ready YA {LEDGER_YA} self-billed invoices that are not yet imported
          can be added as business expenses. The PDF is stored in the vault.
        </p>
        {!hasBusiness ? (
          <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {FORM_BE_SELF_BILLED_IMPORT_BLOCKED}
          </p>
        ) : null}
        {duplicate && (
          <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {duplicate.reason}
            {duplicate.existingLineId ? (
              <>
                {" "}
                <a
                  href={`#ledger-line-${duplicate.existingLineId}`}
                  className="font-medium text-brand"
                >
                  View existing line
                </a>
              </>
            ) : null}
          </p>
        )}
        {selfBilledImportItems.length === 0 ? (
          <p className="text-sm text-slate-500">
            No ready self-billed invoices to import.
          </p>
        ) : (
          <ul className="space-y-2">
            {selfBilledImportItems.map((item) => (
              <li
                key={item.invoice.id}
                className="rounded-lg border border-slate-200 bg-white px-4 py-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-slate-800">
                      Self-billed {item.invoice.number}
                    </p>
                    <p className="text-sm text-slate-500">
                      {item.invoice.issue_date} ·{" "}
                      {formatRm(item.invoice.total_payable_amount)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!hasBusiness || importingId === item.invoice.id}
                    className="px-3 py-1.5 rounded-lg bg-brand text-white text-sm font-medium disabled:opacity-60"
                    onClick={() => handleSelfBilledImport(item.invoice.id)}
                  >
                    {importingId === item.invoice.id ? "Importing…" : "Import"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-sm">
          <Link to="/self-billed" className="text-brand font-medium">
            Open self-billed invoices
          </Link>
        </p>
      </section>
    </div>
  );
}
