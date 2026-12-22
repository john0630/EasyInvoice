import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { expenseHeadLabel } from "@easy-invoice/tax";
import { RELIEF_SPEND_FIELDS } from "@/lib/taxProfileDefaults";
import { loadTaxState, type TaxVaultFile } from "@/lib/taxStorage";
import {
  TAX_UPLOAD_API_MISSING,
  TAX_UPLOAD_CATEGORIES,
  assertUploadAllowed,
  fetchTaxUpload,
  persistUploadedTaxVaultFile,
  resolveUploadMimeType,
  taxUploadUrl,
  uploadTaxFile,
  type TaxUploadCategory,
} from "@/lib/taxUploads";
import {
  VAULT_YA,
  classifyVaultFile,
  findLedgerLineForVaultFile,
  groupVaultFiles,
  persistVaultClassification,
  validateClassification,
  type ClassificationInput,
} from "@/lib/taxVaultClassify";

const inputClass =
  "w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand/30 text-sm";

const CATEGORY_LABELS: Record<TaxUploadCategory | "", string> = {
  "": "Unclassified",
  "business-income": "Business income",
  "business-expense": "Business expense",
  "tax-relief": "Tax relief",
  personal: "Personal",
  supporting: "Supporting",
};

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

function ClassificationForm({
  file,
  form,
  busy,
  onChange,
  onSubmit,
}: {
  file: TaxVaultFile;
  form: ClassificationInput;
  busy: boolean;
  onChange: (patch: Partial<ClassificationInput>) => void;
  onSubmit: () => void;
}) {
  const amountOptional = form.category === "supporting";
  return (
    <form
      className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <p className="text-sm font-medium text-slate-700">
        Classify {file.original_filename}
      </p>
      <label className="block text-sm">
        <span className="mb-1 block text-slate-600">Date</span>
        <input
          type="date"
          className={inputClass}
          value={form.date}
          onChange={(event) => onChange({ date: event.target.value })}
          required
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-slate-600">
          Amount{amountOptional ? " (optional)" : ""}
        </span>
        <input
          type="number"
          min="0"
          step="0.01"
          className={inputClass}
          value={form.amount}
          onChange={(event) => onChange({ amount: event.target.value })}
          required={!amountOptional}
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-slate-600">Description</span>
        <input
          type="text"
          className={inputClass}
          value={form.description}
          onChange={(event) => onChange({ description: event.target.value })}
          required
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-slate-600">Category</span>
        <select
          className={inputClass}
          value={form.category}
          onChange={(event) =>
            onChange({
              category: event.target.value,
              relief_type:
                event.target.value === "tax-relief" ? form.relief_type : "",
            })
          }
          required
        >
          <option value="">Select category</option>
          {TAX_UPLOAD_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
      </label>
      {form.category === "tax-relief" && (
        <label className="block text-sm">
          <span className="mb-1 block text-slate-600">Relief type</span>
          <select
            className={inputClass}
            value={form.relief_type}
            onChange={(event) => onChange({ relief_type: event.target.value })}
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
      <button
        type="submit"
        disabled={busy}
        className="px-4 py-2 rounded-lg bg-brand text-white text-sm font-medium disabled:opacity-60"
      >
        {busy ? "Saving…" : "Save classification"}
      </button>
    </form>
  );
}

export function TaxVaultPage() {
  const [files, setFiles] = useState<TaxVaultFile[]>([]);
  const [apiAvailable, setApiAvailable] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [form, setForm] = useState<ClassificationInput>(EMPTY_FORM);

  const reload = () => {
    setFiles(loadTaxState().vault);
  };

  useEffect(() => {
    reload();
    void probeUploadApi().then(setApiAvailable);
  }, []);

  const groups = useMemo(() => groupVaultFiles(files, VAULT_YA), [files]);
  const activeFile = files.find((file) => file.id === activeId) ?? null;

  const handleUpload = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    setUploading(true);
    try {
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
      reload();
      setActiveId(record.id);
      setForm({ ...EMPTY_FORM, date: todayIso() });
      toast.success("File uploaded. Classify it to finish.");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Upload failed";
      if (message === TAX_UPLOAD_API_MISSING) setApiAvailable(false);
      toast.error(message);
    } finally {
      setUploading(false);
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
      const ledger = loadTaxState().ledger;
      const result = classifyVaultFile({
        file: activeFile,
        input: form,
        ledger,
      });
      await persistVaultClassification({
        previousFile: activeFile,
        classifiedFile: result.file,
        previousLedgerLine:
          findLedgerLineForVaultFile(ledger, activeFile.id) ?? null,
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

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold mb-2">Tax vault</h1>
      <p className="text-sm text-slate-600 mb-6">
        Upload receipts and evidence for YA {VAULT_YA}, then classify each file.
      </p>

      {!apiAvailable && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {TAX_UPLOAD_API_MISSING}.
        </p>
      )}

      <label className="mb-6 block text-sm">
        <span className="mb-1 block font-medium text-slate-700">Upload file</span>
        <input
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
          disabled={!apiAvailable || uploading}
          onChange={(event) => {
            void handleUpload(event.target.files);
            event.target.value = "";
          }}
        />
      </label>

      {activeFile && (
        <ClassificationForm
          file={activeFile}
          form={form}
          busy={savingId === activeFile.id}
          onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
          onSubmit={() => {
            void handleClassify();
          }}
        />
      )}

      <div className="mt-8 space-y-6">
        {groups.length === 0 && (
          <p className="text-sm text-slate-500">No files for YA {VAULT_YA} yet.</p>
        )}
        {groups.map((group) => (
          <section key={group.category || "unclassified"}>
            <h2 className="text-lg font-semibold mb-2">
              {CATEGORY_LABELS[group.category as TaxUploadCategory | ""]}
            </h2>
            <ul className="space-y-2">
              {group.files.map((file) => (
                <li
                  key={file.id}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <a
                        href={taxUploadUrl(file.id)}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-brand"
                      >
                        {file.original_filename}
                      </a>
                      <p className="text-sm text-slate-500">
                        {file.date ?? "No date"}
                        {file.amount != null ? ` · RM${file.amount}` : ""}
                        {file.description ? ` · ${file.description}` : ""}
                        {file.expense_head
                          ? ` · ${expenseHeadLabel(file.expense_head)}`
                          : ""}
                        {file.relief_type ? ` · ${file.relief_type}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="text-sm font-medium text-brand"
                      onClick={() => {
                        setActiveId(file.id);
                        setForm(formFromFile(file));
                      }}
                    >
                      {file.category ? "Edit" : "Classify"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
