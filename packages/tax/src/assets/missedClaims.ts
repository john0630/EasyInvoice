import { YA2026_CAPITAL_ALLOWANCE, YA2026_EMPLOYEE_TRAVEL_ALLOWANCE_EXEMPTION, type CapitalAllowanceTable } from "../ya2026";
import { canClaimAsset, qualifyingRatio } from "./capitalAllowance";
import { round2, yearOf } from "./dates";
import { interestPerInstalment } from "./hirePurchase";
import { assetYearSummary, type AssetYearSummary } from "./summary";
import { lineNeedsUsageProfile, splitLine, usageYearPct } from "./usage";
import type { EngineLedgerLine, TaxAsset, UsageProfile } from "./types";

export type MissedClaimCheck =
  | "unlinked_capital_purchase"
  | "financing_terms_missing"
  | "ownership_not_claimable"
  | "share_missing_for_asset"
  | "expense_looks_capital"
  | "vehicle_running_costs_missing"
  | "instalments_missing"
  | "shared_cost_without_profile"
  | "share_needs_log"
  | "small_value_not_used"
  | "unabsorbed_ca_not_brought_forward"
  | "fine_claimed"
  | "manual_capital_allowance"
  | "lifestyle_relief_private_share"
  | "employee_travel";

/** Where the user fixes a finding. */
export type MissedClaimTarget = "assets" | "usage_profiles" | "ledger" | "wizard";

export type MissedClaimFinding = {
  id: string;
  check: MissedClaimCheck;
  severity: "blocking" | "warning";
  message: string;
  fix: string;
  target: MissedClaimTarget;
  target_id: string | null;
  /** Tax that could be saved by acting on the finding, at the marginal rate; 0 when it cannot be estimated. */
  estimated_tax_effect: number;
};

export type MissedClaimLedgerLine = EngineLedgerLine & { description?: string };

export type MissedClaimInput = {
  ya: number;
  form: "B" | "BE";
  assets: TaxAsset[];
  profiles: UsageProfile[];
  ledger: MissedClaimLedgerLine[];
  marginal_rate: number;
  capital_allowance_manual_override: number;
  unabsorbed_ca_brought_forward: number;
  /** Unabsorbed capital allowance the previous YA carried forward, when that YA is on file. */
  prior_year_unabsorbed_ca: number | null;
  lifestyle_relief_room: number;
  has_employment: boolean;
  summary?: AssetYearSummary;
  table?: CapitalAllowanceTable;
};

export type MissedClaimsResult = {
  findings: MissedClaimFinding[];
  blocking: number;
  warnings: number;
  /** Sum of positive estimated effects. */
  estimated_total: number;
};

const CAPITAL_LOOKING_HEADS = new Set([
  "",
  "office_expenses",
  "repairs_and_maintenance",
  "telephone_and_internet",
  "other_expenses",
]);

const FINE_PATTERN = /\b(saman|summons?|fines?|penalt(y|ies)|kompaun|compound)\b/i;
const TRAVEL_PATTERN = /\b(petrol|fuel|minyak|toll|tol|parking|grab|mileage)\b/i;
const NON_COMMERCIAL_SHARE_LIMIT = 80;

