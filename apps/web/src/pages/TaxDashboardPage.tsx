import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { MissedClaimsCard } from "@/components/tax/MissedClaimsCard";
import { buildDashboard, formatRm } from "@/lib/taxDashboard";
import {
  dashboardStatusLabel,
  filingChecklist,
  filingProgress,
  incomeShare,
  reliefShare,
  taxOutcomeLabel,
} from "@/lib/taxDashboardView";
import { loadTaxState, TAX_STATE_EVENT } from "@/lib/taxStorage";
import { friendlyGapLabel, targetForGap } from "@/lib/taxWizardGuide";

function formatSignedRm(amount: number): string {
  if (amount < 0) return `-${formatRm(Math.abs(amount))}`;
  return formatRm(amount);
}

const SHORTCUTS = [
  { to: "/tax/wizard", label: "Continue wizard", hint: "Update figures" },
  { to: "/tax/ledger", label: "Ledger", hint: "Income and expenses" },
  { to: "/tax/vault", label: "Vault", hint: "Receipts and evidence" },
  { to: "/tax/assets", label: "Assets", hint: "Car, laptop, equipment" },
  { to: "/tax/statements", label: "Statements", hint: "Form B books" },
  { to: "/tax/pack", label: "MyTax pack", hint: "Figures to copy" },
] as const;

function KpiCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "good" | "warn";
}) {
  const valueClass =
    tone === "good"
      ? "text-emerald-700"
      : tone === "warn"
        ? "text-amber-700"
        : "text-slate-900";
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className={`mt-2 text-2xl font-semibold ${valueClass}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs leading-5 text-slate-500">{hint}</p> : null}
    </div>
  );
}

function ShareBar({
  label,
  amount,
  total,
  color,
}: {
  label: string;
  amount: number;
  total: number;
  color: string;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
        <span className="text-slate-600">{label}</span>
        <span className="font-medium text-slate-800">{formatRm(amount)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${incomeShare(amount, total)}%` }}
        />
      </div>
    </div>
  );
}

