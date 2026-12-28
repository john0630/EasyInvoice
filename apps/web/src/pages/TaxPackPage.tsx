import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  downloadTaxComputationPdf,
  downloadTaxEvidenceIndexPdf,
  downloadTaxFieldMapPdf,
  downloadTaxPcbRebateZakatPdf,
  downloadTaxReliefSchedulePdf,
  downloadTaxStatementsPdf,
} from "@/lib/downloadPdf";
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
import {
  PACK_PAGE_COPY,
  REFUND_BANK_UNSET,
  RETENTION_NOTE,
  buildTaxPack,
} from "@/lib/taxPack";
import {
  buildStatementsPage,
  statementsPdfDataFromModel,
  toStatementSelfBilledSource,
  type StatementSelfBilledSource,
} from "@/lib/taxStatements";
import { loadTaxState, type TaxState } from "@/lib/taxStorage";

async function downloadStatementsFromPack(
  state: TaxState,
  ya: number,
  selfBilledInvoices: StatementSelfBilledSource[],
) {
  const data = statementsPdfDataFromModel(
    buildStatementsPage(state, { selfBilledInvoices }),
  );
  if (!data) {
    throw new Error("Statements are not available");
  }
  await downloadTaxStatementsPdf(data, `form-b-statements-${ya}.pdf`);
}

function Row({
  label,
  value,
  bold,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 border-b border-slate-100">
      <p className={`text-sm ${bold ? "font-semibold text-slate-900" : "text-slate-700"}`}>
        {label}
      </p>
      <p className={`text-sm ${bold ? "font-semibold text-slate-900" : "text-slate-800"}`}>
        {value}
      </p>
    </div>
  );
}

