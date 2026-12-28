import { useState } from "react";
import { toast } from "sonner";
import {
  getTaxComputationPdfDocument,
  getTaxEvidenceIndexPdfDocument,
  getTaxFieldMapPdfDocument,
  getTaxPcbRebateZakatPdfDocument,
  getTaxReliefSchedulePdfDocument,
  getTaxStatementsPdfDocument,
} from "@yisuan/pdf";
import { renderPdfDocumentBlob, triggerBlobDownload } from "@/lib/downloadPdf";
import { NavIcon } from "@/components/nav/NavIcon";
import { RETENTION_NOTE, type TaxPackModel } from "@/lib/taxPack";
import {
  buildPackZip,
  packZipFileCount,
  packZipRoot,
  type PackZipProgress,
} from "@/lib/taxPackZip";
import { useAuth } from "@/hooks/useAuth";
import { useDocumentOps } from "@/hooks/useDocument";
import { useOrganization } from "@/hooks/useOrganization";
import type { DbDocument } from "@/lib/supabase";
import type { ReviewDocument } from "@/lib/taxStatementReview";
import {
  buildStatementsFiling,
  currentReviewBusinesses,
  toReviewDocument,
} from "@/lib/taxStatementsFiling";
import { statementBankBalanceAtYearEnd } from "@/lib/bank/bankStorage";
import {
  statementsPdfDataFromModel,
  type StatementSelfBilledSource,
} from "@/lib/taxStatements";
import type { TaxState } from "@/lib/taxStorage";
import { fetchTaxUpload } from "@/lib/taxUploads";

type DownloadItem = {
  key: string;
  label: string;
  description: string;
  filename: string;
  render: () => Promise<Blob>;
};

function buildDownloads(
  model: TaxPackModel,
  state: TaxState,
  selfBilledInvoices: StatementSelfBilledSource[],
  loadReviewDocuments: () => Promise<ReviewDocument[] | null>,
): DownloadItem[] {
  const computation = model.computation;
  if (!computation) return [];
  const items: DownloadItem[] = [
    {
      key: "computation",
      label: "Tax computation",
      description: "Income, reliefs, and the tax payable or refund",
      filename: `tax-computation-${model.ya}.pdf`,
      render: () =>
        renderPdfDocumentBlob(
          getTaxComputationPdfDocument({
            ya: model.ya,
            form: model.form,
            taxpayerName: model.taxpayerName,
            employmentIncome: model.employmentIncome,
            businessProfit: computation.business_profit,
            otherIncome:
              computation.aggregate_income - model.employmentIncome - computation.business_profit,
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
          }),
        ),
    },
    {
      key: "field-map",
      label: "Field map",
      description: "Every MyTax field with the amount to enter",
      filename: `tax-field-map-${model.ya}.pdf`,
      render: () =>
        renderPdfDocumentBlob(
          getTaxFieldMapPdfDocument({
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
          }),
        ),
    },
    {
      key: "relief",
      label: "Relief schedule",
      description: "Each relief claimed against its limit",
      filename: `tax-relief-schedule-${model.ya}.pdf`,
      render: () =>
        renderPdfDocumentBlob(
          getTaxReliefSchedulePdfDocument({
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
          }),
        ),
    },
  ];

  if (model.showStatements && model.statements) {
    items.push({
      key: "statements",
      label: "Form B statements",
      description: "Profit and loss, balance sheet, and capital allowance",
      filename: `form-b-statements-${model.ya}.pdf`,
      render: async () => {
        const { model: statementsModel, review } = buildStatementsFiling({
          state,
          docs: await loadReviewDocuments(),
          selfBilledInvoices,
          ...currentReviewBusinesses(),
          statementBankBalance: statementBankBalanceAtYearEnd,
        });
        const data = statementsPdfDataFromModel(statementsModel, review);
        if (!data) throw new Error("Statements are not available");
        return renderPdfDocumentBlob(getTaxStatementsPdfDocument(data));
      },
    });
  }

  items.push({
    key: "evidence",
    label: "Evidence index",
    description: "Cover sheet and numbered list of receipts and files",
    filename: `tax-evidence-index-${model.ya}.pdf`,
    render: () =>
      renderPdfDocumentBlob(
        getTaxEvidenceIndexPdfDocument({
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
          ledgerLines: model.evidenceIndex.ledgerLines.map((line) => ({
            date: line.date,
            description: line.description,
            amount: line.amount,
            evidence: line.evidence,
          })),
        }),
      ),
  });

  const credits = model.pcbRebateZakat;
  if (credits) {
    items.push({
      key: "pcb",
      label: "PCB, rebate, and zakat",
      description: "Credits set against the tax charged",
      filename: `tax-pcb-rebate-zakat-${model.ya}.pdf`,
      render: () =>
        renderPdfDocumentBlob(
          getTaxPcbRebateZakatPdfDocument({
            ya: model.ya,
            form: model.form,
            taxpayerName: model.taxpayerName,
            pcb: credits.pcb,
            rebate: credits.rebate,
            zakat: credits.zakat,
            taxPayable: credits.tax_payable,
            taxRefund: credits.tax_refund,
          }),
        ),
    });
  }

  return items;
}

