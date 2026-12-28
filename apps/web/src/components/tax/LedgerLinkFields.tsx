import { Link } from "react-router-dom";
import {
  autoUsageProfile,
  lineNeedsUsageProfile,
  type NonDeductibleReason,
  type TaxAsset,
  type UsageProfile,
} from "@easy-invoice/tax";
import { NON_DEDUCTIBLE_LABELS } from "@/lib/taxAssetLabels";
import type { ManualLedgerInput } from "@/lib/taxLedgerPage";

const BUSINESS_ONLY = "__business_only";

export function LedgerLinkFields({
  form,
  onChange,
  profiles,
  assets,
  inputClass,
}: {
  form: ManualLedgerInput;
  onChange: (patch: Partial<ManualLedgerInput>) => void;
  profiles: UsageProfile[];
  assets: TaxAsset[];
  inputClass: string;
}) {
  if (form.kind === "hp_instalment") {
    const financed = assets.filter((asset) => asset.financing.type !== "cash");
    return (
      <label className="block text-sm">
        <span className="mb-1 block text-slate-600">Asset this instalment pays for</span>
        <select
          className={inputClass}
          value={form.asset_id ?? ""}
          onChange={(event) => onChange({ asset_id: event.target.value })}
          required
        >
          <option value="">Choose an asset on hire purchase or loan</option>
          {financed.map((asset) => (
            <option key={asset.id} value={asset.id}>
              {asset.name}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-slate-500">
          Enter the full monthly amount paid. The app splits it into interest (a
          business expense) and principal (paying off the loan).{" "}
          {financed.length === 0 ? (
            <Link to="/tax/assets" className="text-brand">
              Add the financed asset first.
            </Link>
          ) : null}
        </span>
      </label>
    );
  }
  if (form.kind !== "business_expense") return null;

  const line = { kind: form.kind, expense_head: form.expense_head ?? "" };
  const auto = autoUsageProfile(line, profiles);
  const mixedHead = lineNeedsUsageProfile(line);
  const businessOnly = !form.usage_profile_id && form.business_pct_override === "100";
  const value = businessOnly ? BUSINESS_ONLY : form.usage_profile_id ?? "";

  return (
    <>
      {profiles.length > 0 || mixedHead ? (
        <label className="block text-sm">
          <span className="mb-1 block text-slate-600">Also used privately?</span>
          <select
            className={inputClass}
            value={value}
            onChange={(event) => {
              const next = event.target.value;
              if (next === BUSINESS_ONLY) {
                onChange({ usage_profile_id: "", business_pct_override: "100" });
              } else {
                onChange({
                  usage_profile_id: next,
                  business_pct_override: form.business_pct_override === "100" ? "" : form.business_pct_override,
                });
              }
            }}
          >
            <option value="">
              {auto
                ? `Automatic: ${auto.name}`
                : mixedHead
                  ? "Not set yet (claimed in full until set)"
                  : "No, business only"}
            </option>
            {auto || mixedHead ? <option value={BUSINESS_ONLY}>No, business only (100%)</option> : null}
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                Shared: {profile.name}
              </option>
            ))}
          </select>
          {mixedHead && profiles.length === 0 ? (
            <span className="mt-1 block text-xs text-amber-700">
              Car and phone costs are often partly personal.{" "}
              <Link to="/tax/assets" className="text-brand">
                Set up a usage profile
              </Link>{" "}
              so only the business share is claimed.
            </span>
          ) : null}
        </label>
      ) : null}
      {!businessOnly ? (
        <label className="block text-sm">
          <span className="mb-1 block text-slate-600">
            Business share for this line only (%) (optional)
          </span>
          <input
            type="number"
            min="0"
            max="100"
            step="1"
            className={inputClass}
            value={form.business_pct_override ?? ""}
            placeholder="Use the profile"
            onChange={(event) => onChange({ business_pct_override: event.target.value })}
          />
        </label>
      ) : null}
      <label className="block text-sm">
        <span className="mb-1 block text-slate-600">Allowed for tax?</span>
        <select
          className={inputClass}
          value={form.non_deductible_reason ?? ""}
          onChange={(event) => onChange({ non_deductible_reason: event.target.value })}
        >
          <option value="">Yes, a normal business cost</option>
          {(Object.keys(NON_DEDUCTIBLE_LABELS) as NonDeductibleReason[]).map((reason) => (
            <option key={reason} value={reason}>
              No: {NON_DEDUCTIBLE_LABELS[reason]}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-slate-500">
          It still appears in the accounts, and the tax computation adds it back.
        </span>
      </label>
    </>
  );
}
