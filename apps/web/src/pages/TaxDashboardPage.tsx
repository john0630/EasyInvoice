import { useMemo } from "react";
import { Link } from "react-router-dom";
import { buildDashboard, formatRm } from "@/lib/taxDashboard";
import { loadTaxState } from "@/lib/taxStorage";

const SHORTCUTS = [
  { to: "/tax/wizard", label: "Wizard" },
  { to: "/tax/vault", label: "Vault" },
  { to: "/tax/ledger", label: "Ledger" },
  { to: "/tax/statements", label: "Statements" },
  { to: "/tax/pack", label: "Pack" },
] as const;

function Figure({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

export function TaxDashboardPage() {
  const model = useMemo(() => buildDashboard(loadTaxState()), []);

  if (!model.hasProfile) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold mb-3">Tax dashboard</h1>
        <p className="text-slate-500 mb-8">
          Start the YA {model.ya} wizard to set up your taxpayer profile and
          income figures.
        </p>
        <Link
          to="/tax/wizard"
          className="inline-flex bg-brand text-white px-5 py-2.5 rounded-lg font-semibold text-sm hover:bg-brand-dark"
        >
          Start tax wizard
        </Link>
      </div>
    );
  }

  const taxLabel =
    model.computation == null
      ? "—"
      : model.computation.tax_refund > 0
        ? `Refund ${formatRm(model.computation.tax_refund)}`
        : `Payable ${formatRm(model.computation.tax_payable)}`;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Tax dashboard</h1>
          <p className="text-slate-500 text-sm mt-1">
            YA {model.ya} · Form {model.form} · Status {model.status}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {SHORTCUTS.filter(
            (item) => item.to !== "/tax/statements" || model.showStatementsNav,
          ).map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="text-sm border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>

      <section>
        <h2 className="text-sm font-semibold text-slate-700 mb-3">Income</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Figure
            label="Total income"
            value={formatRm(model.totalIncome)}
            hint={`Employment ${formatRm(model.employmentIncome)} · Business ${formatRm(model.businessIncome)} · Other ${formatRm(model.otherIncome)}`}
          />
          <Figure
            label="Employment"
            value={formatRm(model.employmentIncome)}
          />
          <Figure label="Business" value={formatRm(model.businessIncome)} />
          <Figure label="Other" value={formatRm(model.otherIncome)} />
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-slate-700 mb-3">
          Expenses and tax
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Figure
            label="Total business expenses"
            value={formatRm(model.businessExpenses)}
          />
          <Figure
            label="Taxable income"
            value={formatRm(model.taxableIncome)}
          />
          <Figure
            label="Exempt / non-taxable"
            value={formatRm(model.exemptIncome)}
          />
          <Figure
            label="Personal / non-claimable"
            value={formatRm(model.personalSpending)}
          />
          <Figure
            label="Chargeable income"
            value={
              model.computation
                ? formatRm(model.computation.chargeable_income)
                : "—"
            }
          />
          <Figure label="Tax payable or refund" value={taxLabel} />
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-slate-700 mb-3">
          Relief claimed vs cap
        </h2>
        <p className="text-sm text-slate-500 mb-3">
          Total relief {formatRm(model.reliefTotal)}
        </p>
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
          {model.reliefs.map((row) => (
            <div key={row.key} className="px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-slate-800">{row.label}</p>
                <p className="text-sm text-slate-600">
                  {formatRm(row.claimed)} of {formatRm(row.cap)} ·{" "}
                  {formatRm(row.remaining)} remaining
                </p>
              </div>
              {row.prompt ? (
                <p className="mt-1 text-xs text-slate-500">{row.prompt}</p>
              ) : row.key === "individual" ? (
                <p className="mt-1 text-xs text-slate-500">
                  Automatic individual relief needs no receipt.
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-slate-700 mb-3">Gaps</h2>
        {model.gaps.missing.length === 0 && model.gaps.warnings.length === 0 ? (
          <p className="text-sm text-emerald-700">No blocking gaps.</p>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            {model.gaps.missing.length > 0 && (
              <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
                {model.gaps.missing.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {model.gaps.warnings.length > 0 && (
              <div>
                <p className="text-sm font-medium text-slate-700 mb-1">
                  Warnings
                </p>
                <ul className="list-disc pl-5 text-sm text-slate-500 space-y-1">
                  {model.gaps.warnings.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