function rm(amount: number): string {
  return `RM${amount.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function heldDuring(asset: TaxAsset, ya: number): boolean {
  if (yearOf(asset.acquired_on) > ya) return false;
  return !asset.disposal || yearOf(asset.disposal.date) >= ya;
}

export function findMissedClaims(input: MissedClaimInput): MissedClaimsResult {
  const table = input.table ?? YA2026_CAPITAL_ALLOWANCE;
  const { ya, assets, profiles, marginal_rate: rate } = input;
  const yaLines = input.ledger.filter((line) => line.ya === ya);
  const findings: MissedClaimFinding[] = [];
  const effect = (amount: number) => round2(Math.max(amount, 0) * rate);
  const add = (finding: Omit<MissedClaimFinding, "estimated_tax_effect"> & { estimated_tax_effect?: number }) =>
    findings.push({ estimated_tax_effect: 0, ...finding });

  if (input.form === "BE") {
    const travel = yaLines.filter(
      (line) => line.kind !== "business_expense" && TRAVEL_PATTERN.test(line.description ?? ""),
    );
    if (input.has_employment && travel.length > 0) {
      add({
        id: "employee_travel",
        check: "employee_travel",
        severity: "warning",
        message: `You recorded ${travel.length} petrol, toll, or parking cost(s). As an employee, petrol for getting to work cannot be claimed. A travel, petrol, or toll allowance from your employer for official duties is tax free up to RM${YA2026_EMPLOYEE_TRAVEL_ALLOWANCE_EXEMPTION.toLocaleString("en-MY")} a year.`,
        fix: "Check your EA form. If the allowance is included in gross pay, enter only the taxable part, and keep a record of the official trips.",
        target: "wizard",
        target_id: null,
      });
    }
    return finish(findings);
  }

  const summary = input.summary ?? assetYearSummary(assets, profiles, input.ledger, ya, table);
  const rowById = new Map(summary.rows.map((row) => [row.asset.id, row]));
  const linkedLineIds = new Set(
    assets.map((asset) => asset.source_ledger_line_id).filter((id): id is string => Boolean(id)),
  );

  for (const line of yaLines) {
    if (line.kind !== "capital_purchase" || line.asset_id || linkedLineIds.has(line.id)) continue;
    const rates = table.rates.other;
    const firstYear =
      line.amount <= table.small_value_asset_limit ? line.amount : line.amount * (rates.ia + rates.aa);
    add({
      id: `unlinked_capital_purchase:${line.id}`,
      check: "unlinked_capital_purchase",
      severity: "blocking",
      message: `"${line.description ?? "Capital purchase"}" (${rm(line.amount)}) is not in the asset register, so no capital allowance is claimed for it.`,
      fix: "Add it to the asset register. The assistant asks a few questions and works out the claim.",
      target: "assets",
      target_id: line.id,
      estimated_tax_effect: effect(firstYear),
    });
  }

  for (const asset of assets) {
    if (!heldDuring(asset, ya)) continue;
    if (!canClaimAsset(asset)) {
      add({
        id: `ownership_not_claimable:${asset.id}`,
        check: "ownership_not_claimable",
        severity: "blocking",
        message:
          asset.ownership === "sdn_bhd"
            ? `${asset.name} is owned by a Sdn Bhd. The company claims it on Form C, not you.`
            : `${asset.name} is in a spouse's or family member's name. Your business cannot claim capital allowance on it.`,
        fix: "Remove it from your register. Running costs you pay for business trips can still be recorded as expenses.",
        target: "assets",
        target_id: asset.id,
      });
      continue;
    }
    const financing = asset.financing;
    if (
      financing.type !== "cash" &&
      (!(financing.instalments > 0) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(financing.first_instalment_on) ||
        Math.abs(round2(financing.deposit + financing.amount_financed) - asset.cost) > 0.005)
    ) {
      add({
        id: `financing_terms_missing:${asset.id}`,
        check: "financing_terms_missing",
        severity: "blocking",
        message: `${asset.name} is financed, but the agreement figures are incomplete, so the allowance and interest cannot be worked out.`,
        fix: "Edit the asset and enter the deposit, amount financed, number of instalments, and first instalment date from the agreement.",
        target: "assets",
        target_id: asset.id,
      });
    }

    const row = rowById.get(asset.id);
    const ca = row?.capital_allowance;
    if (row && ca && ca.residual_brought_forward > 0 && yearOf(asset.acquired_on) < ya) {
      if (row.business_pct === 0) {
        add({
          id: `share_missing_for_asset:${asset.id}`,
          check: "share_missing_for_asset",
          severity: "warning",
          message: `${asset.name} still has ${rm(ca.residual_brought_forward)} to claim, but its business share for YA ${ya} is 0%, so nothing is claimed this year.`,
          fix: "If you used it for the business this year, update its business share.",
          target: "usage_profiles",
          target_id: asset.id,
          estimated_tax_effect: effect(ca.allowance_total),
        });
      } else if (!row.business_pct_confirmed) {
        add({
          id: `share_missing_for_asset:${asset.id}`,
          check: "share_missing_for_asset",
          severity: "warning",
          message: `${asset.name} uses last year's business share (${row.business_pct}%) because YA ${ya} has none yet.`,
          fix: `Confirm the business share for YA ${ya}.`,
          target: "usage_profiles",
          target_id: asset.id,
        });
      }
    }

    const hp = row?.hire_purchase;
    if (row && hp?.mismatch && hp.instalments_recorded < hp.instalments_expected && financing.type !== "cash") {
      const missing = hp.instalments_expected - hp.instalments_recorded;
      const interest = financing.interest_method === "actual" ? 0 : interestPerInstalment(financing);
      const principal =
        financing.type === "hire_purchase" && financing.instalments > 0
          ? (financing.amount_financed / financing.instalments) *
            qualifyingRatio(asset, table) *
            (table.rates[asset.asset_class].ia + table.rates[asset.asset_class].aa)
          : 0;
      add({
        id: `instalments_missing:${asset.id}`,
        check: "instalments_missing",
        severity: "warning",
        message: `${asset.name}: ${hp.instalments_recorded} of ${hp.instalments_expected} instalments for YA ${ya} are recorded. Unrecorded instalments are not claimed.`,
        fix: "Record the missing instalments in the ledger as Financing instalment, or let the asset assistant add them.",
        target: "ledger",
        target_id: asset.id,
        estimated_tax_effect: effect((missing * (interest + principal) * row.business_pct) / 100),
      });
    }

    if (row && ca && asset.small_value_claim === false && !row.small_value_applied) {
      const eligibleSize = asset.cost <= table.small_value_asset_limit && financing.type === "cash";
      const usedThisYear = summary.rows
        .filter((item) => item.small_value_applied && yearOf(item.asset.acquired_on) === ya)
        .reduce((sum, item) => sum + item.asset.cost, 0);
      const roomLeft = table.small_value_annual_cap - usedThisYear >= asset.cost;
      if (eligibleSize && roomLeft && yearOf(asset.acquired_on) === ya && !asset.opening_position) {
        add({
          id: `small_value_not_used:${asset.id}`,
          check: "small_value_not_used",
          severity: "warning",
          message: `${asset.name} cost ${rm(asset.cost)}. Assets of RM${table.small_value_asset_limit.toLocaleString("en-MY")} or less can be claimed in full this year instead of over several years.`,
          fix: "Edit the asset and turn on the small value claim.",
          target: "assets",
          target_id: asset.id,
          estimated_tax_effect: effect(((asset.cost - ca.allowance_total) * row.business_pct) / 100),
        });
      }
    }

    if (asset.asset_class === "motor_vehicle" && row && row.business_pct > 0) {
      const profileIds = new Set(
        profiles.filter((profile) => profile.asset_id === asset.id).map((profile) => profile.id),
      );
      const runningCosts = yaLines.some(
        (line) =>
          line.kind === "business_expense" &&
          line.expense_head === "motor_vehicle_expenses" &&
          (!line.usage_profile_id || profileIds.has(line.usage_profile_id)),
      );
      if (!runningCosts) {
        add({
          id: `vehicle_running_costs_missing:${asset.id}`,
          check: "vehicle_running_costs_missing",
          severity: "warning",
          message: `${asset.name} is in your register, but no petrol, toll, parking, servicing, road tax, or insurance is recorded for YA ${ya}.`,
          fix: "Add those costs to the ledger as Motor vehicle expenses. The business share is worked out for you.",
          target: "ledger",
          target_id: asset.id,
        });
      }
    }
  }

  const unprofiled = yaLines.filter(
    (line) => lineNeedsUsageProfile(line) && splitLine(line, profiles).source === "default",
  );
  if (unprofiled.length > 0) {
    const total = round2(unprofiled.reduce((sum, line) => sum + line.amount, 0));
    add({
      id: "shared_cost_without_profile",
      check: "shared_cost_without_profile",
      severity: "warning",
      message: `${unprofiled.length} car, phone, or internet cost(s) totalling ${rm(total)} are claimed in full. If they are partly personal, LHDN can disallow the whole claim and add a penalty.`,
      fix: "Set up a usage profile with your business share. Only the business part is then claimed and the rest goes to drawings.",
      target: "usage_profiles",
      target_id: null,
    });
  }

  for (const profile of profiles) {
    const entry = profile.years.find((item) => item.ya === ya);
    if (!entry) continue;
    const asset = assets.find((item) => item.id === profile.asset_id);
    const pct = usageYearPct(entry);
    if (profile.kind === "vehicle" && entry.method === "declared" && !entry.vault_file_id && pct > 0) {
      add({
        id: `share_needs_log:${profile.id}`,
        check: "share_needs_log",
        severity: "warning",
        message: `The ${pct}% business share for ${profile.name} is declared without a mileage log.`,
        fix: "Keep a simple log of business trips, or record odometer readings at the start and end of the year, and attach it to the profile.",
        target: "usage_profiles",
        target_id: profile.id,
      });
    } else if (
      asset?.asset_class === "motor_vehicle" &&
      !asset.vehicle?.commercial_licensed &&
      pct > NON_COMMERCIAL_SHARE_LIMIT
    ) {
      add({
        id: `share_needs_log:${profile.id}`,
        check: "share_needs_log",
        severity: "warning",
        message: `${profile.name} is a private car claimed at ${pct}% business use. Shares above ${NON_COMMERCIAL_SHARE_LIMIT}% are often questioned.`,
        fix: "Make sure your log supports the share, or lower it to what you can show.",
        target: "usage_profiles",
        target_id: profile.id,
      });
    }

    if ((profile.kind === "internet" || profile.kind === "phone") && pct < 100 && input.lifestyle_relief_room > 0) {
      const privateShare = round2(
        yaLines
          .filter((line) => line.kind === "business_expense")
          .map((line) => splitLine(line, profiles))
          .filter((split) => split.profile_id === profile.id)
          .reduce((sum, split) => sum + split.private_amount, 0),
      );
      if (privateShare > 0) {
        add({
          id: `lifestyle_relief_private_share:${profile.id}`,
          check: "lifestyle_relief_private_share",
          severity: "warning",
          message: `The private part of your ${profile.name} bills is ${rm(privateShare)}. Internet subscription bills in your own name can count toward the RM2,500 lifestyle relief. A phone, tablet, or computer used for your business cannot.`,
          fix: "If the bill is in your name and includes internet, add the private part as a lifestyle relief line with the bills as evidence.",
          target: "ledger",
          target_id: profile.id,
          estimated_tax_effect: effect(Math.min(privateShare, input.lifestyle_relief_room)),
        });
      }
    }
  }

  for (const line of yaLines) {
    if (line.kind !== "business_expense" || line.non_deductible_reason) continue;
    const description = line.description ?? "";
    if (FINE_PATTERN.test(description)) {
      add({
        id: `fine_claimed:${line.id}`,
        check: "fine_claimed",
        severity: "warning",
        message: `"${description}" (${rm(line.amount)}) looks like a fine or penalty. Fines are never tax deductible.`,
        fix: 'Edit the line and set "Allowed for tax?" to "Fine or summons".',
        target: "ledger",
        target_id: line.id,
      });
    } else if (
      line.amount > table.small_value_asset_limit &&
      CAPITAL_LOOKING_HEADS.has(line.expense_head ?? "") &&
      !line.asset_id
    ) {
      add({
        id: `expense_looks_capital:${line.id}`,
        check: "expense_looks_capital",
        severity: "warning",
        message: `"${description || "Expense"}" (${rm(line.amount)}) may be equipment that lasts more than a year. That is claimed through capital allowance, not as a running cost.`,
        fix: "If it is equipment, change the line to Capital purchase and add it to the asset register.",
        target: "ledger",
        target_id: line.id,
      });
    }
  }

  if (
    input.prior_year_unabsorbed_ca != null &&
    input.prior_year_unabsorbed_ca > input.unabsorbed_ca_brought_forward
  ) {
    const gap = round2(input.prior_year_unabsorbed_ca - input.unabsorbed_ca_brought_forward);
    add({
      id: "unabsorbed_ca_not_brought_forward",
      check: "unabsorbed_ca_not_brought_forward",
      severity: "warning",
      message: `YA ${ya - 1} carried forward ${rm(input.prior_year_unabsorbed_ca)} of unused capital allowance, but YA ${ya} brings forward ${rm(input.unabsorbed_ca_brought_forward)}.`,
      fix: `Enter the unabsorbed capital allowance brought forward in the YA ${ya} business step.`,
      target: "wizard",
      target_id: null,
      estimated_tax_effect: effect(gap),
    });
  }

  if (input.capital_allowance_manual_override > 0 && summary.rows.length === 0) {
    add({
      id: "manual_capital_allowance",
      check: "manual_capital_allowance",
      severity: "warning",
      message: `The capital allowance of ${rm(input.capital_allowance_manual_override)} is typed in, so the app cannot check it or show it in the accounts.`,
      fix: "Add the assets to the asset register instead. The allowance is then worked out and kept for later years.",
      target: "assets",
      target_id: null,
    });
  }

  return finish(findings);
}

function finish(findings: MissedClaimFinding[]): MissedClaimsResult {
  return {
    findings,
    blocking: findings.filter((finding) => finding.severity === "blocking").length,
    warnings: findings.filter((finding) => finding.severity === "warning").length,
    estimated_total: round2(
      findings.reduce((sum, finding) => sum + Math.max(finding.estimated_tax_effect, 0), 0),
    ),
  };
}
