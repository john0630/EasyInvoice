import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { NavIcon, type NavIconName } from "@/components/nav/NavIcon";
import { PackDownloads } from "@/components/tax/pack/PackDownloads";
import { PackEvidence } from "@/components/tax/pack/PackEvidence";
import { PackFieldMap } from "@/components/tax/pack/PackFieldMap";
import { PackReadiness } from "@/components/tax/pack/PackReadiness";
import { TaxFilePreview } from "@/components/tax/TaxFilePreview";
import {
  TaxRateSimulator,
  TaxSummaryCard,
} from "@/components/tax/TaxPackSummary";
import { useAuth } from "@/hooks/useAuth";
import { useDocumentOps } from "@/hooks/useDocument";
import { resolveDocumentSeller } from "@/lib/bulkDownloadDocuments";
import {
  attachMissingInvoiceEvidence,
  invoiceLinesMissingEvidence,
} from "@/lib/taxInvoiceEvidence";
import { useOrganization } from "@/hooks/useOrganization";
import { useSelfBilled } from "@/hooks/useSelfBilled";
import { formatRm } from "@/lib/taxDashboard";
import { PACK_PAGE_COPY, buildTaxPack } from "@/lib/taxPack";
import {
  toStatementSelfBilledSource,
  type StatementSelfBilledSource,
} from "@/lib/taxStatements";
import { loadTaxState } from "@/lib/taxStorage";

const TABS = [
  { key: "overview", label: "Overview", icon: "statements" },
  { key: "figures", label: "MyTax figures", icon: "wizard" },
  { key: "evidence", label: "Evidence", icon: "vault" },
  { key: "simulator", label: "Simulator", icon: "assets" },
] as const satisfies readonly { key: string; label: string; icon: NavIconName }[];

type TabKey = (typeof TABS)[number]["key"];

function parseTab(value: string | null): TabKey {
  return TABS.find((tab) => tab.key === value)?.key ?? "overview";
}