export function TaxDashboardPage() {
  const [state, setState] = useState(loadTaxState);

  useEffect(() => {
    const refresh = () => setState(loadTaxState());
    window.addEventListener(TAX_STATE_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(TAX_STATE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const model = useMemo(() => buildDashboard(state), [state]);
  const [showUnusedReliefs, setShowUnusedReliefs] = useState(false);

  if (!model.hasProfile) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">
          YA {model.ya} tax monitor
        </p>
        <h1 className="mt-2 text-2xl font-bold">See income, expenses, and tax progress in one place</h1>
        <p className="mt-3 text-sm leading-6 text-slate-500">
          Start the wizard to add your taxpayer profile. After that, this dashboard
          tracks salary, business results, reliefs, and whether the MyTax pack is ready.
        </p>
        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          {[
            ["Income", "Salary, business, and other income for the year."],
            ["Expenses", "Business costs and personal spending that does not reduce tax."],
            ["Tax progress", "Estimated payable or refund, plus what is still missing."],
          ].map(([title, body]) => (
            <div key={title} className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-sm font-semibold text-slate-800">{title}</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">{body}</p>
            </div>
          ))}
        </div>
        <Link
          to="/tax/wizard"
          className="mt-8 inline-flex rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          Start tax wizard
        </Link>
      </div>
    );
  }

  const progress = filingProgress(model);
  const checks = filingChecklist(model);
  const businessResult = model.businessIncome - model.businessExpenses;
  const claimedReliefs = model.reliefs.filter((row) => row.claimed > 0);
  const unusedReliefs = model.reliefs.filter((row) => row.claimed <= 0);
  const taxValue =
    model.computation == null
      ? "—"
      : model.computation.tax_refund > 0
        ? formatRm(model.computation.tax_refund)
        : formatRm(model.computation.tax_payable);
  const taxTone =
    model.computation == null
      ? "warn"
      : model.computation.tax_refund > 0
        ? "good"
        : "default";
  const taxpayerName = state.profile?.full_name?.trim();

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">
            YA {model.ya} tax monitor
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {taxpayerName ? `${taxpayerName}'s tax dashboard` : "Tax dashboard"}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
            Monitor income, expenses, and filing progress for Form {model.form}.
            This page does not submit the return.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            Form {model.form}
          </span>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              model.status === "pack_ready"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-amber-50 text-amber-800"
            }`}
          >
            {dashboardStatusLabel(model.status)}
          </span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total income"
          value={formatRm(model.totalIncome)}
          hint={`Salary ${formatRm(model.employmentIncome)} · Business ${formatRm(model.businessIncome)} · Other ${formatRm(model.otherIncome)}`}
        />
        <KpiCard
          label={model.form === "B" ? "Business expenses" : "Personal spending"}
          value={formatRm(
            model.form === "B" ? model.businessExpenses : model.personalSpending,
          )}
          hint={
            model.form === "B"
              ? `Business result ${formatSignedRm(businessResult)}`
              : "Spending that does not reduce tax"
          }
          tone={model.form === "B" && businessResult < 0 ? "warn" : "default"}
        />
        <KpiCard
          label={taxOutcomeLabel(model)}
          value={taxValue}
          hint={
            model.computation
              ? `Chargeable income ${formatRm(model.computation.chargeable_income)}`
              : "Finish the missing income figures to estimate tax"
          }
          tone={taxTone}
        />
        <KpiCard
          label="Filing progress"
          value={`${progress.percent}%`}
          hint={`${progress.done} of ${progress.total} checks complete`}
          tone={progress.percent === 100 ? "good" : "default"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Income mix</h2>
              <p className="mt-1 text-sm text-slate-500">
                Where this year's money came from.
              </p>
            </div>
            <Link to="/tax/wizard" className="text-sm font-medium text-brand">
              Update income
            </Link>
          </div>
          {model.totalIncome <= 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
              No income recorded yet. Add salary, business, or other income in the wizard.
            </p>
          ) : (
            <div className="space-y-4">
              <ShareBar
                label="Employment"
                amount={model.employmentIncome}
                total={model.totalIncome}
                color="bg-brand"
              />
              <ShareBar
                label="Business"
                amount={model.businessIncome}
                total={model.totalIncome}
                color="bg-sky-400"
              />
              <ShareBar
                label="Other"
                amount={model.otherIncome}
                total={model.totalIncome}
                color="bg-slate-400"
              />
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Expenses and tax
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Costs that change profit, and the current tax estimate.
              </p>
            </div>
            <Link to="/tax/ledger" className="text-sm font-medium text-brand">
              Open ledger
            </Link>
          </div>
          <dl className="space-y-3 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-600">Business expenses</dt>
              <dd className="font-medium">{formatRm(model.businessExpenses)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-600">Business result</dt>
              <dd className={`font-medium ${businessResult < 0 ? "text-amber-700" : ""}`}>
                {formatSignedRm(businessResult)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-600">Taxable income</dt>
              <dd className="font-medium">{formatRm(model.taxableIncome)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-600">Exempt / non-taxable</dt>
              <dd className="font-medium">{formatRm(model.exemptIncome)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-600">Personal / non-claimable</dt>
              <dd className="font-medium">{formatRm(model.personalSpending)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-600">Relief claimed</dt>
              <dd className="font-medium">{formatRm(model.reliefTotal)}</dd>
            </div>
            {model.computation ? (
              <>
                <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 pt-3">
                  <dt className="text-slate-600">PCB already paid</dt>
                  <dd className="font-medium">{formatRm(model.computation.pcb)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-600">Tax payable</dt>
                  <dd className="font-medium">
                    {formatRm(model.computation.tax_payable)}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-600">Refund</dt>
                  <dd className="font-medium text-emerald-700">
                    {formatRm(model.computation.tax_refund)}
                  </dd>
                </div>
              </>
            ) : (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Tax cannot be estimated yet. Close the filing gaps below first.
              </p>
            )}
          </dl>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Taxation progress
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {progress.done} of {progress.total} filing checks are complete.
            </p>
          </div>
          <Link
            to={progress.percent === 100 ? "/tax/pack" : "/tax/wizard"}
            className="rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white"
          >
            {progress.percent === 100 ? "Open MyTax pack" : "Continue wizard"}
          </Link>
        </div>
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-brand"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
        <ol className="grid gap-2 sm:grid-cols-2">
          {checks.map((item) => (
            <li key={item.id}>
              <Link
                to={item.href}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 px-3 py-3 hover:bg-slate-50"
              >
                <span>
                  <span className="block text-sm font-medium text-slate-800">
                    {item.label}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {item.detail}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-xs font-semibold ${
                    item.done ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {item.done ? "Done" : "Open"}
                </span>
              </Link>
            </li>
          ))}
        </ol>

        {model.gaps.missing.length > 0 || model.gaps.warnings.length > 0 ? (
          <div className="mt-5 space-y-3">
            {model.gaps.missing.length > 0 ? (
              <div>
                <p className="mb-2 text-sm font-medium text-slate-800">
                  Still needed
                </p>
                <ul className="space-y-2">
                  {model.gaps.missing.map((item) => {
                    const target = targetForGap(item);
                    const href =
                      target?.kind === "vault"
                        ? "/tax/vault"
                        : target?.kind === "ledger" ||
                            item ===
                              "Business income or zero-business confirmation"
                          ? "/tax/ledger"
                          : "/tax/wizard";
                    return (
                      <li
                        key={item}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2"
                      >
                        <span className="text-sm text-slate-700">
                          {friendlyGapLabel(item)}
                        </span>
                        <Link to={href} className="text-sm font-medium text-brand">
                          Fix this
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {model.gaps.warnings.length > 0 ? (
              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">
                  Helpful checks
                </p>
                <ul className="space-y-2">
                  {model.gaps.warnings.map((item) => (
                    <li
                      key={item}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600"
                    >
                      {friendlyGapLabel(item)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : model.missedClaims.blocking === 0 ? (
          <p className="mt-4 text-sm text-emerald-700">
            No blocking gaps. You can prepare the MyTax pack.
          </p>
        ) : null}
      </section>

      <MissedClaimsCard result={model.missedClaims} />

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Relief claimed vs cap
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Total relief {formatRm(model.reliefTotal)}. Unused room is only useful
              if you actually spent the money.
            </p>
          </div>
          <Link to="/tax/wizard" className="text-sm font-medium text-brand">
            Update reliefs
          </Link>
        </div>
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {claimedReliefs.map((row) => (
            <div key={row.key} className="px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-slate-800">{row.label}</p>
                <p className="text-sm text-slate-600">
                  {formatRm(row.claimed)} of {formatRm(row.cap)}
                </p>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${reliefShare(row.claimed, row.cap)}%` }}
                />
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
        {unusedReliefs.length > 0 ? (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setShowUnusedReliefs((current) => !current)}
              className="text-sm font-medium text-brand"
            >
              {showUnusedReliefs
                ? "Hide unused relief room"
                : `Show ${unusedReliefs.length} unused reliefs`}
            </button>
            {showUnusedReliefs ? (
              <div className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {unusedReliefs.map((row) => (
                  <div key={row.key} className="px-4 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-medium text-slate-800">{row.label}</p>
                      <p className="text-sm text-slate-600">
                        {formatRm(row.remaining)} remaining of {formatRm(row.cap)}
                      </p>
                    </div>
                    {row.prompt ? (
                      <p className="mt-1 text-xs text-slate-500">{row.prompt}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <section>
        <h2 className="mb-3 text-base font-semibold text-slate-900">Go to</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SHORTCUTS.filter(
            (item) =>
              (item.to !== "/tax/statements" && item.to !== "/tax/assets") ||
              model.showStatementsNav,
          ).map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-3 hover:bg-slate-50"
            >
              <p className="text-sm font-semibold text-brand">{item.label}</p>
              <p className="mt-1 text-xs text-slate-500">{item.hint}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
