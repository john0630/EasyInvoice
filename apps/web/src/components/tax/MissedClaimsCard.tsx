import { Link } from "react-router-dom";
import type { MissedClaimTarget, MissedClaimsResult } from "@easy-invoice/tax";
import { formatRm } from "@/lib/taxDashboard";

const TARGET_HREF: Record<MissedClaimTarget, string> = {
  assets: "/tax/assets",
  usage_profiles: "/tax/assets?tab=profiles",
  ledger: "/tax/ledger",
  wizard: "/tax/wizard",
};

export function MissedClaimsCard({ result }: { result: MissedClaimsResult }) {
  if (result.findings.length === 0) return null;
  const findings = [...result.findings].sort(
    (a, b) =>
      Number(b.severity === "blocking") - Number(a.severity === "blocking") ||
      b.estimated_tax_effect - a.estimated_tax_effect,
  );
  return (
    <section className="rounded-2xl border border-amber-200 bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">
        {result.estimated_total > 0
          ? `Possible money left on the table: about ${formatRm(result.estimated_total)}`
          : "Checks to protect your claim"}
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        {result.estimated_total > 0
          ? "Estimated tax you could save by fixing the items below, at your current tax rate. "
          : ""}
        Items marked "Must fix" stop the MyTax pack until they are sorted.
      </p>
      <ul className="mt-4 space-y-2">
        {findings.map((finding) => (
          <li
            key={finding.id}
            className={`rounded-xl border px-3 py-3 ${
              finding.severity === "blocking"
                ? "border-amber-200 bg-amber-50"
                : "border-slate-200"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-sm text-slate-800">
                <span
                  className={`mr-2 rounded px-1.5 py-0.5 text-xs font-semibold ${
                    finding.severity === "blocking"
                      ? "bg-amber-200 text-amber-900"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {finding.severity === "blocking" ? "Must fix" : "Check"}
                </span>
                {finding.message}
              </p>
              <Link
                to={TARGET_HREF[finding.target]}
                className="shrink-0 text-sm font-medium text-brand"
              >
                Fix this
              </Link>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {finding.fix}
              {finding.estimated_tax_effect > 0
                ? ` About ${formatRm(finding.estimated_tax_effect)} less tax.`
                : ""}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
