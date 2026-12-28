import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  EXPENSE_HEADS,
  UNCATEGORISED_EXPENSE_LABEL,
  expenseHeadExplanation,
  type TaxAsset,
  type UsageProfile,
} from "@yisuan/tax";
import { NavIcon } from "@/components/nav/NavIcon";
import { SlideOver } from "@/components/SlideOver";
import { LedgerImportPanel } from "@/components/tax/ledger/LedgerImportPanel";
import {
  InfoButton,
  LedgerLineFields,
  ledgerInputClass,
} from "@/components/tax/ledger/LedgerLineFields";
import { LEDGER_ROW_GRID, LedgerLineRow } from "@/components/tax/ledger/LedgerLineRow";
import { LedgerReviewCard, type LineReview } from "@/components/tax/ledger/LedgerReviewCard";
import { LedgerSummary } from "@/components/tax/ledger/LedgerSummary";
import { useAuth } from "@/hooks/useAuth";
import { useBackdropClose } from "@/hooks/useBackdropClose";
import { useDocumentOps } from "@/hooks/useDocument";
import { useOrganization } from "@/hooks/useOrganization";
import { useSelfBilled } from "@/hooks/useSelfBilled";
import { resolveDocumentSeller } from "@/lib/bulkDownloadDocuments";
import { importDocumentAsBusinessIncome } from "@/lib/taxImport";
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
  searchLedgerLines,
  setLedgerLineClaimed,
  summariseLedgerLines,
  listIncomeImportDocuments,
  listSelfBilledExpenseImportDocuments,
  otherPartyLedgerLines,
  LEDGER_KIND_LABELS as KIND_LABELS_LEDGER,
  type ImportListDocument,
  type ManualLedgerInput,
  type SelfBilledExpenseImportInvoice,
} from "@/lib/taxLedgerPage";
import {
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
import { DEFAULT_YA, emptyTaxYear } from "@/lib/taxProfileDefaults";
import { syncAcceptedCategoryToSources } from "@/lib/taxCategorySync";
import { deleteLedgerRecord } from "@/lib/taxLedgerDelete";
import {
  saveLedgerLineAttachmentChange,
  saveManualLedgerLineWithAttachment,
} from "@/lib/taxManualLedgerSave";
import {
  loadTaxState,
  saveLedgerLine,
  type TaxLedgerLine,
  type TaxVaultFile,
} from "@/lib/taxStorage";
import { refreshTaxUploadUrls, taxUploadUrl } from "@/lib/taxUploads";
import { isSupabaseConfigured, type DbDocument } from "@/lib/supabase";
import { listBusinesses, otherPartyBusinessIds } from "@/lib/localCatalog";
import { formatRm } from "@/lib/taxDashboard";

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

function toImportDoc(doc: DbDocument & { business_id?: string | null }): ImportListDocument {
  return {
    id: doc.id,
    kind: doc.kind,
    number: doc.number,
    issue_date: doc.issue_date,
    grand_total: Number(doc.grand_total),
    amount_paid: doc.amount_paid == null ? null : Number(doc.amount_paid),
    business_id: doc.business_id ?? null,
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
    business_id: invoice.business_id ?? null,
  };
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
  const editAttachmentInputRef = useRef<HTMLInputElement | null>(null);
  const [editAttachment, setEditAttachment] = useState<File | null>(null);
  const [editAttachmentRemoved, setEditAttachmentRemoved] = useState(false);
  const [attachingId, setAttachingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<ManualLedgerInput>(EMPTY_FORM);
  const [editSaving, setEditSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const categoryInfoBackdrop = useBackdropClose(() => setCategoryInfoOpen(false));
  const unclaimBackdrop = useBackdropClose(() => setUnclaimLine(null));

  useEffect(() => {
    if (location.hash === "#add-line") setAddOpen(true);
  }, [location.hash, location.key]);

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
      searchLedgerLines(
        filterLedgerLines(monthLines, {
          kind: ledgerKindFilter,
          category: ledgerCategoryFilter,
          claimed: ledgerClaimedFilter,
        }),
        search,
      ),
    [monthLines, ledgerKindFilter, ledgerCategoryFilter, ledgerClaimedFilter, search],
  );
  const filtersActive =
    search.trim() !== "" ||
    ledgerKindFilter !== LEDGER_KIND_FILTER_ALL ||
    ledgerCategoryFilter !== LEDGER_CATEGORY_FILTER_ALL ||
    ledgerClaimedFilter !== LEDGER_CLAIMED_FILTER_ALL;
  const clearFilters = () => {
    setSearch("");
    setLedgerKindFilter(LEDGER_KIND_FILTER_ALL);
    setLedgerCategoryFilter(LEDGER_CATEGORY_FILTER_ALL);
    setLedgerClaimedFilter(LEDGER_CLAIMED_FILTER_ALL);
    setLedgerPage(1);
  };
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
      setSearch("");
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

  const otherPartyIds = useMemo(
    () => (isSupabaseConfigured ? new Set<string>() : otherPartyBusinessIds(listBusinesses())),
    [],
  );
  const selfBilledListInvoices = useMemo(
    () => selfBilled.map(toSelfBilledListInvoice),
    [selfBilled],
  );
  const importItems = useMemo(
    () => listIncomeImportDocuments(docs, ledger, LEDGER_YA, otherPartyIds),
    [docs, ledger, otherPartyIds],
  );
  const hiddenDocumentCount = useMemo(
    () => listIncomeImportDocuments(docs, ledger, LEDGER_YA).length - importItems.length,
    [docs, ledger, importItems],
  );
  const selfBilledImportItems = useMemo(
    () =>
      listSelfBilledExpenseImportDocuments(
        selfBilledListInvoices,
        ledger,
        LEDGER_YA,
        otherPartyIds,
      ),
    [selfBilledListInvoices, ledger, otherPartyIds],
  );
  const hiddenSelfBilledCount = useMemo(
    () =>
      listSelfBilledExpenseImportDocuments(selfBilledListInvoices, ledger, LEDGER_YA).length -
      selfBilledImportItems.length,
    [selfBilledListInvoices, ledger, selfBilledImportItems],
  );
  const otherPartyLines = useMemo(
    () => otherPartyLedgerLines(yearLines, [...docs, ...selfBilledListInvoices], otherPartyIds),
    [yearLines, docs, selfBilledListInvoices, otherPartyIds],
  );

  const handleManualSave = async (keepOpen: boolean) => {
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
      if (!keepOpen) setAddOpen(false);
      toast.success("Ledger line saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (line: TaxLedgerLine) => {
    setEditingId(line.id);
    setEditAttachment(null);
    setEditAttachmentRemoved(false);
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
      const saved = await saveLedgerLineAttachmentChange(
        result.line,
        editAttachment
          ? { type: "replace", file: editAttachment }
          : editAttachmentRemoved
            ? { type: "remove" }
            : { type: "keep" },
      );
      await syncAcceptedCategoryToSources(saved);
      reloadLedger();
      setEditingId(null);
      toast.success("Ledger line updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setEditSaving(false);
    }
  };

  const handleQuickAttach = async (line: TaxLedgerLine, file: File) => {
    const replacing = ledgerAttachmentForLine(line, vault);
    setAttachingId(line.id);
    try {
      await saveLedgerLineAttachmentChange(line, { type: "replace", file });
      reloadLedger();
      toast.success(
        replacing
          ? `Replaced ${replacing.original_filename} with ${file.name}. The old file stays in the Vault.`
          : `Attached ${file.name}`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not attach the file");
    } finally {
      setAttachingId(null);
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

  const closeAdd = () => {
    setAddOpen(false);
    if (location.hash === "#add-line") navigate(location.pathname, { replace: true });
  };

  const viewExistingLine = (lineId: string) => {
    setImportOpen(false);
    window.location.hash = `ledger-line-${lineId}`;
    window.setTimeout(() => {
      document.getElementById(`ledger-line-${lineId}`)?.scrollIntoView({ block: "center" });
    }, 100);
  };

  const editingLine = editingId ? (ledger.find((line) => line.id === editingId) ?? null) : null;
  const editingAttachment = editingLine ? ledgerAttachmentForLine(editingLine, vault) : null;
  const editingLockedKind =
    editingLine && WIZARD_LEDGER_KINDS.includes(editingLine.kind as (typeof WIZARD_LEDGER_KINDS)[number])
      ? editingLine.kind
      : undefined;
  const importCount = importItems.length + selfBilledImportItems.length;
  const aiReady = canAnalyseWithOpenAi(apiKey);
  const selectClass =
    "rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand/30";

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium">
            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-brand">YA {LEDGER_YA}</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Tax ledger</h1>
          <p className="mt-1 text-sm text-slate-500">
            Income, expenses, reliefs, and other lines for the year.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:border-brand hover:text-brand"
          >
            <NavIcon name="import" className="h-4 w-4" />
            Import
            {importCount > 0 ? (
              <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {importCount}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark"
          >
            <NavIcon name="plus" className="h-4 w-4" />
            Add line
          </button>
        </div>
      </header>

      {otherPartyLines.length > 0 ? (
        <section
          role="alert"
          className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p className="font-semibold">
            {otherPartyLines.length === 1
              ? "1 ledger line came from a business that isn't yours"
              : `${otherPartyLines.length} ledger lines came from businesses that aren't yours`}
          </p>
          <p className="mt-1 text-amber-800">
            These were imported before the business was marked as someone else&apos;s. They
            still count toward your tax until you delete them, or{" "}
            <Link to="/settings?tab=businesses" className="font-medium text-brand hover:underline">
              mark the business as yours
            </Link>
            .
          </p>
          <ul className="mt-3 divide-y divide-amber-200 rounded-xl border border-amber-200 bg-white">
            {otherPartyLines.map((line) => (
              <li key={line.id} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-slate-800">{line.description}</span>
                <span className="shrink-0 text-xs text-slate-500">{line.date}</span>
                <span className="shrink-0 font-semibold tabular-nums text-slate-900">
                  {formatRm(line.amount)}
                </span>
                <button
                  type="button"
                  onClick={() => viewExistingLine(line.id)}
                  className="shrink-0 text-xs font-medium text-brand hover:underline"
                >
                  View
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-700">Summary</h2>
        <div
          role="radiogroup"
          aria-label="Period"
          className="scrollbar-none flex max-w-full gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1"
        >
          {LEDGER_MONTH_FILTERS.map((item) => {
            const active = ledgerMonthFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  if (!isLedgerMonthFilter(item.id)) return;
                  setLedgerMonthFilter(item.id);
                  setLedgerPage(1);
                }}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
      <LedgerSummary summary={summary} />

      <section
        ref={ledgerLinesRef}
        id="ledger-lines"
        className="mt-8 scroll-mt-36 overflow-hidden rounded-2xl border border-slate-200 bg-white"
      >
        <div className="space-y-3 border-b border-slate-200 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="mr-auto flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">Ledger lines</h2>
              <InfoButton onClick={() => setCategoryInfoOpen(true)} />
            </div>
            <button
              type="button"
              aria-expanded={aiOpen}
              onClick={() => setAiOpen((value) => !value)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                aiOpen || aiReady
                  ? "bg-violet-50 text-violet-700 ring-1 ring-violet-200"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <NavIcon name="sparkles" className="h-4 w-4" />
              AI categorise
              {aiReady ? <span className="h-1.5 w-1.5 rounded-full bg-violet-500" /> : null}
            </button>
          </div>

          {aiOpen ? (
            <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3">
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-56 flex-1 text-sm">
                  <span className="mb-1 block font-medium text-slate-700">OpenAI API key</span>
                  <input
                    type="password"
                    autoComplete="off"
                    placeholder="sk-…"
                    className={ledgerInputClass}
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  disabled={!aiReady || analysingId != null}
                  className="rounded-lg bg-violet-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60"
                  onClick={() => {
                    void analyseLines(yearLines.filter((line) => isExpenseLikeKind(line.kind)));
                  }}
                >
                  {analysingId ? "Analysing…" : "Analyse all expenses"}
                </button>
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-600">
                Suggestions are working-paper help; you remain responsible for the YA file. The
                key stays in memory until this page is reloaded. Use the{" "}
                <NavIcon name="sparkles" className="inline h-3 w-3 align-[-1px]" /> button on a line
                to analyse just that one.
              </p>
            </div>
          ) : null}

          {monthLines.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-48 flex-1">
                <span className="sr-only">Search ledger lines</span>
                <NavIcon
                  name="search"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  placeholder="Search description or amount"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setLedgerPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand/30"
                />
              </label>
              <select
                aria-label="Kind"
                className={selectClass}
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
              <select
                aria-label="Category"
                className={selectClass}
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
              <div role="radiogroup" aria-label="Claimed" className="flex rounded-lg bg-slate-100 p-0.5">
                {[
                  { value: LEDGER_CLAIMED_FILTER_ALL, label: "All" },
                  { value: LEDGER_CLAIMED_FILTER_UNCLAIMED, label: "Unclaimed" },
                  { value: LEDGER_CLAIMED_FILTER_CLAIMED, label: "Claimed" },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={ledgerClaimedFilter === option.value}
                    onClick={() => {
                      setLedgerClaimedFilter(option.value);
                      setLedgerPage(1);
                    }}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      ledgerClaimedFilter === option.value
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {filtersActive ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-lg px-2.5 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {yearLines.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-800">No ledger lines for YA {LEDGER_YA} yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Add income or an expense, or import your saved invoices.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
              >
                Add your first line
              </button>
              {importCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:border-brand hover:text-brand"
                >
                  Import {importCount}
                </button>
              ) : null}
            </div>
          </div>
        ) : monthLines.length === 0 ? (
          <p className="px-6 py-14 text-center text-sm text-slate-500">No ledger lines in this period.</p>
        ) : filteredLines.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-slate-500">
            No lines match these filters.{" "}
            <button type="button" onClick={clearFilters} className="font-medium text-brand hover:underline">
              Clear filters
            </button>
          </div>
        ) : (
          <>
            <div
              className={`hidden border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-500 ${LEDGER_ROW_GRID}`}
            >
              <span>Date</span>
              <span>Description</span>
              <span>Kind</span>
              <span className="text-right">Amount</span>
              <span className="text-right">Claimed · Actions</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {pagedLines.items.map((line) => {
                const lineAttachment = ledgerAttachmentForLine(line, vault);
                const previewUrl = lineAttachment
                  ? taxUploadUrl(lineAttachment.id)
                  : (ledgerDocumentPreviewPath(line) ?? "");
                const review = reviews.find((item) => item.lineId === line.id);
                return (
                  <LedgerLineRow
                    key={line.id}
                    line={line}
                    attachment={lineAttachment}
                    previewUrl={previewUrl}
                    profiles={usageProfiles}
                    assets={assets}
                    error={reviewErrors[line.id]}
                    claimable={canMarkLedgerLineClaimed(line.kind)}
                    claiming={claimingId === line.id}
                    analysable={isExpenseLikeKind(line.kind)}
                    analysing={analysingId === line.id}
                    canAnalyse={aiReady && analysingId == null}
                    deleting={deletingId === line.id}
                    editing={editingId === line.id}
                    onClaimedChange={(claimed) => {
                      if (claimed) {
                        void handleClaimedChange(line, true);
                        return;
                      }
                      setUnclaimLine(line);
                    }}
                    onAnalyse={() => void analyseLines([line])}
                    attaching={attachingId === line.id}
                    onAttach={(file) => void handleQuickAttach(line, file)}
                    onEdit={() => startEdit(line)}
                    onDelete={() => void handleDelete(line)}
                  >
                    {review ? (
                      <LedgerReviewCard
                        line={line}
                        review={review}
                        profiles={usageProfiles}
                        onExplainCategories={() => setCategoryInfoOpen(true)}
                        onChange={(patch) =>
                          setReviews((current) =>
                            current.map((item) =>
                              item.lineId === review.lineId ? { ...item, ...patch } : item,
                            ),
                          )
                        }
                        onAccept={() => void handleAcceptReview(review)}
                        onDismiss={() =>
                          setReviews((current) =>
                            current.filter((item) => item.lineId !== review.lineId),
                          )
                        }
                      />
                    ) : null}
                  </LedgerLineRow>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
              <p>
                {(pagedLines.page - 1) * pagedLines.pageSize + 1}–
                {Math.min(pagedLines.page * pagedLines.pageSize, pagedLines.total)} of{" "}
                {pagedLines.total}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-slate-500">
                  Rows
                  <select
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm"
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
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-100 disabled:opacity-50"
                    disabled={pagedLines.page <= 1}
                    onClick={() => goToLedgerPage(Math.max(1, pagedLines.page - 1))}
                  >
                    Previous
                  </button>
                  <span className="px-2 tabular-nums">
                    {pagedLines.page} / {pagedLines.pageCount}
                  </span>
                  <button
                    type="button"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-100 disabled:opacity-50"
                    disabled={pagedLines.page >= pagedLines.pageCount}
                    onClick={() =>
                      goToLedgerPage(Math.min(pagedLines.pageCount, pagedLines.page + 1))
                    }
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {addOpen ? (
        <SlideOver
          title="Add a ledger line"
          description={`Recorded for YA ${LEDGER_YA}.`}
          onClose={closeAdd}
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={closeAdd}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="ledger-add-form"
                name="another"
                disabled={saving}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:border-brand hover:text-brand disabled:opacity-60"
              >
                Save and add another
              </button>
              <button
                type="submit"
                form="ledger-add-form"
                disabled={saving}
                className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
              >
                {saving ? "Saving…" : "Save line"}
              </button>
            </div>
          }
        >
          <form
            id="ledger-add-form"
            onSubmit={(event) => {
              event.preventDefault();
              const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
              void handleManualSave(submitter?.name === "another");
            }}
          >
            <LedgerLineFields
              form={form}
              onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
              showStatementDescription={false}
              profiles={usageProfiles}
              assets={assets}
              onExplainCategories={() => setCategoryInfoOpen(true)}
              attachment={{
                file: attachment,
                inputRef: attachmentInputRef,
                onChange: setAttachment,
              }}
            />
          </form>
        </SlideOver>
      ) : null}

      {editingLine ? (
        <SlideOver
          title="Edit ledger line"
          description={editingLine.description}
          onClose={() => setEditingId(null)}
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="ledger-edit-form"
                disabled={editSaving}
                className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
              >
                {editSaving ? "Saving…" : "Save changes"}
              </button>
            </div>
          }
        >
          <form
            id="ledger-edit-form"
            onSubmit={(event) => {
              event.preventDefault();
              void handleEditSave(editingLine);
            }}
          >
            <LedgerLineFields
              form={editForm}
              onChange={(patch) => setEditForm((current) => ({ ...current, ...patch }))}
              lockedKind={editingLockedKind}
              showStatementDescription
              profiles={usageProfiles}
              assets={assets}
              onExplainCategories={() => setCategoryInfoOpen(true)}
              attachment={{
                file: editAttachment,
                inputRef: editAttachmentInputRef,
                onChange: setEditAttachment,
                current: editingAttachment
                  ? { name: editingAttachment.original_filename, url: taxUploadUrl(editingAttachment.id) }
                  : null,
                removed: editAttachmentRemoved,
                onRemovedChange: setEditAttachmentRemoved,
              }}
            />
          </form>
        </SlideOver>
      ) : null}

      {importOpen ? (
        <SlideOver
          title="Import into the ledger"
          description="Bring in invoices, receipts, and self-billed invoices you already made."
          onClose={() => setImportOpen(false)}
        >
          <LedgerImportPanel
            ya={LEDGER_YA}
            hasBusiness={hasBusiness}
            duplicate={duplicate}
            documents={importItems}
            selfBilled={selfBilledImportItems}
            hiddenDocumentCount={hiddenDocumentCount}
            hiddenSelfBilledCount={hiddenSelfBilledCount}
            importingId={importingId}
            onImportDocument={(doc) => void handleImport(doc)}
            onImportSelfBilled={(invoiceId) => void handleSelfBilledImport(invoiceId)}
            onViewExisting={viewExistingLine}
          />
        </SlideOver>
      ) : null}

      {categoryInfoOpen ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 px-4"
          {...categoryInfoBackdrop}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="expense-head-info-title"
            className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 id="expense-head-info-title" className="text-lg font-semibold">
                Expense categories
              </h2>
              <button
                type="button"
                aria-label="Close"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                onClick={() => setCategoryInfoOpen(false)}
              >
                <NavIcon name="close" className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-4 text-sm text-slate-600">
              These heads group Form B expenses. Repair parts used on customer jobs belong under
              Purchases.
            </p>
            <ul className="divide-y divide-slate-100">
              {EXPENSE_HEADS.map((head) => (
                <li key={head.id} className="py-2.5">
                  <p className="text-sm font-medium text-slate-800">{head.label}</p>
                  <p className="text-sm text-slate-600">{expenseHeadExplanation(head.id)}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {unclaimLine ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 px-4"
          {...unclaimBackdrop}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="unclaim-expense-title"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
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
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50"
                onClick={() => setUnclaimLine(null)}
              >
                Keep claimed
              </button>
              <button
                type="button"
                className="rounded-lg bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-700"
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
    </div>
  );
}
