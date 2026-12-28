import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { KIND_LABELS, type DocumentKind } from "@yisuan/shared";
import {
  EXPENSE_HEADS,
  UNCATEGORISED_EXPENSE_LABEL,
  expenseHeadExplanation,
  expenseHeadLabel,
  type TaxAsset,
  type UsageProfile,
} from "@yisuan/tax";
import { LedgerLineShareNote } from "@/components/tax/LedgerLineShareNote";
import { LedgerLinkFields } from "@/components/tax/LedgerLinkFields";
import { ReviewSuggestionHints } from "@/components/tax/ReviewSuggestionHints";
import { useAuth } from "@/hooks/useAuth";
import { useBackdropClose } from "@/hooks/useBackdropClose";
import { useDocumentOps } from "@/hooks/useDocument";
import { useOrganization } from "@/hooks/useOrganization";
import { useSelfBilled } from "@/hooks/useSelfBilled";
import { resolveDocumentSeller } from "@/lib/bulkDownloadDocuments";
import {
  FORM_BE_IMPORT_BLOCKED,
  importAmount,
  importDocumentAsBusinessIncome,
} from "@/lib/taxImport";
import { attachInvoiceEvidence } from "@/lib/taxInvoiceEvidence";
import {
  DEFAULT_LEDGER_MONTH_FILTER,
  DEFAULT_LEDGER_PAGE_SIZE,
  LEDGER_CATEGORY_FILTER_ALL,
  LEDGER_CATEGORY_FILTER_UNCATEGORISED,
  LEDGER_CLAIMED_FILTER_ALL,
  LEDGER_CLAIMED_FILTER_CLAIMED,
  LEDGER_CLAIMED_FILTER_UNCLAIMED,
  LEDGER_KIND_FILTER_ALL,
  LEDGER_KINDS,
  LEDGER_MONTH_FILTERS,
  LEDGER_PAGE_SIZES,
  LEDGER_YA,
  MANUAL_LEDGER_KINDS,
  WIZARD_LEDGER_KIND_COPY,
  WIZARD_LEDGER_KINDS,
  buildManualLedgerLine,
  buildUpdatedLedgerLine,
  canMarkLedgerLineClaimed,
  formatClaimedAt,
  filterLedgerLines,
  filterLedgerLinesByMonth,
  isLedgerMonthFilter,
  isLedgerPageSize,
  ledgerAttachmentForLine,
  ledgerDocumentPreviewPath,
  ledgerLinesForYa,
  ledgerPageForLineId,
  paginateLedgerLines,
  setLedgerLineClaimed,
  summariseLedgerLines,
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
import { formatRm as formatSummaryRm } from "@/lib/taxDashboard";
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
  hp_instalment: "Financing instalment",
};

const EMPTY_FORM: ManualLedgerInput = {
  date: "",
  description: "",
  amount: "",
  kind: "business_income",
  relief_type: "",
  expense_head: "",
  usage_profile_id: "",
  business_pct_override: "",
  asset_id: "",
  non_deductible_reason: "",
};

type LineReview = {
  lineId: string;
  suggestion: CategoriseSuggestion;
  draftHead: string;
  draftDescription: string;
  draftKind: CategoriseSuggestion["suggested_kind"];
  draftProfileId: string;
};