const STEPS = [
  { title: "Check", body: "Clear any items still to finish." },
  { title: "Copy into MyTax", body: "Log in to MyTax e-Filing and enter each figure." },
  { title: "Download and keep", body: "Save the working papers with your records." },
];

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-sm">
      <dt className={bold ? "font-semibold text-slate-900" : "text-slate-600"}>{label}</dt>
      <dd
        className={`whitespace-nowrap tabular-nums ${
          bold ? "font-semibold text-slate-900" : "text-slate-800"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
      {children}
    </div>
  );
}

export function TaxPackPage() {
  const { user } = useAuth();
  const { orgId, settings } = useOrganization(user?.id);
  const { listInvoices } = useSelfBilled(orgId, settings);
  const { loadDocument } = useDocumentOps(orgId, settings);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseTab(searchParams.get("tab"));
  const setTab = (next: TabKey) =>
    setSearchParams(next === "overview" ? {} : { tab: next }, { replace: true });

  const [state, setState] = useState(() => loadTaxState());
  const model = useMemo(() => buildTaxPack(state), [state]);
  const invoicesWithoutPdf = useMemo(
    () => invoiceLinesMissingEvidence(state.ledger, model.ya),
    [state, model.ya],
  );
  const [attaching, setAttaching] = useState(false);
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);
  const previewFile = previewFileId
    ? (state.vault.find((file) => file.id === previewFileId) ?? null)
    : null;
  const closePreview = useCallback(() => setPreviewFileId(null), []);
  const [selfBilledInvoices, setSelfBilledInvoices] = useState<StatementSelfBilledSource[]>([]);

  useEffect(() => {
    void listInvoices()
      .then((rows) => setSelfBilledInvoices(rows.map(toStatementSelfBilledSource)))
      .catch(() => setSelfBilledInvoices([]));
  }, [listInvoices]);

  const handleAttachInvoicePdfs = async () => {
    setAttaching(true);
    try {
      const result = await attachMissingInvoiceEvidence(state.ledger, model.ya, async (documentId) => {
        const form = await loadDocument(documentId);
        return form
          ? { form, seller: resolveDocumentSeller(documentId, orgId, settings) }
          : null;
      });
      setState(loadTaxState());
      if (result.failed.length === 0) {
        toast.success(`Attached ${result.attached} invoice PDF${result.attached === 1 ? "" : "s"}`);
      } else {
        toast.error(
          `Attached ${result.attached}; ${result.failed.length} failed: ${result.failed
            .map((item) => `${item.line.description} (${item.reason})`)
            .join(", ")}`,
        );
      }
    } finally {
      setAttaching(false);
    }
  };

  const computation = model.computation;
  const missingEvidence = model.evidenceIndex.ledgerLines.filter((line) => line.fileId == null).length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-brand">YA {model.ya}</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">Form {model.form}</span>
          {model.taxpayerName ? (
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">
              {model.taxpayerName}
            </span>
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-900">MyTax pack</h1>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
              model.ready ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${model.ready ? "bg-emerald-500" : "bg-rose-500"}`}
            />
            {model.ready ? "Ready to file" : `${model.missing.length} to finish`}
          </span>
        </div>
        <p className="mt-1 text-sm text-slate-500">{PACK_PAGE_COPY}</p>

        <ol className="mt-5 grid gap-3 sm:grid-cols-3">
          {STEPS.map((step, index) => {
            const done = index === 0 && model.ready;
            const content = (
              <>
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    done ? "bg-emerald-500 text-white" : "bg-blue-50 text-brand"
                  }`}
                >
                  {done ? <NavIcon name="check" className="h-4 w-4" /> : index + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">{step.title}</span>
                  <span className="block text-xs leading-5 text-slate-500">{step.body}</span>
                </span>
              </>
            );
            return (
              <li key={step.title}>
                {index === 1 ? (
                  <button
                    type="button"
                    onClick={() => setTab("figures")}
                    className="flex h-full w-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-brand"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="flex h-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
                    {content}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <aside className="space-y-4 lg:sticky lg:top-32 lg:order-2 lg:max-h-[calc(100vh-9rem)] lg:self-start lg:overflow-y-auto">
          <PackReadiness ready={model.ready} missing={model.missing} warnings={model.warnings} />

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">Refund bank</h2>
            {model.refundBankNote ? (
              <p className="mt-1 text-sm text-amber-800">
                Not set.{" "}
                <Link to="/tax/wizard" className="font-medium text-brand hover:underline">
                  Add it in the wizard
                </Link>{" "}
                so any refund can be paid.
              </p>
            ) : (
              <p className="mt-1 text-sm text-slate-700">
                {model.bankName || "—"}
                <span className="ml-2 font-mono text-slate-500">{model.bankAccount || "—"}</span>
              </p>
            )}
          </section>

          <PackDownloads model={model} state={state} selfBilledInvoices={selfBilledInvoices} />
        </aside>

        <div className="min-w-0 lg:order-1">
          <div
            role="tablist"
            aria-label="MyTax pack sections"
            className="scrollbar-none mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1"
          >
            {TABS.map((item) => {
              const active = tab === item.key;
              const badge =
                item.key === "evidence" && missingEvidence > 0 ? missingEvidence : null;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.key)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <NavIcon name={item.icon} className="h-4 w-4" />
                  {item.label}
                  {badge != null ? (
                    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      {badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div role="tabpanel">
            {tab === "overview" ? (
              <div className="space-y-6">
                {model.summary ? (
                  <TaxSummaryCard summary={model.summary} />
                ) : (
                  <EmptyState>
                    Add your profile and income in the{" "}
                    <Link to="/tax/wizard" className="font-medium text-brand hover:underline">
                      tax wizard
                    </Link>{" "}
                    to see your chargeable income and tax.
                  </EmptyState>
                )}
                {computation ? (
                  <details className="group rounded-2xl border border-slate-200 bg-white p-4">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-slate-900">
                      Computation lines
                      <span className="flex items-center gap-1 text-xs font-medium text-slate-500">
                        As in the tax computation PDF
                        <NavIcon
                          name="chevronDown"
                          className="h-4 w-4 transition-transform group-open:rotate-180"
                        />
                      </span>
                    </summary>
                    <dl className="mt-3 divide-y divide-slate-100">
                      <Row label="Employment income" value={formatRm(model.employmentIncome)} />
                      <Row label="Resident-company dividend income" value={formatRm(model.dividendIncome)} />
                      <Row label="Exempt resident-company dividends" value={formatRm(model.dividendExempt)} />
                      <Row
                        label="Resident-company dividends above exemption"
                        value={formatRm(model.dividendExcess)}
                      />
                      <Row label="Tax on resident-company dividends" value={formatRm(computation.dividend_tax)} />
                      <Row label="Donations allowed" value={formatRm(model.donationsAllowed)} />
                      <Row label="Donation excess" value={formatRm(model.donationExcess)} />
                      <Row label="Chargeable income" value={formatRm(computation.chargeable_income)} bold />
                      <Row label="Relief total" value={formatRm(model.reliefTotal)} />
                      <Row label="PCB" value={formatRm(computation.pcb)} />
                      <Row label="Tax payable" value={formatRm(computation.tax_payable)} bold />
                    </dl>
                  </details>
                ) : null}
              </div>
            ) : null}

            {tab === "figures" ? <PackFieldMap ya={model.ya} rows={model.fieldMap} /> : null}

            {tab === "evidence" ? (
              <PackEvidence
                index={model.evidenceIndex}
                invoicesWithoutPdf={invoicesWithoutPdf}
                attaching={attaching}
                onAttach={() => void handleAttachInvoicePdfs()}
                onPreview={setPreviewFileId}
                workingPaperNote={model.coverSheet.workingPaperNote}
              />
            ) : null}

            {tab === "simulator" ? (
              model.summary ? (
                <TaxRateSimulator
                  key={model.summary.result.chargeable_income}
                  summary={model.summary}
                />
              ) : (
                <EmptyState>The simulator needs a chargeable income from the tax wizard.</EmptyState>
              )
            ) : null}
          </div>
        </div>
      </div>

      {previewFile ? <TaxFilePreview file={previewFile} onClose={closePreview} /> : null}
    </div>
  );
}
