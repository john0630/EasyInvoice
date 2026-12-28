import { round2 } from "./dates";
import type {
  EngineLedgerLine,
  TaxAsset,
  UsageProfile,
  UsageYear,
} from "./types";

export type UsageSource =
  | "override"
  | "profile"
  | "profile_earlier_year"
  | "unset_profile"
  | "default";

export type ResolvedUsage = {
  pct: number;
  confirmed: boolean;
  source: UsageSource;
  profile_id: string | null;
};

const MIXED_USE_HEADS = new Set(["motor_vehicle_expenses", "telephone_and_internet"]);

function clampPct(pct: number): number {
  if (!Number.isFinite(pct)) return 100;
  return Math.min(Math.max(pct, 0), 100);
}

export function odometerBusinessPct(entry: UsageYear): number {
  const start = entry.odometer_start ?? 0;
  const end = entry.odometer_end ?? 0;
  const distance = end - start;
  if (distance <= 0 || entry.business_km == null) return clampPct(entry.business_pct);
  return round2((Math.min(Math.max(entry.business_km, 0), distance) / distance) * 100);
}

export function usageYearPct(entry: UsageYear): number {
  return entry.method === "odometer"
    ? odometerBusinessPct(entry)
    : clampPct(entry.business_pct);
}

export function profileUsage(profile: UsageProfile, ya: number): ResolvedUsage {
  const exact = profile.years.find((entry) => entry.ya === ya);
  if (exact) {
    return { pct: usageYearPct(exact), confirmed: true, source: "profile", profile_id: profile.id };
  }
  const earlier = profile.years
    .filter((entry) => entry.ya < ya)
    .sort((a, b) => b.ya - a.ya)[0];
  if (earlier) {
    return {
      pct: usageYearPct(earlier),
      confirmed: false,
      source: "profile_earlier_year",
      profile_id: profile.id,
    };
  }
  return { pct: 100, confirmed: false, source: "unset_profile", profile_id: profile.id };
}

export function profileForAsset(
  assetId: string,
  profiles: UsageProfile[],
): UsageProfile | undefined {
  return profiles.find((profile) => profile.asset_id === assetId);
}

export function assetUsage(
  asset: Pick<TaxAsset, "id">,
  profiles: UsageProfile[],
  ya: number,
): ResolvedUsage {
  const profile = profileForAsset(asset.id, profiles);
  if (!profile) return { pct: 100, confirmed: true, source: "default", profile_id: null };
  return profileUsage(profile, ya);
}

const AUTO_PROFILE_KINDS: Record<string, UsageProfile["kind"][]> = {
  motor_vehicle_expenses: ["vehicle"],
  telephone_and_internet: ["phone", "internet"],
};

/** The only profile matching a mixed-use expense head, used when a line is not linked explicitly. */
export function autoUsageProfile(
  line: Pick<EngineLedgerLine, "kind" | "expense_head">,
  profiles: UsageProfile[],
): UsageProfile | undefined {
  if (line.kind !== "business_expense") return undefined;
  const kinds = AUTO_PROFILE_KINDS[line.expense_head ?? ""];
  if (!kinds) return undefined;
  const candidates = profiles.filter((profile) => kinds.includes(profile.kind));
  return candidates.length === 1 ? candidates[0] : undefined;
}

export function lineUsage(
  line: EngineLedgerLine,
  profiles: UsageProfile[],
): ResolvedUsage {
  if (line.business_pct_override != null && Number.isFinite(line.business_pct_override)) {
    return {
      pct: clampPct(line.business_pct_override),
      confirmed: true,
      source: "override",
      profile_id: line.usage_profile_id ?? null,
    };
  }
  const profile =
    (line.usage_profile_id
      ? profiles.find((item) => item.id === line.usage_profile_id)
      : undefined) ??
    (line.asset_id ? profileForAsset(line.asset_id, profiles) : undefined) ??
    (line.usage_profile_id ? undefined : autoUsageProfile(line, profiles));
  if (profile) return profileUsage(profile, line.ya);
  const needsProfile =
    line.kind === "business_expense" && MIXED_USE_HEADS.has(line.expense_head ?? "");
  return { pct: 100, confirmed: !needsProfile, source: "default", profile_id: null };
}

export type LineSplit = ResolvedUsage & {
  business_amount: number;
  private_amount: number;
};

export function splitLine(line: EngineLedgerLine, profiles: UsageProfile[]): LineSplit {
  const usage = lineUsage(line, profiles);
  const business_amount = round2((line.amount * usage.pct) / 100);
  return { ...usage, business_amount, private_amount: round2(line.amount - business_amount) };
}

export function lineNeedsUsageProfile(
  line: Pick<EngineLedgerLine, "kind" | "expense_head">,
): boolean {
  return line.kind === "business_expense" && MIXED_USE_HEADS.has(line.expense_head ?? "");
}
