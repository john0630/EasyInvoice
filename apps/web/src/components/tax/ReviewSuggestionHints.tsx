import { Link } from "react-router-dom";
import type { UsageProfile } from "@easy-invoice/tax";
import { assetClassLabel, profileKindLabel } from "@/lib/taxAssetLabels";
import type { CategoriseSuggestion } from "@/lib/taxOpenAiCategorise";

export function ReviewSuggestionHints({
  suggestion,
  draftKind,
  draftProfileId,
  profiles,
  inputClass,
  onProfileChange,
}: {
  suggestion: CategoriseSuggestion;
  draftKind: CategoriseSuggestion["suggested_kind"];
  draftProfileId: string;
  profiles: UsageProfile[];
  inputClass: string;
  onProfileChange: (profileId: string) => void;
}) {
  const capital = suggestion.capital_candidate;
  const kind = suggestion.usage_profile_kind;
  const matching = kind ? profiles.filter((profile) => profile.kind === kind) : [];
  const others = kind ? profiles.filter((profile) => profile.kind !== kind) : [];

  return (
    <>
      {capital ? (
        <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
          This looks like an asset that lasts more than a year (
          {assetClassLabel(capital.asset_class).toLowerCase()}, {capital.confidence} confidence).
          If so, choose Capital purchase, accept, then{" "}
          <Link to="/tax/assets" className="font-medium text-brand">
            add it to the asset register
          </Link>{" "}
          so the capital allowance is claimed.
        </p>
      ) : null}
      {kind && draftKind === "business_expense" ? (
        profiles.length > 0 ? (
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">
              Often shared with private use ({profileKindLabel(kind).toLowerCase()}). Link to a
              usage profile?
            </span>
            <select
              className={inputClass}
              value={draftProfileId}
              onChange={(event) => onProfileChange(event.target.value)}
            >
              <option value="">Don't link</option>
              {[...matching, ...others].map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
            This cost is often shared with private use ({profileKindLabel(kind).toLowerCase()}).{" "}
            <Link to="/tax/assets?tab=profiles" className="font-medium text-brand">
              Set up a usage profile
            </Link>{" "}
            so only the business share is claimed.
          </p>
        )
      ) : null}
    </>
  );
}
