import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { downloadTaxStatementsPdf } from "@/lib/downloadPdf";
import { formatRm } from "@/lib/taxDashboard";
import { buildStatementsPage } from "@/lib/taxStatements";
import { loadTaxState } from "@/lib/taxStorage";

function StatementRow({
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

export function TaxStatementsPage() {
  const model = useMemo(() => buildStatementsPage(loadTaxState()), []);
  const [downloading, setDownloading] = useState(false);

  if (!model.applies || !model.statements) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold mb-3">Statements</h1>
        <p className="text-slate-700 mb-6">Statements apply to Form B only.</p>
        <Link to="/" className="text-brand font-medium hover:underline">
          Home
        </Link>
      </div>
    );
  }

  const statements = model.statements;
  const { profit_and_loss, balance_sheet, capital_account } = statements;

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadTaxStatementsPdf(
        {
          ya: model.ya,
          taxpayerName: model.taxpayerName,
          currency: "MYR",
          profit_and_loss,
          balance_sheet,
          capital_account,
          expenseCategories: model.expenseCategories,
        },
        `form-b-statements-${model.ya}.pdf`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Form B statements</h1>
          <p className="text-slate-500 text-sm mt-1">
            YA {model.ya} · Currency MYR
            {model.taxpayerName ? ` · ${model.taxpayerName}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={downloading}
          className="bg-brand text-white px-4 py-2 rounded-lg font-semibold text-sm hover:bg-brand-dark disabled:opacity-60"
        >
          {downloading ? "Downloading…" : "Download statements PDF"}
        </button>
      </div>

      <section className="bg-white rounded-xl border border-slate-200 p-4">
        <h2 className="text-sm font-semibold text-slate-700 mb-2">
          Profit and loss
        </h2>
        <StatementRow
          label="Business income"
          value={formatRm(profit_and_loss.business_income)}
        />
        {model.expenseCategories.map((row) => (
          <StatementRow
            key={row.category}
            label={row.category}
            value={formatRm(row.amount)}
          />
        ))}
        <StatementRow
          label="Allowable expenses"
          value={formatRm(profit_and_loss.business_expenses)}
        />
        <StatementRow
          label="Capital allowance"
          value={formatRm(profit_and_loss.capital_allowance)}
        />
        <StatementRow
          label="Net profit"
          value={formatRm(profit_and_loss.net_profit)}
          bold
        />
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-4">
        <h2 className="text-sm font-semibold text-slate-700 mb-2">
          Balance sheet
        </h2>
        <StatementRow label="Cash" value={formatRm(balance_sheet.cash)} />
        <StatementRow
          label="Receivables"
          value={formatRm(balance_sheet.receivables)}
        />
        <StatementRow label="Assets" value={formatRm(balance_sheet.assets)} />
        <StatementRow
          label="Payables"
          value={formatRm(balance_sheet.payables)}
        />
        <StatementRow
          label="Capital"
          value={formatRm(balance_sheet.capital)}
          bold
        />
        {balance_sheet.balanced ? (
          <p className="mt-3 text-sm text-emerald-700">Balance sheet balances.</p>
        ) : (
          <p className="mt-3 text-sm text-amber-700">
            Balance sheet difference: {formatRm(balance_sheet.difference)}
          </p>
        )}
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-4">
        <h2 className="text-sm font-semibold text-slate-700 mb-2">
          Capital account
        </h2>
        <StatementRow
          label="Opening capital"
          value={formatRm(capital_account.opening_capital)}
        />
        <StatementRow
          label="Profit"
          value={formatRm(capital_account.net_profit)}
        />
        <StatementRow
          label="Drawings"
          value={formatRm(capital_account.drawings)}
        />
        <StatementRow
          label="Closing capital"
          value={formatRm(capital_account.closing_capital)}
          bold
        />
      </section>
    </div>
  );
}
