import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { NavIcon } from "@/components/nav/NavIcon";
import { VaultDeleteDialog } from "@/components/tax/vault/VaultDeleteDialog";
import { VaultDropzone } from "@/components/tax/vault/VaultDropzone";
import { VaultFilePanel } from "@/components/tax/vault/VaultFilePanel";
import { VAULT_ROW_GRID, VaultFileRow } from "@/components/tax/vault/VaultFileRow";
import { VaultSummary } from "@/components/tax/vault/VaultSummary";
import { loadTaxState, type TaxLedgerLine, type TaxVaultFile } from "@/lib/taxStorage";
import {
  TAX_UPLOAD_API_MISSING,
  TAX_UPLOAD_CATEGORIES,
  assertUploadAllowed,
  fetchTaxUpload,
  persistUploadedTaxVaultFile,
  resolveUploadMimeType,
  uploadTaxFile,
} from "@/lib/taxUploads";
import {
  VAULT_YA,
  classifyVaultFile,
  findLedgerLineForVaultFile,
  persistVaultClassification,
  validateClassification,
  type ClassificationInput,
} from "@/lib/taxVaultClassify";
import { deleteVaultRecord, ledgerLinesForVaultFile } from "@/lib/taxVaultDelete";
import {
  VAULT_CATEGORY_LABELS,
  VAULT_FILTER_ALL,
  VAULT_FILTER_UNCLASSIFIED,
  VAULT_SORTS,
  filterVaultFiles,
  isVaultSort,
  searchVaultFiles,
  sortVaultFiles,
  summariseVaultFiles,
  type VaultFilter,
  type VaultSort,
} from "@/lib/taxVaultPage";

const EMPTY_FORM: ClassificationInput = {
  date: "",
  amount: "",
  description: "",
  category: "",
  relief_type: "",
};

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function formFromFile(file: TaxVaultFile): ClassificationInput {
  return {
    date: file.date ?? todayIso(),
    amount: file.amount == null ? "" : String(file.amount),
    description: file.description,
    category: file.category,
    relief_type: file.relief_type ?? "",
  };
}

async function probeUploadApi(): Promise<boolean> {
  try {
    await fetchTaxUpload("00000000-0000-4000-8000-000000000000");
    return true;
  } catch (error) {
    return !(
      error instanceof Error && error.message === TAX_UPLOAD_API_MISSING
    );
  }
}

