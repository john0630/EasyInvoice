import { WizardField, WizardHelp, wizardInputClass } from "@/components/tax/TaxWizardUi";
import { formatRm } from "@/lib/taxDashboard";
import {
  computeHousingRelief,
  housingInterestCap,
  spaDateEligible,
} from "@/lib/taxHousingRelief";

export function TaxHousingReliefCard({
  firstHome,
  spaEligible,
  firstThreeYas,
  spaDate,
  propertyPrice,
  interestPaid,
  onFirstHome,
  onSpaDate,
  onSpaEligible,
  onFirstThreeYas,
  onPropertyPrice,
  onInterestPaid,
}: {
  firstHome: boolean;
  spaEligible: boolean;
  firstThreeYas: boolean;
  spaDate: string;
  propertyPrice: number;
  interestPaid: number;
  onFirstHome: (value: boolean) => void;
  onSpaDate: (value: string) => void;
  onSpaEligible: (value: boolean) => void;
  onFirstThreeYas: (value: boolean) => void;
  onPropertyPrice: (value: number) => void;
  onInterestPaid: (value: number) => void;
}) {
  const result = computeHousingRelief({
    firstHome,
    spaEligible,
    firstThreeYas,
    propertyPrice,
    interestPaid,
  });
  const previewCap = housingInterestCap(propertyPrice);

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 p-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-800">
          Housing loan interest calculator
        </h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          This relief can reduce tax if you paid interest on a qualifying first
          home. Use the SPA for the price and date, and the bank annual statement
          for interest paid in 2026.
        </p>
      </div>

      <WizardHelp title="Where to find the numbers">
        Property price is the purchase price on the Sale and Purchase Agreement,
        not the loan amount. Interest paid is the interest portion only, not the
        full monthly instalment. The bank year-end statement usually splits
        principal and interest.
      </WizardHelp>

      <div className="grid gap-3 sm:grid-cols-2">
        <WizardField
          label="Home purchase price (MYR)"
          hint="From the SPA. Up to RM500,000: cap RM7,000. RM500,001 to RM750,000: cap RM5,000."
        >
          <input
            type="number"
            min={0}
            step={0.01}
            className={wizardInputClass}
            value={propertyPrice || ""}
            onChange={(e) => onPropertyPrice(Number(e.target.value) || 0)}
          />
        </WizardField>
        <WizardField
          label="Loan interest paid in 2026 (MYR)"
          hint="Interest only. Do not include the principal repayment."
        >
          <input
            type="number"
            min={0}
            step={0.01}
            className={wizardInputClass}
            value={interestPaid || ""}
            onChange={(e) => onInterestPaid(Number(e.target.value) || 0)}
          />
        </WizardField>
      </div>

      <WizardField
        label="SPA date"
        hint="The agreement date must be from 1 January 2025 to 31 December 2027."
        optional
      >
        <input
          type="date"
          className={wizardInputClass}
          value={spaDate}
          onChange={(e) => {
            const value = e.target.value;
            onSpaDate(value);
            onSpaEligible(spaDateEligible(value));
          }}
        />
      </WizardField>

      <div className="space-y-2">
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="mt-1"
            checked={firstHome}
            onChange={(e) => onFirstHome(e.target.checked)}
          />
          <span>
            This is my first residential home
            <span className="mt-0.5 block text-xs text-slate-500">
              Tick only if you have not owned another home before this purchase.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="mt-1"
            checked={spaEligible}
            onChange={(e) => onSpaEligible(e.target.checked)}
          />
          SPA date is from 1 January 2025 to 31 December 2027
        </label>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="mt-1"
            checked={firstThreeYas}
            onChange={(e) => onFirstThreeYas(e.target.checked)}
          />
          <span>
            YA 2026 is one of the first 3 consecutive years of assessment
            <span className="mt-0.5 block text-xs text-slate-500">
              Count from the year the SPA was signed. For a 2025 SPA, YA 2026 is
              the second year.
            </span>
          </span>
        </label>
      </div>

      <div
        className={`rounded-xl px-4 py-3 text-sm ${
          result.claimed > 0
            ? "border border-emerald-100 bg-emerald-50 text-emerald-900"
            : "border border-slate-200 bg-slate-50 text-slate-700"
        }`}
      >
        <p className="font-semibold">
          Claimable housing interest: {formatRm(result.claimed)}
        </p>
        <p className="mt-1 text-xs leading-5">
          Cap for this price: {formatRm(previewCap)}. Interest entered:{" "}
          {formatRm(interestPaid)}.
          {result.unusedInterest > 0
            ? ` ${formatRm(result.unusedInterest)} cannot be claimed because of the cap or eligibility.`
            : ""}
        </p>
        {result.blockers.length > 0 ? (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
            {result.blockers.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