export function PackDownloads({
  model,
  state,
  selfBilledInvoices,
}: {
  model: TaxPackModel;
  state: TaxState;
  selfBilledInvoices: StatementSelfBilledSource[];
}) {
  const { user } = useAuth();
  const { orgId, settings } = useOrganization(user?.id);
  const { listDocuments } = useDocumentOps(orgId, settings);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState<PackZipProgress | null>(null);
  const canDownload = model.ready && model.computation != null;
  const loadReviewDocuments = () =>
    listDocuments()
      .then((rows) => (rows as DbDocument[]).map(toReviewDocument))
      .catch(() => null);
  const items = canDownload
    ? buildDownloads(model, state, selfBilledInvoices, loadReviewDocuments)
    : [];
  const evidenceCount = model.evidenceIndex.groups.reduce(
    (sum, group) => sum + group.files.length,
    0,
  );
  const zipping = downloading === "zip";

  const runDownload = async (item: DownloadItem) => {
    setDownloading(item.key);
    try {
      triggerBlobDownload(await item.render(), item.filename);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download failed");
    } finally {
      setDownloading(null);
    }
  };

  const downloadEverything = async () => {
    setDownloading("zip");
    setZipProgress({
      done: 0,
      total: packZipFileCount(items, model.evidenceIndex.groups),
    });
    try {
      const { zip, failed } = await buildPackZip({
        ya: model.ya,
        workingPapers: items,
        evidence: model.evidenceIndex.groups,
        fetchEvidence: fetchTaxUpload,
        onProgress: setZipProgress,
      });
      const blob = await zip.generateAsync({ type: "blob" });
      triggerBlobDownload(blob, `${packZipRoot(model.ya)}.zip`);
      if (failed.length > 0) {
        toast.warning(
          `Pack downloaded, but ${failed.length} file${failed.length === 1 ? "" : "s"} could not be added. See missing-files.txt in the zip.`,
        );
      } else {
        toast.success("Tax pack downloaded");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download failed");
    } finally {
      setDownloading(null);
      setZipProgress(null);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">Working papers</h2>
      <p className="mt-0.5 text-xs leading-5 text-slate-500">
        PDFs to keep with your records. {RETENTION_NOTE}
      </p>

      {!canDownload ? (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-500">
          Available once every pack requirement is in place.
        </p>
      ) : (
        <>
          <button
            type="button"
            disabled={downloading != null}
            onClick={() => void downloadEverything()}
            className="mt-3 flex w-full items-center gap-3 rounded-xl bg-brand px-3 py-3 text-left text-white shadow-sm transition-colors hover:bg-brand-dark disabled:cursor-wait disabled:opacity-80"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15 text-[10px] font-bold">
              ZIP
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">
                {zipping ? "Preparing pack…" : "Download everything"}
              </span>
              <span className="block text-xs leading-5 text-blue-100">
                {zipping && zipProgress
                  ? `${zipProgress.done} of ${zipProgress.total} files added`
                  : `${items.length} working papers and ${evidenceCount} evidence file${
                      evidenceCount === 1 ? "" : "s"
                    } in one zip`}
              </span>
            </span>
            <NavIcon
              name="pack"
              className={`h-4 w-4 shrink-0 ${zipping ? "animate-bounce" : ""}`}
            />
          </button>
          {zipping && zipProgress ? (
            <div
              role="progressbar"
              aria-label="Pack download progress"
              aria-valuemin={0}
              aria-valuemax={zipProgress.total}
              aria-valuenow={zipProgress.done}
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"
            >
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-200"
                style={{
                  width: `${zipProgress.total ? (zipProgress.done / zipProgress.total) * 100 : 100}%`,
                }}
              />
            </div>
          ) : null}

          <ul className="mt-3 divide-y divide-slate-100">
            {items.map((item) => {
              const busy = downloading === item.key;
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    disabled={downloading != null}
                    onClick={() => void runDownload(item)}
                    className="group flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-[10px] font-bold text-rose-600">
                      PDF
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-800">
                        {item.label}
                      </span>
                      <span className="block text-xs leading-5 text-slate-500">
                        {busy ? "Preparing…" : item.description}
                      </span>
                    </span>
                    <NavIcon
                      name="pack"
                      className={`h-4 w-4 shrink-0 ${
                        busy ? "animate-bounce text-brand" : "text-slate-400 group-hover:text-brand"
                      }`}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