export function TaxVaultPage() {
  const [files, setFiles] = useState<TaxVaultFile[]>([]);
  const [ledger, setLedger] = useState<TaxLedgerLine[]>([]);
  const [apiAvailable, setApiAvailable] = useState(true);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [form, setForm] = useState<ClassificationInput>(EMPTY_FORM);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<VaultFilter>(VAULT_FILTER_ALL);
  const [sort, setSort] = useState<VaultSort>("newest");
  const [deleteTarget, setDeleteTarget] = useState<TaxVaultFile | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const reload = () => {
    const state = loadTaxState();
    setFiles(state.vault);
    setLedger(state.ledger);
  };

  useEffect(() => {
    reload();
    void probeUploadApi().then(setApiAvailable);
  }, []);

  const yearFiles = useMemo(() => files.filter((file) => file.ya === VAULT_YA), [files]);
  const summary = useMemo(() => summariseVaultFiles(yearFiles), [yearFiles]);
  const visibleFiles = useMemo(
    () => sortVaultFiles(searchVaultFiles(filterVaultFiles(yearFiles, filter), search), sort),
    [yearFiles, filter, search, sort],
  );
  const unclassifiedFiles = useMemo(
    () => yearFiles.filter((file) => !file.category),
    [yearFiles],
  );
  const activeFile = files.find((file) => file.id === activeId) ?? null;
  const filtersActive = search.trim() !== "" || filter !== VAULT_FILTER_ALL;
  const ledgerLineIdFor = (fileId: string) =>
    findLedgerLineForVaultFile(ledger, fileId)?.id ?? null;

  const openFile = (file: TaxVaultFile) => {
    setActiveId(file.id);
    setForm(formFromFile(file));
  };

  const closePanel = () => {
    setActiveId(null);
    setForm(EMPTY_FORM);
  };

  const clearFilters = () => {
    setSearch("");
    setFilter(VAULT_FILTER_ALL);
  };

  const uploadOne = async (file: File): Promise<TaxVaultFile> => {
    assertUploadAllowed(file);
    const uploaded = await uploadTaxFile(file, { ya: String(VAULT_YA) });
    const record: TaxVaultFile = {
      id: uploaded.id,
      ya: VAULT_YA,
      original_filename: file.name,
      mime_type: resolveUploadMimeType(file),
      category: "",
      relief_type: null,
      date: null,
      amount: null,
      description: "",
      storage_path: uploaded.relativePath,
    };
    await persistUploadedTaxVaultFile(record);
    return record;
  };

  const handleUpload = async (selected: File[]) => {
    if (selected.length === 0) return;
    const uploaded: TaxVaultFile[] = [];
    setUploading({ done: 0, total: selected.length });
    for (const [index, file] of selected.entries()) {
      try {
        uploaded.push(await uploadOne(file));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Upload failed";
        if (message === TAX_UPLOAD_API_MISSING) {
          setApiAvailable(false);
          toast.error(message);
          break;
        }
        toast.error(`${file.name}: ${message}`);
      }
      setUploading({ done: index + 1, total: selected.length });
    }
    setUploading(null);
    reload();
    if (uploaded.length === 1) {
      setActiveId(uploaded[0].id);
      setForm({ ...EMPTY_FORM, date: todayIso() });
      toast.success("File uploaded. Classify it to finish.");
    } else if (uploaded.length > 1) {
      toast.success(`${uploaded.length} files uploaded. Classify each one to finish.`);
    }
  };

  const handleClassify = async () => {
    if (!activeFile) return;
    const validation = validateClassification(form);
    if (!validation.ok) {
      toast.error(validation.error);
      return;
    }
    setSavingId(activeFile.id);
    try {
      const currentLedger = loadTaxState().ledger;
      const result = classifyVaultFile({
        file: activeFile,
        input: form,
        ledger: currentLedger,
      });
      await persistVaultClassification({
        previousFile: activeFile,
        classifiedFile: result.file,
        previousLedgerLine:
          findLedgerLineForVaultFile(currentLedger, activeFile.id) ?? null,
        ledgerLine: result.ledgerLine,
        deleteLedgerId: result.deleteLedgerId,
      });
      reload();
      setActiveId(null);
      setForm(EMPTY_FORM);
      toast.success("File classified");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Classification failed";
      if (message === TAX_UPLOAD_API_MISSING) setApiAvailable(false);
      toast.error(message);
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (file: TaxVaultFile) => {
    setDeletingId(file.id);
    try {
      const { deletedLedgerLineIds } = await deleteVaultRecord(file, {
        ledger: loadTaxState().ledger,
      });
      if (activeId === file.id) closePanel();
      setDeleteTarget(null);
      reload();
      toast.success(
        deletedLedgerLineIds.length > 0
          ? `File and ${deletedLedgerLineIds.length === 1 ? "its ledger line" : `${deletedLedgerLineIds.length} ledger lines`} deleted`
          : "File deleted",
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Delete failed";
      if (message === TAX_UPLOAD_API_MISSING) setApiAvailable(false);
      toast.error(message);
    } finally {
      setDeletingId(null);
    }
  };

  const filterChips: { value: VaultFilter; label: string; count: number }[] = [
    { value: VAULT_FILTER_ALL, label: "All", count: summary.total },
    ...(summary.unclassified > 0
      ? [{ value: VAULT_FILTER_UNCLASSIFIED as VaultFilter, label: "Unclassified", count: summary.unclassified }]
      : []),
    ...TAX_UPLOAD_CATEGORIES.map((category) => ({
      value: category as VaultFilter,
      label: VAULT_CATEGORY_LABELS[category],
      count: summary.categories[category].count,
    })),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-brand">
            YA {VAULT_YA}
          </span>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Tax vault</h1>
          <p className="mt-1 text-sm text-slate-500">
            Receipts and evidence for the year. Classify each file so it reaches the ledger and the
            MyTax pack.
          </p>
        </div>
        <button
          type="button"
          disabled={!apiAvailable || uploading != null}
          onClick={() => uploadInputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-60"
        >
          <NavIcon name="upload" className={`h-4 w-4 ${uploading ? "animate-bounce" : ""}`} />
          {uploading
            ? `Uploading ${Math.min(uploading.done + 1, uploading.total)} of ${uploading.total}…`
            : "Upload files"}
        </button>
      </header>

      {!apiAvailable ? (
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <NavIcon name="alert" className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <p>
            <span className="font-semibold">{TAX_UPLOAD_API_MISSING}.</span> Run the app with{" "}
            <code className="rounded bg-amber-100 px-1">pnpm dev</code> or sign in to cloud storage
            to upload files.
          </p>
        </div>
      ) : null}

      <VaultDropzone
        disabled={!apiAvailable}
        uploading={uploading}
        onFiles={(selected) => void handleUpload(selected)}
        inputRef={uploadInputRef}
      />

      {unclassifiedFiles.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-700">
            {unclassifiedFiles.length}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-amber-900">
              {unclassifiedFiles.length === 1
                ? "1 file needs classifying"
                : `${unclassifiedFiles.length} files need classifying`}
            </p>
            <p className="text-xs text-amber-800">
              Unclassified files are left out of the ledger and the MyTax pack.
            </p>
          </div>
          <div className="flex gap-2">
            {unclassifiedFiles.length > 1 ? (
              <button
                type="button"
                onClick={() => setFilter(VAULT_FILTER_UNCLASSIFIED)}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-amber-800 hover:bg-amber-100"
              >
                Show them
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => openFile(unclassifiedFiles[0])}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-600"
            >
              {unclassifiedFiles.length > 1 ? "Classify next" : "Classify"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-6">
        <VaultSummary summary={summary} filter={filter} onFilter={setFilter} />
      </div>

      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="space-y-3 border-b border-slate-200 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-48 flex-1">
              <span className="sr-only">Search files</span>
              <NavIcon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                placeholder="Search filename, description, or amount"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
            </label>
            <select
              aria-label="Sort"
              value={sort}
              onChange={(event) => {
                if (isVaultSort(event.target.value)) setSort(event.target.value);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand/30"
            >
              {VAULT_SORTS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {filterChips.map((chip) => {
              const active = filter === chip.value;
              return (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(chip.value)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {chip.label}
                  <span
                    className={`rounded-full px-1.5 text-[10px] ${
                      active ? "bg-white/20" : "bg-white text-slate-500"
                    }`}
                  >
                    {chip.count}
                  </span>
                </button>
              );
            })}
            <span className="ml-auto text-xs text-slate-500">
              {visibleFiles.length} of {summary.total} file{summary.total === 1 ? "" : "s"}
            </span>
            {filtersActive ? (
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                Clear filters
              </button>
            ) : null}
          </div>
        </div>

        {yearFiles.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-800">No files for YA {VAULT_YA} yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Drop receipts, invoices, and statements above to start your evidence file.
            </p>
          </div>
        ) : visibleFiles.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-slate-500">
            No files match these filters.{" "}
            <button
              type="button"
              onClick={clearFilters}
              className="font-medium text-brand hover:underline"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <>
            <div
              className={`hidden border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-500 ${VAULT_ROW_GRID}`}
            >
              <span />
              <span>File</span>
              <span>Date</span>
              <span>Category</span>
              <span className="text-right">Amount</span>
              <span />
            </div>
            <ul className="divide-y divide-slate-100">
              {visibleFiles.map((file) => (
                <VaultFileRow
                  key={file.id}
                  file={file}
                  ledgerLineId={ledgerLineIdFor(file.id)}
                  active={activeId === file.id}
                  deleting={deletingId === file.id}
                  onOpen={() => openFile(file)}
                  onDelete={() => setDeleteTarget(file)}
                />
              ))}
            </ul>
          </>
        )}
      </section>

      {activeFile ? (
        <VaultFilePanel
          file={activeFile}
          form={form}
          busy={savingId === activeFile.id}
          ledgerLineId={ledgerLineIdFor(activeFile.id)}
          onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
          onSubmit={() => void handleClassify()}
          onDelete={() => setDeleteTarget(activeFile)}
          onClose={closePanel}
        />
      ) : null}

      {deleteTarget ? (
        <VaultDeleteDialog
          file={deleteTarget}
          linkedLines={ledgerLinesForVaultFile(ledger, deleteTarget.id)}
          deleting={deletingId === deleteTarget.id}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleDelete(deleteTarget)}
        />
      ) : null}
    </div>
  );
}
