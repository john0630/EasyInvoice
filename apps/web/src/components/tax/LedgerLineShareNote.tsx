import { Link } from "react-router-dom";
import {
  interestPerInstalment,
  type TaxAsset,
  type UsageProfile,
} from "@easy-invoice/tax";
import { NON_DEDUCTIBLE_LABELS } from "@/lib/taxAssetLabels";
import { formatRm } from "@/lib/taxDashboard";
import { ledgerLineShare } from "@/lib/taxLedgerPage";
import type { TaxLedgerLine } from "@/lib/taxStorage";

export function LedgerLineShareNote({
  line,
  profiles,
  assets,
}: {
  line: TaxLedgerLine;
  profiles: UsageProfile[];
  assets: TaxAsset[];
}) {
  if (line.kind === "hp_instalment") {
    const asset = assets.find((item) => item.id === line.asset_id);
    if (!asset) {
      return (
        <p className="text-sm text-amber-700">
          Not linked to an asset, so the interest cannot be claimed.{" "}
          <Link to="/tax/assets" className="text-brand">
            Check the asset register
          </Link>
        </p>
      );
    }
    const financing = asset.financing;
    const interest =
      financing.type !== "cash" && financing.interest_method !== "actual"
        ? Math.min(interestPerInstalment(financing), line.amount)
        : null;
    return (
      <p className="text-sm text-slate-600">
        Pays for {asset.name}
        {interest != null
          ? ` · Interest ${formatRm(interest)} · Principal ${formatRm(Math.round((line.amount - interest) * 100) / 100)}`
          : " · Interest taken from the yearly loan statement"}
      </p>
    );
  }

  const share = ledgerLineShare(line, profiles);
  const notAllowed = line.non_deductible_reason
    ? NON_DEDUCTIBLE_LABELS[line.non_deductible_reason]
    : null;
  if (!share && !notAllowed) return null;

  return (
    <>
      {share?.needsProfile ? (
        <p className="text-sm text-amber-700">
          Claimed in full. If this is also used privately,{" "}
          <Link to="/tax/assets" className="text-brand">
            set up a usage profile
          </Link>{" "}
          so only the business share is claimed.
        </p>
      ) : share ? (
        <p className="text-sm text-slate-600">
          Business {formatRm(share.business)}
          {share.personal > 0 ? ` · Private ${formatRm(share.personal)} (to drawings)` : ""} ·{" "}
          {share.pct}% business
          {share.profileName
            ? ` · ${share.profileName}${share.linkedAutomatically ? " (linked automatically)" : ""}`
            : ""}
          {!share.confirmed ? (
            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">
              Confirm this year's share
            </span>
          ) : null}
        </p>
      ) : null}
      {notAllowed ? (
        <p className="text-sm text-slate-600">
          Not allowed for tax: {notAllowed}. Added back in the tax computation.
        </p>
      ) : null}
    </>
  );
}
