import { useState } from "react";
import { Link } from "react-router-dom";
import { KIND_LABELS, type DocumentKind } from "@yisuan/shared";
import { formatRm } from "@/lib/taxDashboard";
import { FORM_BE_IMPORT_BLOCKED, importAmount } from "@/lib/taxImport";
import type { ImportListDocument, SelfBilledExpenseImportInvoice } from "@/lib/taxLedgerPage";
import { FORM_BE_SELF_BILLED_IMPORT_BLOCKED } from "@/lib/taxSelfBilledImport";

type Tab = "documents" | "selfBilled";

function ImportRow({
  title,
  meta,
  amount,
  busy,
  disabled,
  onImport,
}: {
  title: string;
  meta: string;
  amount: number;
  busy: boolean;
  disabled: boolean;
  onImport: () => void;
}) {
  return (
    <li className="flex items-center gap-3 px-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">{title}</p>
        <p className="text-xs text-slate-500">{meta}</p>
      </div>
      <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">
        {formatRm(amount)}
      </span>
      <button
        type="button"
        disabled={disabled || busy}
        onClick={onImport}
        className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-60"
      >
        {busy ? "Importing…" : "Import"}
      </button>
    </li>
  );
}

function OtherPartyNote({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
      {count === 1
        ? "1 document from a business that isn't yours is hidden. "
        : `${count} documents from businesses that aren't yours are hidden. `}
      They don&apos;t count toward your tax.{" "}
      <Link to="/settings?tab=businesses" className="font-medium text-brand hover:underline">
        Manage businesses
      </Link>
    </p>
  );
}

export function LedgerImportPanel({
  ya,
  hasBusiness,
  duplicate,
  documents,
  selfBilled,
  hiddenDocumentCount = 0,
  hiddenSelfBilledCount = 0,
  importingId,
  onImportDocument,
  onImportSelfBilled,
  onViewExisting,
}: {
  ya: number;
  hasBusiness: boolean;
  duplicate: { reason: string; existingLineId?: string } | null;
  documents: { doc: ImportListDocument }[];
  selfBilled: { invoice: SelfBilledExpenseImportInvoice }[];
  hiddenDocumentCount?: number;
  hiddenSelfBilledCount?: number;
  importingId: string | null;
  onImportDocument: (doc: ImportListDocument) => void;
  onImportSelfBilled: (invoiceId: string) => void;
  onViewExisting: (lineId: string) => void;
}) {
  const [tab, setTab] = useState<Tab>(
    documents.length === 0 && selfBilled.length > 0 ? "selfBilled" : "documents",
  );
  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "documents", label: "Invoices and receipts", count: documents.length },
    { key: "selfBilled", label: "Self-billed", count: selfBilled.length },
  ];

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={tab === item.key}
            onClick={() => setTab(item.key)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              tab === item.key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {item.label}
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                item.count > 0 ? "bg-blue-100 text-brand" : "bg-slate-200 text-slate-500"
              }`}
            >
              {item.count}
            </span>
          </button>
        ))}
      </div>

      {duplicate ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {duplicate.reason}
          {duplicate.existingLineId ? (
            <>
              {" "}
              <button
                type="button"
                onClick={() => onViewExisting(duplicate.existingLineId!)}
                className="font-medium text-brand hover:underline"
              >
                View existing line
              </button>
            </>
          ) : null}
        </p>
      ) : null}

      {tab === "documents" ? (
        <section className="space-y-3">
          <p className="text-sm text-slate-600">
            Saved YA {ya} invoices and receipts not yet in the ledger. Each one is added as
            business income with its PDF attached.
          </p>
          {!hasBusiness ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {FORM_BE_IMPORT_BLOCKED}
            </p>
          ) : null}
          <OtherPartyNote count={hiddenDocumentCount} />
          {documents.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
              Everything is imported. Nothing waiting.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {documents.map(({ doc }) => (
                <ImportRow
                  key={doc.id}
                  title={`${KIND_LABELS[doc.kind as DocumentKind] ?? doc.kind} ${doc.number}`}
                  meta={doc.issue_date}
                  amount={importAmount(doc)}
                  busy={importingId === doc.id}
                  disabled={!hasBusiness}
                  onImport={() => onImportDocument(doc)}
                />
              ))}
            </ul>
          )}
          <Link to="/documents" className="inline-block text-sm font-medium text-brand hover:underline">
            Open documents →
          </Link>
        </section>
      ) : (
        <section className="space-y-3">
          <p className="text-sm text-slate-600">
            Ready YA {ya} self-billed invoices not yet in the ledger. Each one is added as a
            business expense and its PDF is stored in the vault.
          </p>
          {!hasBusiness ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {FORM_BE_SELF_BILLED_IMPORT_BLOCKED}
            </p>
          ) : null}
          <OtherPartyNote count={hiddenSelfBilledCount} />
          {selfBilled.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
              No ready self-billed invoices waiting.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {selfBilled.map(({ invoice }) => (
                <ImportRow
                  key={invoice.id}
                  title={`Self-billed ${invoice.number}`}
                  meta={invoice.issue_date}
                  amount={invoice.total_payable_amount}
                  busy={importingId === invoice.id}
                  disabled={!hasBusiness}
                  onImport={() => onImportSelfBilled(invoice.id)}
                />
              ))}
            </ul>
          )}
          <Link to="/self-billed" className="inline-block text-sm font-medium text-brand hover:underline">
            Open self-billed invoices →
          </Link>
        </section>
      )}
    </div>
  );
}
