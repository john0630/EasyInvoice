import { useState } from "react";
import { toast } from "sonner";
import {
  downloadTaxComputationPdf,
  downloadTaxEvidenceIndexPdf,
  downloadTaxFieldMapPdf,
  downloadTaxPcbRebateZakatPdf,
  downloadTaxReliefSchedulePdf,
  downloadTaxStatementsPdf,
} from "@/lib/downloadPdf";
import { NavIcon } from "@/components/nav/NavIcon";
import { RETENTION_NOTE, type TaxPackModel } from "@/lib/taxPack";
import {
  buildStatementsPage,
  statementsPdfDataFromModel,
  type StatementSelfBilledSource,
} from "@/lib/taxStatements";
import type { TaxState } from "@/lib/taxStorage";

type DownloadItem = {
  key: string;
  label: string;
  description: string;
  run: () => Promise<void>;
};

function buildDownloads(
  model: TaxPackModel,
  state: TaxState,
  selfBilledInvoices: StatementSelfBilledSource[],
): DownloadItem[] {
  const computation = model.computation;
  if (!computation) return [];
  const items: DownloadItem[] = [
    {
      key: "computation",
      label: "Tax computation",
      description: "Income, reliefs, and the tax payable or refund",
      run: () =>
        downloadTaxComputationPdf(
          {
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
          },
          `tax-computation-${model.ya}.pdf`,
        ),
    },
    {
      key: "field-map",
      label: "Field map",
      description: "Every MyTax field with the amount to enter",
      run: () =>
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
    },
    {
      key: "relief",
      label: "Relief schedule",
      description: "Each relief claimed against its limit",
      run: () =>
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
    },
  ];

  if (model.showStatements && model.statements) {
    items.push({
      key: "statements",
      label: "Form B statements",
      description: "Profit and loss, balance sheet, and capital allowance",
      run: async () => {
        const data = statementsPdfDataFromModel(
          buildStatementsPage(state, { selfBilledInvoices }),
        );
        if (!data) throw new Error("Statements are not available");
        await downloadTaxStatementsPdf(data, `form-b-statements-${model.ya}.pdf`);
      },
    });
  }

  items.push({
    key: "evidence",
    label: "Evidence index",
    description: "Cover sheet and numbered list of receipts and files",
    run: () =>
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
          ledgerLines: model.evidenceIndex.ledgerLines.map((line) => ({
            date: line.date,
            description: line.description,
            amount: line.amount,
            evidence: line.evidence,
          })),
        },
        `tax-evidence-index-${model.ya}.pdf`,
      ),
  });

  const credits = model.pcbRebateZakat;
  if (credits) {
    items.push({
      key: "pcb",
      label: "PCB, rebate, and zakat",
      description: "Credits set against the tax charged",
      run: () =>
        downloadTaxPcbRebateZakatPdf(
          {
            ya: model.ya,
            form: model.form,
            taxpayerName: model.taxpayerName,
            pcb: credits.pcb,
            rebate: credits.rebate,
            zakat: credits.zakat,
            taxPayable: credits.tax_payable,
            taxRefund: credits.tax_refund,
          },
          `tax-pcb-rebate-zakat-${model.ya}.pdf`,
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
  const [downloading, setDownloading] = useState<string | null>(null);
  const canDownload = model.ready && model.computation != null;
  const items = canDownload ? buildDownloads(model, state, selfBilledInvoices) : [];

  const runDownload = async (item: DownloadItem) => {
    setDownloading(item.key);
    try {
      await item.run();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download failed");
    } finally {
      setDownloading(null);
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
                    <span className="block text-sm font-medium text-slate-800">{item.label}</span>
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
      )}
    </section>
  );
}