export function TaxPackPage() {
  const { user } = useAuth();
  const { orgId, settings } = useOrganization(user?.id);
  const { listInvoices } = useSelfBilled(orgId, settings);
  const { loadDocument } = useDocumentOps(orgId, settings);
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
  const openPreview = (fileId: string) => setPreviewFileId(fileId);
  const closePreview = useCallback(() => setPreviewFileId(null), []);

  const handleAttachInvoicePdfs = async () => {
    setAttaching(true);
    try {
      const result = await attachMissingInvoiceEvidence(
        state.ledger,
        model.ya,
        async (documentId) => {
          const form = await loadDocument(documentId);
          return form
            ? { form, seller: resolveDocumentSeller(documentId, orgId, settings) }
            : null;
        },
      );
      setState(loadTaxState());
      if (result.failed.length === 0) {
        toast.success(
          `Attached ${result.attached} invoice PDF${result.attached === 1 ? "" : "s"}`,
        );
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
  const [generated, setGenerated] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [selfBilledInvoices, setSelfBilledInvoices] = useState<
    StatementSelfBilledSource[]
  >([]);

  useEffect(() => {
    void listInvoices()
      .then((rows) => setSelfBilledInvoices(rows.map(toStatementSelfBilledSource)))
      .catch(() => setSelfBilledInvoices([]));
  }, [listInvoices]);

  const runDownload = async (key: string, action: () => Promise<void>) => {
    setDownloading(key);
    try {
      await action();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download failed");
    } finally {
      setDownloading(null);
    }
  };

  const computation = model.computation;
  const canDownload = model.ready && generated && computation != null;

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-8">
      <div>
        <h1 className="text-2xl font-bold">MyTax pack</h1>
        <p className="text-slate-500 text-sm mt-1">
          YA {model.ya} · Form {model.form} · Currency MYR
          {model.taxpayerName ? ` · ${model.taxpayerName}` : ""}
        </p>
        <p className="text-sm text-slate-700 mt-3">{PACK_PAGE_COPY}</p>
        {model.refundBankNote ? (
          <p className="text-sm text-slate-700 mt-2">{REFUND_BANK_UNSET}</p>
        ) : (
          <p className="text-sm text-slate-700 mt-2">
            Refund bank: {model.bankName || "—"} · {model.bankAccount || "—"}
          </p>
        )}
      </div>

      {model.summary ? (
        <>
          <TaxSummaryCard summary={model.summary} />
          <TaxRateSimulator
            key={model.summary.result.chargeable_income}
            summary={model.summary}
          />
        </>
      ) : (
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
          Add your profile and income in the{" "}
          <Link to="/tax/wizard" className="font-medium text-brand hover:underline">
            tax wizard
          </Link>{" "}
          to see your chargeable income and tax.
        </p>
      )}

      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-700">Pack checklist</h2>
        {model.missing.length === 0 ? (
          <p className="text-sm text-emerald-700">
            Pack-ready requirements are present.
          </p>
        ) : (
          <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
            {model.missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
        {model.warnings.length > 0 && (
          <div>
            <p className="text-sm font-medium text-slate-700 mb-1">Warnings</p>
            <ul className="list-disc pl-5 text-sm text-slate-500 space-y-1">
              {model.warnings.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
        <button
          type="button"
          disabled={!model.ready}
          onClick={() => setGenerated(true)}
          className="bg-brand text-white px-4 py-2 rounded-lg font-semibold text-sm hover:bg-brand-dark disabled:opacity-60"
        >
          Generate
        </button>
        {!model.ready ? (
          <p className="text-sm text-slate-500">
            Generate stays disabled until the pack-ready requirements are
            present. Missing evidence is a warning and does not block download.
          </p>
        ) : null}
      </section>

      {computation ? (
        <section className="bg-white rounded-xl border border-slate-200 p-4">
          <h2 className="text-sm font-semibold text-slate-700 mb-2">
            Tax computation
          </h2>
          <Row label="Employment income" value={formatRm(model.employmentIncome)} />
          <Row
            label="Resident-company dividend income"
            value={formatRm(model.dividendIncome)}
          />
          <Row
            label="Exempt resident-company dividends"
            value={formatRm(model.dividendExempt)}
          />
          <Row
            label="Resident-company dividends above exemption"
            value={formatRm(model.dividendExcess)}
          />
          <Row
            label="Tax on resident-company dividends"
            value={formatRm(computation.dividend_tax)}
          />
          <Row
            label="Donations allowed"
            value={formatRm(model.donationsAllowed)}
          />
          <Row
            label="Donation excess"
            value={formatRm(model.donationExcess)}
          />
          <Row
            label="Chargeable income"
            value={formatRm(computation.chargeable_income)}
            bold
          />
          <Row label="Relief total" value={formatRm(model.reliefTotal)} />
          <Row label="PCB" value={formatRm(computation.pcb)} />
          <Row
            label="Tax payable"
            value={formatRm(computation.tax_payable)}
            bold
          />
        </section>
      ) : (
        <p className="text-sm text-slate-500">
          Computation does not run until the YA file is complete.
        </p>
      )}

      {model.fieldMap.length > 0 ? (
        <section className="bg-white rounded-xl border border-slate-200 p-4">
          <h2 className="text-sm font-semibold text-slate-700 mb-2">
            Field map
          </h2>
          {model.fieldMap.map((row) => (
            <Row
              key={row.key}
              label={row.code ? `${row.code} ${row.label}` : row.label}
              value={formatRm(row.amount)}
            />
          ))}
        </section>
      ) : null}

      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <h2 className="text-sm font-semibold text-slate-700">Downloads</h2>
        {!canDownload ? (
          <p className="text-sm text-slate-500">
            Generate the pack to download the working papers.
          </p>
        ) : (
          <div className="flex flex-col items-start gap-2">
            <button
              type="button"
              disabled={downloading != null}
              onClick={() =>
                void runDownload("computation", () =>
                  downloadTaxComputationPdf(
                    {
                      ya: model.ya,
                      form: model.form,
                      taxpayerName: model.taxpayerName,
                      employmentIncome: model.employmentIncome,
                      businessProfit: computation.business_profit,
                      otherIncome: computation.aggregate_income -
                        model.employmentIncome -
                        computation.business_profit,
                      aggregateIncome: computation.aggregate_income,
                      donationsAllowed: computation.donations_allowed,
                      donationExcess: model.donationExcess,
                      dividendIncome: model.dividendIncome,
                      dividendExempt: model.dividendExempt,
                      dividendExcess: model.dividendExcess,
                      bankName: model.bankName,
                      bankAccount: model.bankAccount,
                      refundBankNote: model.refundBankNote,
                      reliefTotal: computation.relief_total,
                      chargeableIncome: computation.chargeable_income,
                      taxCharged: computation.tax_charged,
                      dividendTax: computation.dividend_tax,
                      rebate: computation.rebate,
                      zakat: computation.zakat,
                      pcb: computation.pcb,
                      taxPayable: computation.tax_payable,
                      taxRefund: computation.tax_refund,
                    },
                    `tax-computation-${model.ya}.pdf`,
                  ),
                )
              }
              className="text-sm border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-60"
            >
              {downloading === "computation"
                ? "Downloading…"
                : "Tax computation PDF"}
            </button>
            <button
              type="button"
              disabled={downloading != null}
              onClick={() =>
                void runDownload("relief", () =>
                  downloadTaxReliefSchedulePdf(
                    {
                      ya: model.ya,
                      form: model.form,
                      taxpayerName: model.taxpayerName,
                      reliefTotal: model.reliefTotal,
                      rows: model.reliefRows.map((row) => ({
                        label: row.label,
                        claimed: row.claimed,
                        cap: row.cap,
                        remaining: row.remaining,
                      })),
                    },
                    `tax-relief-schedule-${model.ya}.pdf`,
                  ),
                )
              }
              className="text-sm border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-60"
            >
              {downloading === "relief"
                ? "Downloading…"
                : "Relief schedule PDF"}
            </button>
            <button
              type="button"
              disabled={downloading != null}
              onClick={() =>
                void runDownload("field-map", () =>
                  downloadTaxFieldMapPdf(
                    {
                      ya: model.ya,
                      form: model.form,
                      taxpayerName: model.taxpayerName,
                      tin: model.coverSheet.tin,
                      bankName: model.bankName,
                      bankAccount: model.bankAccount,
                      refundBankNote: model.refundBankNote,
                      rows: model.fieldMap.map((row) => ({
                        code: row.code,
                        label: row.label,
                        amount: row.amount,
                      })),
                    },
                    `tax-field-map-${model.ya}.pdf`,
                  ),
                )
              }
              className="text-sm border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-60"
            >
              {downloading === "field-map" ? "Downloading…" : "Field map PDF"}
            </button>
            {model.showStatements && model.statements ? (
              <button
                type="button"
                disabled={downloading != null}
                onClick={() =>
                  void runDownload("statements", () =>
                    downloadStatementsFromPack(
                      state,
                      model.ya,
                      selfBilledInvoices,
                    ),
                  )
                }
                className="text-sm border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-60"
              >
                {downloading === "statements"
                  ? "Downloading…"
                  : "Statements PDF"}
              </button>
            ) : null}
            <button
              type="button"
              disabled={downloading != null}
              onClick={() =>
                void runDownload("evidence", () =>
                  downloadTaxEvidenceIndexPdf(
                    {
                      ya: model.ya,
                      form: model.form,
                      taxpayerName: model.coverSheet.taxpayerName,
                      tin: model.coverSheet.tin,
                      identityNumber: model.coverSheet.identityNumber,
                      bankName: model.coverSheet.bankName,
                      bankAccount: model.coverSheet.bankAccount,
                      refundBankNote: model.coverSheet.refundBankNote,
                      employmentIncome: model.coverSheet.employmentIncome,
                      businessIncome: model.coverSheet.businessIncome,
                      otherIncome: model.coverSheet.otherIncome,
                      chargeableIncome: model.coverSheet.chargeableIncome,
                      taxPayable: model.coverSheet.taxPayable,
                      taxRefund: model.coverSheet.taxRefund,
                      reliefTotal: model.coverSheet.reliefTotal,
                      missing: model.coverSheet.checklist.missing,
                      warnings: model.coverSheet.checklist.warnings,
                      retentionNote: RETENTION_NOTE,
                      workingPaperNote: model.coverSheet.workingPaperNote,
                      groups: model.evidenceIndex.groups.map((group) => ({
                        label: group.label,
                        files: group.files.map((file) => ({
                          number: file.number,
                          filename: file.filename,
                          description: file.description,
                          amount: file.amount,
                        })),
                      })),
                      ledgerLines: model.evidenceIndex.ledgerLines.map(
                        (line) => ({
                          date: line.date,
                          description: line.description,
                          amount: line.amount,
                          evidence: line.evidence,
                        }),
                      ),
                    },
                    `tax-evidence-index-${model.ya}.pdf`,
                  ),
                )
              }
              className="text-sm border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-60"
            >
              {downloading === "evidence"
                ? "Downloading…"
                : "Evidence index PDF"}
            </button>
            {model.pcbRebateZakat ? (
              <button
                type="button"
                disabled={downloading != null}
                onClick={() =>
                  void runDownload("pcb", () =>
                    downloadTaxPcbRebateZakatPdf(
                      {
                        ya: model.ya,
                        form: model.form,
                        taxpayerName: model.taxpayerName,
                        pcb: model.pcbRebateZakat!.pcb,
                        rebate: model.pcbRebateZakat!.rebate,
                        zakat: model.pcbRebateZakat!.zakat,
                        taxPayable: model.pcbRebateZakat!.tax_payable,
                        taxRefund: model.pcbRebateZakat!.tax_refund,
                      },
                      `tax-pcb-rebate-zakat-${model.ya}.pdf`,
                    ),
                  )
                }
                className="text-sm border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-60"
              >
                {downloading === "pcb"
                  ? "Downloading…"
                  : "PCB, rebate, and zakat summary PDF"}
              </button>
            ) : null}
          </div>
        )}
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-700">Evidence index</h2>
        {model.coverSheet.refundBankNote ? (
          <p className="text-sm text-slate-700">{model.coverSheet.refundBankNote}</p>
        ) : (
          <p className="text-sm text-slate-700">
            Refund bank: {model.coverSheet.bankName || "—"} ·{" "}
            {model.coverSheet.bankAccount || "—"}
          </p>
        )}
        <p className="text-sm text-slate-700">{RETENTION_NOTE}</p>
        <p className="text-xs text-slate-500">
          {model.coverSheet.workingPaperNote}
        </p>
        {invoicesWithoutPdf.length > 0 ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p>
              {invoicesWithoutPdf.length} imported invoice
              {invoicesWithoutPdf.length === 1 ? " has" : "s have"} no PDF in
              the vault yet (
              {invoicesWithoutPdf.map((line) => line.description).join(", ")}).
              The invoices exist in EasyInvoice, so their PDFs can be generated
              and filed as income evidence.
            </p>
            <button
              type="button"
              disabled={attaching}
              onClick={() => void handleAttachInvoicePdfs()}
              className="mt-2 bg-brand text-white px-3 py-1.5 rounded-lg font-semibold text-sm hover:bg-brand-dark disabled:opacity-60"
            >
              {attaching ? "Attaching…" : "Attach invoice PDFs"}
            </button>
          </div>
        ) : null}
        {model.evidenceIndex.groups.map((group) => (
          <div key={group.key}>
            <p className="text-sm font-medium text-slate-800 mb-1">
              {group.label}
            </p>
            {group.files.length === 0 ? (
              <p className="text-sm text-slate-500">No files in this group.</p>
            ) : (
              <ul className="text-sm text-slate-700 space-y-1">
                {group.files.map((file) => (
                  <li key={file.id}>
                    {file.number}.{" "}
                    <button
                      type="button"
                      onClick={() => openPreview(file.id)}
                      className="font-medium text-brand hover:underline text-left"
                    >
                      {file.filename}
                    </button>
                    {file.description ? ` — ${file.description}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        <div>
          <p className="text-sm font-medium text-slate-800 mb-1">Ledger lines</p>
          {model.evidenceIndex.ledgerLines.length === 0 ? (
            <p className="text-sm text-slate-500">No ledger lines for this YA.</p>
          ) : (
            <ul className="text-sm text-slate-700 space-y-1">
              {model.evidenceIndex.ledgerLines.map((line) => (
                <li key={line.id}>
                  {line.description} · {formatRm(line.amount)} ·{" "}
                  {line.fileId ? (
                    <button
                      type="button"
                      onClick={() => openPreview(line.fileId!)}
                      className="font-medium text-brand hover:underline"
                    >
                      {line.evidence}
                    </button>
                  ) : (
                    <span className="text-amber-700">{line.evidence}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <Link to="/" className="text-brand font-medium hover:underline text-sm">
        Home
      </Link>

      {previewFile ? (
        <TaxFilePreview file={previewFile} onClose={closePreview} />
      ) : null}
    </div>
  );
}
