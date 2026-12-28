import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  YA2026_REBATE,
  YA2026_REBATE_CHARGEABLE_LIMIT,
  bracketHints,
  taxBrackets,
  taxFromChargeableIncome,
  type TaxBracket,
} from "@easy-invoice/tax";
import { formatRm } from "@/lib/taxDashboard";
import type { TaxSummary } from "@/lib/taxPack";
import {
  buildSummaryBreakdown,
  type BreakdownRow,
} from "@/lib/taxSummaryBreakdown";

function formatRate(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

function formatDifference(amount: number): string {
  if (amount === 0) return "no change";
  return amount > 0 ? `+${formatRm(amount)}` : formatRm(amount);
}

function cashEffect(netChange: number): string {
  const amount = Math.round(netChange * 100) / 100;
  if (amount === 0) return "Same as your figure";
  return amount > 0
    ? `Costs you ${formatRm(amount)} more than your figure`
    : `Saves you ${formatRm(-amount)} vs your figure`;
}

function bracketRange(bracket: TaxBracket): string {
  if (!Number.isFinite(bracket.upTo)) return `Above ${formatRm(bracket.from)}`;
  return `${formatRm(bracket.from === 0 ? 0 : bracket.from + 1)} – ${formatRm(bracket.upTo)}`;
}

function averageRate(tax: number, chargeable: number): string {
  if (chargeable <= 0) return "0%";
  return `${((tax / chargeable) * 100).toFixed(1)}%`;
}

function Tile({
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
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-xl font-bold ${valueClass}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

function BreakdownLine({
  row,
  forceOpen,
}: {
  row: BreakdownRow;
  forceOpen: boolean;
}) {
  const [open, setOpen] = useState(false);
  const expanded = open || forceOpen;
  const panelId = `breakdown-${row.key}`;
  return (
    <div className={row.total ? "border-t border-slate-200" : ""}>
      <div
        className={`flex items-baseline justify-between gap-4 py-1.5 text-sm ${
          row.total ? "font-semibold text-slate-900" : "text-slate-700"
        }`}
      >
        <span className="flex items-baseline gap-1.5">
          {row.label}
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={panelId}
            aria-label={`How ${row.label.toLowerCase()} is worked out`}
            title="How this is worked out"
            onClick={() => setOpen((value) => !value)}
            className={`inline-flex h-4 w-4 shrink-0 items-center justify-center self-center rounded-full border text-[10px] font-bold leading-none ${
              expanded
                ? "border-brand bg-brand text-white"
                : "border-slate-300 text-slate-500 hover:border-brand hover:text-brand"
            }`}
          >
            i
          </button>
        </span>
        <span>{formatRm(row.amount)}</span>
      </div>
      {expanded ? (
        <div
          id={panelId}
          className="mb-2 space-y-1 rounded-lg bg-blue-50 px-3 py-2 text-xs font-normal leading-5 text-slate-700"
        >
          {row.explanation.map((text, index) => (
            <p key={index}>{text}</p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function BracketTable({
  chargeableIncome,
  highlight,
}: {
  chargeableIncome: number;
  highlight: TaxBracket;
}) {
  const brackets = taxBrackets().filter(
    (bracket) => bracket.index <= highlight.index + 1,
  );
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-slate-500">
          <th className="py-1 font-medium">Chargeable income band</th>
          <th className="py-1 font-medium text-right">Rate</th>
          <th className="py-1 font-medium text-right">Your income here</th>
          <th className="py-1 font-medium text-right">Tax</th>
        </tr>
      </thead>
      <tbody>
        {brackets.map((bracket) => {
          const inBand = Math.max(
            Math.min(chargeableIncome, bracket.upTo) - bracket.from,
            0,
          );
          const current = bracket.index === highlight.index;
          return (
            <tr
              key={bracket.index}
              className={`border-t border-slate-100 ${
                current
                  ? "bg-brand/10 font-semibold text-slate-900"
                  : inBand > 0
                    ? "text-slate-700"
                    : "text-slate-400"
              }`}
            >
              <td className="py-1.5 pl-1">
                {bracketRange(bracket)}
                {current ? " ← you are here" : ""}
              </td>
              <td className="py-1.5 text-right">{formatRate(bracket.rate)}</td>
              <td className="py-1.5 text-right">{formatRm(inBand)}</td>
              <td className="py-1.5 pr-1 text-right">
                {formatRm(Math.round(inBand * bracket.rate * 100) / 100)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function TaxSummaryCard({
  summary,
}: {
  summary: TaxSummary;
}) {
  const { result } = summary;
  const [openAll, setOpenAll] = useState(false);
  const breakdown = useMemo(() => buildSummaryBreakdown(summary), [summary]);
  const totals = taxFromChargeableIncome({
    chargeable_income: result.chargeable_income,
    ...summary.credits,
  });
  const hints = bracketHints({
    chargeable_income: result.chargeable_income,
    ...summary.credits,
  });
  const refund = result.tax_refund > 0;

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-700">
            Your tax at a glance
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Based on the income, expenses, and reliefs recorded so far.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            summary.isEstimate
              ? "bg-amber-50 text-amber-800"
              : "bg-emerald-50 text-emerald-700"
          }`}
        >
          {summary.isEstimate ? "Estimate" : "Computed"}
        </span>
      </div>

      {summary.isEstimate ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          The YA file is not complete yet, so these figures may change. Finish
          the pack checklist below to confirm them.
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Tile
          label="Chargeable income"
          value={formatRm(result.chargeable_income)}
          hint={`Top band ${formatRate(hints.current.rate)}`}
        />
        <Tile
          label="Tax for the year"
          value={formatRm(totals.tax_after_credits)}
          hint={`Average ${averageRate(totals.tax_after_credits, result.chargeable_income)} of chargeable income`}
        />
        <Tile
          label={refund ? "Refund due" : "Balance to pay"}
          value={formatRm(refund ? result.tax_refund : result.tax_payable)}
          hint={
            result.pcb > 0
              ? `After ${formatRm(result.pcb)} PCB already deducted`
              : "No PCB recorded"
          }
          tone={refund ? "good" : result.tax_payable > 0 ? "warn" : "default"}
        />
      </div>

      <div>
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-slate-800">
            How the tax is worked out
          </p>
          <button
            type="button"
            onClick={() => setOpenAll((value) => !value)}
            className="text-xs font-medium text-brand hover:underline"
          >
            {openAll ? "Hide all explanations" : "Show all explanations"}
          </button>
        </div>
        <p className="mb-1 text-xs text-slate-500">
          Select ⓘ next to a line to see how that amount is worked out from
          your figures.
        </p>
        {breakdown.map((row) => (
          <BreakdownLine key={row.key} row={row} forceOpen={openAll} />
        ))}
      </div>

      <div>
        <p className="text-sm font-medium text-slate-800 mb-1">
          Where your income falls
        </p>
        <BracketTable
          chargeableIncome={result.chargeable_income}
          highlight={hints.current}
        />
        <p className="mt-2 text-xs text-slate-500">
          Each rate applies only to the slice of income inside its band, so
          moving down a band lowers tax on the top slice, not on all income.
        </p>
      </div>
    </section>
  );
}

function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[,\s]/g, "").replace(/^RM/i, "");
  if (cleaned === "") return null;
  const value = Number(cleaned);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function HintCard({
  tone,
  title,
  children,
}: {
  tone: "good" | "warn" | "info";
  title: string;
  children: ReactNode;
}) {
  const toneClass =
    tone === "good"
      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
      : tone === "warn"
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : "border-slate-200 bg-slate-50 text-slate-800";
  return (
    <div className={`rounded-lg border px-3 py-2 text-sm ${toneClass}`}>
      <p className="font-semibold">{title}</p>
      <div className="mt-0.5">{children}</div>
    </div>
  );
}

export function TaxRateSimulator({ summary }: { summary: TaxSummary }) {
  const actual = summary.result.chargeable_income;
  const [text, setText] = useState(String(actual));
  const amount = parseAmount(text);
  const sliderMax = Math.max(
    150000,
    Math.ceil((Math.max(actual, amount ?? 0) * 1.5) / 10000) * 10000,
  );

  const baseline = useMemo(
    () =>
      taxFromChargeableIncome({ chargeable_income: actual, ...summary.credits }),
    [actual, summary.credits],
  );
  const simulated = useMemo(
    () =>
      amount == null
        ? null
        : taxFromChargeableIncome({
            chargeable_income: amount,
            ...summary.credits,
          }),
    [amount, summary.credits],
  );
  const hints = useMemo(
    () =>
      amount == null
        ? null
        : bracketHints({ chargeable_income: amount, ...summary.credits }),
    [amount, summary.credits],
  );

  const setAmount = (value: number) => setText(String(Math.max(value, 0)));
  const changed = amount != null && amount !== actual;
  const simNet = simulated ? simulated.tax_payable - simulated.tax_refund : 0;
  const baseNet = baseline.tax_payable - baseline.tax_refund;
  const gainsRebate =
    hints?.lower != null &&
    amount != null &&
    amount > YA2026_REBATE_CHARGEABLE_LIMIT &&
    hints.lower.chargeable_income === YA2026_REBATE_CHARGEABLE_LIMIT;
  const losesRebate =
    hints?.higher != null &&
    hints.higher.chargeable_income === YA2026_REBATE_CHARGEABLE_LIMIT;

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-700">
          Tax rate simulator
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Try a different chargeable income to see the tax and how close you
          are to the next band. Rebate, zakat, dividend tax, and PCB stay as
          recorded. Nothing here changes your saved figures.
        </p>
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium text-slate-700" htmlFor="sim-chargeable">
          Chargeable income (RM)
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="sim-chargeable"
            type="text"
            inputMode="decimal"
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="w-44 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
          <button
            type="button"
            onClick={() => setAmount((amount ?? actual) - 1000)}
            className="text-sm border border-slate-200 bg-white px-2.5 py-1.5 rounded-lg hover:bg-slate-50"
          >
            −RM1,000
          </button>
          <button
            type="button"
            onClick={() => setAmount((amount ?? actual) + 1000)}
            className="text-sm border border-slate-200 bg-white px-2.5 py-1.5 rounded-lg hover:bg-slate-50"
          >
            +RM1,000
          </button>
          <button
            type="button"
            disabled={!changed && amount != null}
            onClick={() => setAmount(actual)}
            className="text-sm text-brand font-medium hover:underline disabled:opacity-50 disabled:no-underline"
          >
            Reset to my figure ({formatRm(actual)})
          </button>
        </div>
        <input
          type="range"
          aria-label="Chargeable income slider"
          min={0}
          max={sliderMax}
          step={1}
          value={Math.min(amount ?? actual, sliderMax)}
          onChange={(event) => setAmount(Number(event.target.value))}
          className="w-full accent-brand"
        />
      </div>

      {simulated == null || hints == null ? (
        <p className="text-sm text-amber-700">Enter an amount of 0 or more.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Tile
              label="Tax band"
              value={formatRate(hints.current.rate)}
              hint={bracketRange(hints.current)}
            />
            <Tile
              label="Tax for the year"
              value={formatRm(simulated.tax_after_credits)}
              hint={
                changed
                  ? `${formatDifference(
                      Math.round(
                        (simulated.tax_after_credits - baseline.tax_after_credits) * 100,
                      ) / 100,
                    )} vs your figure`
                  : `Average ${averageRate(simulated.tax_after_credits, simulated.chargeable_income)}`
              }
            />
            <Tile
              label={simulated.tax_refund > 0 ? "Refund due" : "Balance to pay"}
              value={formatRm(
                simulated.tax_refund > 0
                  ? simulated.tax_refund
                  : simulated.tax_payable,
              )}
              hint={changed ? cashEffect(simNet - baseNet) : "After PCB"}
              tone={simulated.tax_refund > 0 ? "good" : "default"}
            />
          </div>

          <div className="space-y-2">
            {hints.lower ? (
              <HintCard
                tone="good"
                title={`${formatRm(hints.lower.distance)} away from the ${formatRate(hints.lower.bracket.rate)} band`}
              >
                <p>
                  Bringing chargeable income down to{" "}
                  {formatRm(hints.lower.chargeable_income)} takes your top
                  slice out of the {formatRate(hints.current.rate)} band and
                  saves {formatRm(-hints.lower.tax_difference)} in tax
                  {gainsRebate
                    ? `, including the ${formatRm(YA2026_REBATE)} rebate for chargeable income of ${formatRm(YA2026_REBATE_CHARGEABLE_LIMIT)} or less`
                    : ""}
                  .
                </p>
                <button
                  type="button"
                  onClick={() => setAmount(hints.lower!.chargeable_income)}
                  className="mt-1 text-xs font-semibold underline"
                >
                  Try {formatRm(hints.lower.chargeable_income)}
                </button>
              </HintCard>
            ) : (
              <HintCard tone="good" title="Lowest band">
                <p>This chargeable income is taxed at 0%.</p>
              </HintCard>
            )}
            {hints.higher ? (
              <HintCard
                tone="warn"
                title={
                  hints.higher.distance > 0
                    ? `${formatRm(hints.higher.distance)} of room before the ${formatRate(hints.higher.bracket.rate)} band`
                    : `At the top of the ${formatRate(hints.current.rate)} band`
                }
              >
                <p>
                  {hints.higher.distance > 0
                    ? `Chargeable income can rise to ${formatRm(hints.higher.chargeable_income)} (adding ${formatRm(hints.higher.tax_difference)} tax) before each extra ringgit is taxed at ${formatRate(hints.higher.bracket.rate)}.`
                    : `Each extra ringgit of chargeable income is taxed at ${formatRate(hints.higher.bracket.rate)}.`}
                  {losesRebate
                    ? ` Going above ${formatRm(YA2026_REBATE_CHARGEABLE_LIMIT)} also loses the ${formatRm(YA2026_REBATE)} rebate.`
                    : ""}
                </p>
              </HintCard>
            ) : (
              <HintCard tone="info" title="Top band">
                <p>This is the highest rate; there is no band above it.</p>
              </HintCard>
            )}
            {summary.unusedReliefRoom > 0 && hints.lower ? (
              <HintCard tone="info" title="Ways to lower chargeable income">
                <p>
                  Some reliefs are not fully claimed yet. Each ringgit of
                  relief you are eligible for and can support with receipts
                  lowers chargeable income by one ringgit.{" "}
                  <Link to="/tax/wizard" className="font-semibold underline">
                    Review reliefs
                  </Link>
                </p>
              </HintCard>
            ) : null}
          </div>

          <div>
            <p className="text-sm font-medium text-slate-800 mb-1">
              Simulated band breakdown
            </p>
            <BracketTable
              chargeableIncome={simulated.chargeable_income}
              highlight={hints.current}
            />
          </div>
        </>
      )}
    </section>
  );
}
