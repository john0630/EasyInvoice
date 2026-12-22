import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { KIND_LABELS, type DocumentKind } from "@easy-invoice/shared";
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
  LEDGER_YA,
  MANUAL_LEDGER_KINDS,
  WIZARD_LEDGER_KIND_COPY,
  buildManualLedgerLine,
  ledgerAttachmentForLine,
  ledgerLinesForYa,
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
import { DEFAULT_YA, RELIEF_SPEND_FIELDS, emptyTaxYear } from "@/lib/taxProfileDefaults";
import { deleteLedgerRecord } from "@/lib/taxLedgerDelete";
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
      await saveLedgerLine(result.line);
      reloadLedger();
      setForm({ ...EMPTY_FORM, date: todayIso() });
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

      <section className="mb-8">
        <h2 className="text-lg font-semibold mb-3">Ledger lines</h2>
        {yearLines.length === 0 ? (
          <p className="text-sm text-slate-500">No ledger lines for YA {LEDGER_YA} yet.</p>
        ) : (
          <ul className="space-y-2">
            {yearLines.map((line) => {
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
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="font-medium">{formatRm(line.amount)}</p>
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
              </li>
              );
            })}
          </ul>
        )}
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
        <h2 className="text-lg font-semibold mb-3">Import invoices and receipts</h2>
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