function defaultProfileForKind(
  kind: CategoriseSuggestion["usage_profile_kind"],
  profiles: UsageProfile[],
): string {
  if (!kind) return "";
  const matches = profiles.filter((profile) => profile.kind === kind);
  return matches.length === 1 ? matches[0].id : "";
}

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
  const { listDocuments, loadDocument } = useDocumentOps(orgId, settings);
  const { listInvoices } = useSelfBilled(orgId, settings);
  const [ledger, setLedger] = useState<TaxLedgerLine[]>([]);
  const [vault, setVault] = useState<TaxVaultFile[]>([]);
  const [usageProfiles, setUsageProfiles] = useState<UsageProfile[]>([]);
  const [assets, setAssets] = useState<TaxAsset[]>([]);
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
  const [ledgerKindFilter, setLedgerKindFilter] = useState(LEDGER_KIND_FILTER_ALL);
  const [ledgerCategoryFilter, setLedgerCategoryFilter] = useState(
    LEDGER_CATEGORY_FILTER_ALL,
  );
  const [ledgerMonthFilter, setLedgerMonthFilter] = useState(
    DEFAULT_LEDGER_MONTH_FILTER,
  );
  const [ledgerClaimedFilter, setLedgerClaimedFilter] = useState(
    LEDGER_CLAIMED_FILTER_ALL,
  );
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [unclaimLine, setUnclaimLine] = useState<TaxLedgerLine | null>(null);
  const ledgerLinesRef = useRef<HTMLElement | null>(null);
  const scrollLedgerLinesAfterPageChange = useRef(false);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [categoryInfoOpen, setCategoryInfoOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<ManualLedgerInput>(EMPTY_FORM);
  const [editSaving, setEditSaving] = useState(false);
  const categoryInfoBackdrop = useBackdropClose(() => setCategoryInfoOpen(false));
  const unclaimBackdrop = useBackdropClose(() => setUnclaimLine(null));

  const goToLedgerPage = (page: number) => {
    scrollLedgerLinesAfterPageChange.current = true;
    setLedgerPage(page);
  };

  const reloadLedger = () => {
    const state = loadTaxState();
    setLedger(state.ledger);
    setVault(state.vault);
    setUsageProfiles(state.usageProfiles);
    setAssets(state.assets);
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
  const monthLines = useMemo(
    () => filterLedgerLinesByMonth(yearLines, ledgerMonthFilter, todayIso()),
    [yearLines, ledgerMonthFilter],
  );
  const summary = useMemo(() => summariseLedgerLines(monthLines), [monthLines]);
  const filteredLines = useMemo(
    () =>
      filterLedgerLines(monthLines, {
        kind: ledgerKindFilter,
        category: ledgerCategoryFilter,
        claimed: ledgerClaimedFilter,
      }),
    [monthLines, ledgerKindFilter, ledgerCategoryFilter, ledgerClaimedFilter],
  );
  const pagedLines = useMemo(
    () => paginateLedgerLines(filteredLines, ledgerPage, ledgerPageSize),
    [filteredLines, ledgerPage, ledgerPageSize],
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
      if (!yearLines.some((line) => line.id === lineId)) return;
      setLedgerKindFilter(LEDGER_KIND_FILTER_ALL);
      setLedgerCategoryFilter(LEDGER_CATEGORY_FILTER_ALL);
      setLedgerClaimedFilter(LEDGER_CLAIMED_FILTER_ALL);
      setLedgerMonthFilter(DEFAULT_LEDGER_MONTH_FILTER);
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

  const startEdit = (line: TaxLedgerLine) => {
    setEditingId(line.id);
    setEditForm({
      date: line.date,
      description: line.description,
      amount: String(line.amount),
      kind: line.kind,
      relief_type: line.relief_type ?? "",
      expense_head: line.expense_head ?? "",
      statement_description: line.statement_description ?? "",
      usage_profile_id: line.usage_profile_id ?? "",
      business_pct_override:
        line.business_pct_override == null ? "" : String(line.business_pct_override),
      asset_id: line.asset_id ?? "",
      non_deductible_reason: line.non_deductible_reason ?? "",
    });
  };

  const handleEditSave = async (line: TaxLedgerLine) => {
    const result = buildUpdatedLedgerLine(line, editForm);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setEditSaving(true);
    try {
      await saveLedgerLine(result.line);
      await syncAcceptedCategoryToSources(result.line);
      reloadLedger();
      setEditingId(null);
      toast.success("Ledger line updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setEditSaving(false);
    }
  };

  const handleClaimedChange = async (line: TaxLedgerLine, claimed: boolean) => {
    setClaimingId(line.id);
    try {
      await saveLedgerLine(setLedgerLineClaimed(line, claimed));
      reloadLedger();
      toast.success(
        claimed
          ? "Marked as claimed. The payer has been paid."
          : "Marked as unclaimed.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setClaimingId(null);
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
      try {
        const form = await loadDocument(doc.id);
        if (!form) throw new Error("Source document not found");
        await attachInvoiceEvidence(result.line, {
          form,
          seller: resolveDocumentSeller(doc.id, orgId, settings),
        });
        reloadLedger();
        toast.success("Imported as business income with the invoice PDF attached");
      } catch (error) {
        toast.warning(
          `Imported as business income, but the invoice PDF could not be attached: ${
            error instanceof Error ? error.message : String(error)
          }. Use "Attach invoice PDFs" on the MyTax pack page to retry.`,
        );
      }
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
            draftProfileId:
              line.usage_profile_id ??
              defaultProfileForKind(result.suggestion.usage_profile_kind, usageProfiles),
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
      const categorised = applyCategoriseAccept(line, {
        expense_head: (expenseHead || "other_expenses") as CategoriseSuggestion["expense_head"],
        statement_description: review.draftDescription,
        suggested_kind: review.draftKind,
      });
      const accepted =
        categorised.kind === "business_expense" && review.draftProfileId
          ? { ...categorised, usage_profile_id: review.draftProfileId, business_pct_override: null }
          : categorised;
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

      <section className="mb-8 rounded-lg border border-slate-200 bg-white p-4">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Summary</h2>
            <p className="text-sm text-slate-600">
              Totals for the selected period. Last 3 and 6 months include this
              month.
            </p>
          </div>
          <label className="text-sm text-slate-600">
            <span className="mr-2">Period</span>
            <select
              className="rounded-lg border border-slate-200 px-2 py-1 text-sm"
              value={ledgerMonthFilter}
              onChange={(event) => {
                if (!isLedgerMonthFilter(event.target.value)) return;
                setLedgerMonthFilter(event.target.value);
                setLedgerPage(1);
              }}
            >
              {LEDGER_MONTH_FILTERS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Income</p>
            <p className="mt-1 text-lg font-semibold">{formatSummaryRm(summary.income)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Expenses</p>
            <p className="mt-1 text-lg font-semibold">{formatSummaryRm(summary.expenses)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">
              Capital purchases
            </p>
            <p className="mt-1 text-lg font-semibold">
              {formatSummaryRm(summary.capitalPurchases)}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Reliefs</p>
            <p className="mt-1 text-lg font-semibold">{formatSummaryRm(summary.reliefs)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Personal</p>
            <p className="mt-1 text-lg font-semibold">{formatSummaryRm(summary.personal)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Drawings</p>
            <p className="mt-1 text-lg font-semibold">{formatSummaryRm(summary.drawings)}</p>
          </div>
          {summary.other > 0 ? (
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">Other</p>
              <p className="mt-1 text-lg font-semibold">{formatSummaryRm(summary.other)}</p>
            </div>
          ) : null}
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">
              Unclaimed expenses
            </p>
            <p className="mt-1 text-lg font-semibold">
              {formatSummaryRm(summary.unclaimedExpenses)}
            </p>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-500">
          {summary.lineCount} ledger {summary.lineCount === 1 ? "line" : "lines"} in
          this period.
        </p>
      </section>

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

      {categoryInfoOpen ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 px-4"
          {...categoryInfoBackdrop}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="expense-head-info-title"
            className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-4 shadow-lg"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 id="expense-head-info-title" className="text-lg font-semibold">
                Expense categories
              </h2>
              <button
                type="button"
                className="text-sm text-slate-500"
                onClick={() => setCategoryInfoOpen(false)}
              >
                Close
              </button>
            </div>
            <p className="mb-3 text-sm text-slate-600">
              These heads group Form B expenses. Repair parts used on customer
              jobs belong under Purchases.
            </p>
            <ul className="space-y-3">
              {EXPENSE_HEADS.map((head) => (
                <li key={head.id}>
                  <p className="font-medium text-slate-800">{head.label}</p>
                  <p className="text-sm text-slate-600">
                    {expenseHeadExplanation(head.id)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {unclaimLine ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 px-4"
          {...unclaimBackdrop}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="unclaim-expense-title"
            className="w-full max-w-md rounded-lg bg-white p-4 shadow-lg"
          >
            <h2 id="unclaim-expense-title" className="text-lg font-semibold">
              Unclaim this expense?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {unclaimLine.description} is marked as paid to the payer
              {formatClaimedAt(unclaimLine.claimed_at)
                ? ` on ${formatClaimedAt(unclaimLine.claimed_at)}`
                : ""}
              . Unclaiming will clear that status and the claimed date and time.
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                onClick={() => setUnclaimLine(null)}
              >
                Keep claimed
              </button>
              <button
                type="button"
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-sm text-white"
                onClick={() => {
                  const line = unclaimLine;
                  setUnclaimLine(null);
                  void handleClaimedChange(line, false);
                }}
              >
                Unclaim
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <section ref={ledgerLinesRef} id="ledger-lines" className="mb-8 scroll-mt-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold">Ledger lines</h2>
            <button
              type="button"
              className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 text-xs font-semibold text-slate-600"
              aria-label="Explain expense categories"
              onClick={() => setCategoryInfoOpen(true)}
            >
              i
            </button>
          </div>
          {monthLines.length > 0 ? (
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm text-slate-600">
                <span className="mr-2">Kind</span>
                <select
                  className="rounded-lg border border-slate-200 px-2 py-1 text-sm"
                  value={ledgerKindFilter}
                  onChange={(event) => {
                    setLedgerKindFilter(event.target.value);
                    setLedgerPage(1);
                  }}
                >
                  <option value={LEDGER_KIND_FILTER_ALL}>All kinds</option>
                  {LEDGER_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {KIND_LABELS_LEDGER[kind]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-slate-600">
                <span className="mr-2">Category</span>
                <select
                  className="rounded-lg border border-slate-200 px-2 py-1 text-sm"
                  value={ledgerCategoryFilter}
                  onChange={(event) => {
                    setLedgerCategoryFilter(event.target.value);
                    setLedgerPage(1);
                  }}
                >
                  <option value={LEDGER_CATEGORY_FILTER_ALL}>All categories</option>
                  <option value={LEDGER_CATEGORY_FILTER_UNCATEGORISED}>
                    {UNCATEGORISED_EXPENSE_LABEL}
                  </option>
                  {EXPENSE_HEADS.map((head) => (
                    <option key={head.id} value={head.id}>
                      {head.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-slate-600">
                <span className="mr-2">Claimed</span>
                <select
                  className="rounded-lg border border-slate-200 px-2 py-1 text-sm"
                  value={ledgerClaimedFilter}
                  onChange={(event) => {
                    setLedgerClaimedFilter(event.target.value);
                    setLedgerPage(1);
                  }}
                >
                  <option value={LEDGER_CLAIMED_FILTER_ALL}>All</option>
                  <option value={LEDGER_CLAIMED_FILTER_UNCLAIMED}>Unclaimed</option>
                  <option value={LEDGER_CLAIMED_FILTER_CLAIMED}>Claimed</option>
                </select>
              </label>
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
            </div>
          ) : null}
        </div>
        {yearLines.length === 0 ? (
          <p className="text-sm text-slate-500">No ledger lines for YA {LEDGER_YA} yet.</p>
        ) : monthLines.length === 0 ? (
          <p className="text-sm text-slate-500">No ledger lines in this period.</p>
        ) : filteredLines.length === 0 ? (
          <p className="text-sm text-slate-500">No ledger lines match these filters.</p>
        ) : (
          <ul className="space-y-2">
            {pagedLines.items.map((line) => {
              const attachment = ledgerAttachmentForLine(line, vault);
              const previewUrl = attachment
                ? taxUploadUrl(attachment.id)
                : ledgerDocumentPreviewPath(line) ?? "";
              return (
              <li
                key={line.id}
                id={`ledger-line-${line.id}`}
                className="rounded-lg border border-slate-200 bg-white px-4 py-3"
              >
                <div className="space-y-2">
                  <div>
                    {previewUrl ? (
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
                        {` · ${line.claimed ? "Claimed" : "Unclaimed"}`}
                        {line.claimed && formatClaimedAt(line.claimed_at)
                          ? ` · ${formatClaimedAt(line.claimed_at)}`
                          : ""}
                      </p>
                    ) : null}
                    <LedgerLineShareNote
                      line={line}
                      profiles={usageProfiles}
                      assets={assets}
                    />
                    {reviewErrors[line.id] ? (
                      <p className="text-sm text-red-500">{reviewErrors[line.id]}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="font-medium">{formatRm(line.amount)}</p>
                    {canMarkLedgerLineClaimed(line.kind) ? (
                      <label className="flex items-center gap-1 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={Boolean(line.claimed)}
                          disabled={claimingId === line.id}
                          onChange={(event) => {
                            if (event.target.checked) {
                              void handleClaimedChange(line, true);
                              return;
                            }
                            setUnclaimLine(line);
                          }}
                        />
                        Claimed
                      </label>
                    ) : null}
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
                      className="text-xs text-brand"
                      onClick={() => startEdit(line)}
                    >
                      Edit
                    </button>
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
                {editingId === line.id ? (
                  <form
                    className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void handleEditSave(line);
                    }}
                  >
                    <label className="block text-sm">
                      <span className="mb-1 block text-slate-600">Date</span>
                      <input
                        type="date"
                        className={inputClass}
                        value={editForm.date}
                        onChange={(event) =>
                          setEditForm((current) => ({
                            ...current,
                            date: event.target.value,
                          }))
                        }
                        required
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="mb-1 block text-slate-600">Description</span>
                      <input
                        type="text"
                        className={inputClass}
                        value={editForm.description}
                        onChange={(event) =>
                          setEditForm((current) => ({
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
                        value={editForm.amount}
                        onChange={(event) =>
                          setEditForm((current) => ({
                            ...current,
                            amount: event.target.value,
                          }))
                        }
                        required
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="mb-1 block text-slate-600">Kind</span>
                      <select
                        className={inputClass}
                        value={editForm.kind}
                        disabled={WIZARD_LEDGER_KINDS.includes(
                          line.kind as (typeof WIZARD_LEDGER_KINDS)[number],
                        )}
                        onChange={(event) =>
                          setEditForm((current) => ({
                            ...current,
                            kind: event.target.value,
                            relief_type:
                              event.target.value === "relief"
                                ? current.relief_type
                                : "",
                            expense_head:
                              event.target.value === "capital_purchase"
                                ? "capital_purchase"
                                : event.target.value === "business_expense"
                                  ? current.expense_head
                                  : "",
                          }))
                        }
                      >
                        {(WIZARD_LEDGER_KINDS.includes(
                          line.kind as (typeof WIZARD_LEDGER_KINDS)[number],
                        )
                          ? [line.kind]
                          : MANUAL_LEDGER_KINDS
                        ).map((kind) => (
                          <option key={kind} value={kind}>
                            {KIND_LABELS_LEDGER[kind]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {(editForm.kind === "business_expense" ||
                      editForm.kind === "capital_purchase") && (
                      <>
                        <label className="block text-sm">
                          <span className="mb-1 flex items-center gap-2 text-slate-600">
                            Expense head (optional)
                            <button
                              type="button"
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 text-xs font-semibold text-slate-600"
                              aria-label="Explain expense categories"
                              onClick={() => setCategoryInfoOpen(true)}
                            >
                              i
                            </button>
                          </span>
                          <select
                            className={inputClass}
                            value={editForm.expense_head ?? ""}
                            onChange={(event) =>
                              setEditForm((current) => ({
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
                        <label className="block text-sm">
                          <span className="mb-1 block text-slate-600">
                            Statement description
                          </span>
                          <input
                            type="text"
                            className={inputClass}
                            value={editForm.statement_description ?? ""}
                            onChange={(event) =>
                              setEditForm((current) => ({
                                ...current,
                                statement_description: event.target.value,
                              }))
                            }
                          />
                        </label>
                      </>
                    )}
                    <LedgerLinkFields
                      form={editForm}
                      onChange={(patch) => setEditForm((current) => ({ ...current, ...patch }))}
                      profiles={usageProfiles}
                      assets={assets}
                      inputClass={inputClass}
                    />
                    {editForm.kind === "relief" && (
                      <label className="block text-sm">
                        <span className="mb-1 block text-slate-600">Relief type</span>
                        <select
                          className={inputClass}
                          value={editForm.relief_type ?? ""}
                          onChange={(event) =>
                            setEditForm((current) => ({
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
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={editSaving}
                        className="px-3 py-1.5 rounded-lg bg-brand text-white text-sm font-medium disabled:opacity-60"
                      >
                        {editSaving ? "Saving…" : "Save changes"}
                      </button>
                      <button
                        type="button"
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : null}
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
                        <span className="mb-1 flex items-center gap-2 text-slate-600">
                          Suggested expense head
                          <button
                            type="button"
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 text-xs font-semibold text-slate-600"
                            aria-label="Explain expense categories"
                            onClick={() => setCategoryInfoOpen(true)}
                          >
                            i
                          </button>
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
                      <ReviewSuggestionHints
                        suggestion={review.suggestion}
                        draftKind={review.draftKind}
                        draftProfileId={review.draftProfileId}
                        profiles={usageProfiles}
                        inputClass={inputClass}
                        onProfileChange={(profileId) =>
                          setReviews((current) =>
                            current.map((item) =>
                              item.lineId === review.lineId
                                ? { ...item, draftProfileId: profileId }
                                : item,
                            ),
                          )
                        }
                      />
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
        {filteredLines.length > 0 ? (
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

      <section id="add-line" className="mb-8">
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
              <span className="mb-1 flex items-center gap-2 text-slate-600">
                Expense head (optional)
                <button
                  type="button"
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 text-xs font-semibold text-slate-600"
                  aria-label="Explain expense categories"
                  onClick={() => setCategoryInfoOpen(true)}
                >
                  i
                </button>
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
          <LedgerLinkFields
            form={form}
            onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
            profiles={usageProfiles}
            assets={assets}
            inputClass={inputClass}
          />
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
