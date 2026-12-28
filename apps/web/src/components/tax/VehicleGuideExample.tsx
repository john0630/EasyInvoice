import { useMemo } from "react";
import { formatRm } from "@/lib/taxDashboard";
import { vehicleGuideExample } from "@/lib/taxVehicleGuide";

export function VehicleGuideExample() {
  const e = useMemo(() => vehicleGuideExample(), []);
  return (
    <details className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
      <summary className="cursor-pointer font-semibold text-slate-800">
        Worked example: a {formatRm(e.cost)} car on hire purchase, {e.businessPct}% business use
      </summary>
      <div className="mt-3 space-y-3 leading-6">
        <p>
          You buy a new car in your own name for {formatRm(e.cost)} in January. You pay a{" "}
          {formatRm(e.deposit)} deposit and {e.instalmentsPaid} monthly instalments of{" "}
          {formatRm(e.instalment)} this year. Your trip log shows {e.businessPct}% of the
          kilometres were for the business.
        </p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            <strong>The car itself is not an expense.</strong> It goes in the asset register. For
            tax, a new car costing up to RM150,000 is capped at {formatRm(e.capBase)}, so only
            that share of what you pay counts.
          </li>
          <li>
            <strong>Capital allowance.</strong> On hire purchase you claim as you pay: the deposit
            plus the loan part of each instalment, scaled to the cap, is {formatRm(e.qualifyingCost)}{" "}
            this year. The initial allowance ({formatRm(e.initialAllowance)}) plus the annual
            allowance ({formatRm(e.annualAllowance)}), at {e.businessPct}% business use, gives{" "}
            <strong>{formatRm(e.capitalAllowance)}</strong>. The rest is claimed in later years as
            you keep paying.
          </li>
          <li>
            <strong>Interest.</strong> Part of each instalment is interest:{" "}
            {formatRm(e.interest)} this year. The business share, {formatRm(e.interestBusiness)}, is
            an expense. The private share, {formatRm(e.interestPrivate)}, goes to drawings.
          </li>
          <li>
            <strong>Running costs.</strong> Petrol, toll, servicing, road tax, and insurance of{" "}
            {formatRm(e.runningCosts)} split the same way: {formatRm(e.runningBusiness)} is
            claimed and {formatRm(e.runningPrivate)} goes to drawings.
          </li>
          <li>
            <strong>In the accounts</strong>, the car loses value by depreciation of{" "}
            {formatRm(e.depreciation)} a year over 5 years, and the balance sheet shows{" "}
            {formatRm(e.liability)} still owed to the finance company. Depreciation is added back
            in the tax computation, because capital allowance replaces it.
          </li>
          <li>
            <strong>Result:</strong> {formatRm(e.totalDeduction)} less taxable profit this year.
            Leaving the car out of the register would lose the capital allowance and interest,{" "}
            {formatRm(e.capitalAllowance + e.interestBusiness)}, this year alone.
          </li>
        </ol>
        <p className="text-xs text-slate-500">
          If the car is in your spouse's name or a Sdn Bhd's name, your business cannot claim it.
          If you are an employee using your own car, see the employment step instead: petrol for
          getting to work is never claimable.
        </p>
      </div>
    </details>
  );
}
