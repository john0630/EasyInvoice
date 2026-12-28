import {
  YA2026_CAPITAL_ALLOWANCE,
  assetYearSummary,
  assetYearOf,
  capitalAllowanceForYear,
  depreciationForYear,
  hirePurchaseForYear,
  qualifyingRatio,
  validateAsset,
  validateUsageYear,
  vehicleCap,
  type AssetClass,
  type AssetOpeningPosition,
  type AssetOwnership,
  type AssetPaidFrom,
  type EngineLedgerLine,
  type InterestMethod,
  type TaxAsset,
  type UsageMethod,
  type UsageProfile,
  type UsageYear,
  type VehicleCondition,
} from "@easy-invoice/tax";
import { profileKindForAsset, upsertUsageYear } from "./taxAssetRecords";
import type { TaxLedgerLine, TaxState } from "./taxStorage";

export type AssistantFinancingType = "cash" | "hire_purchase" | "bank_loan";

export type AssetAssistantAnswers = {
  name: string;
  asset_class: AssetClass;
  acquired_on: string;
  cost: number;
  ownership: AssetOwnership;
  paid_from: AssetPaidFrom;
  vehicle_commercial: boolean;
  vehicle_condition: VehicleCondition;
  registration_no: string;
  financing_type: AssistantFinancingType;
  deposit: number;
  total_interest: number;
  instalments: number;
  first_instalment_on: string;
  interest_method: InterestMethod;
  record_instalments: boolean;
  mixed_use: boolean;
  usage_method: UsageMethod;
  business_pct: number;
  odometer_start: number | null;
  odometer_end: number | null;
  business_km: number | null;
  basis_note: string;
  small_value_claim: boolean;
  opening: AssetOpeningPosition | null;
  useful_life_years: number;
  notes: string;
  source_ledger_line_id: string | null;
};

export function emptyAssistantAnswers(ya: number): AssetAssistantAnswers {
  return {
    name: "",
    asset_class: "office_equipment",
    acquired_on: `${ya}-01-01`,
    cost: 0,
    ownership: "own_name",
    paid_from: "business",
    vehicle_commercial: false,
    vehicle_condition: "new",
    registration_no: "",
    financing_type: "cash",
    deposit: 0,
    total_interest: 0,
    instalments: 0,
    first_instalment_on: "",
    interest_method: "straight_line",
    record_instalments: true,
    mixed_use: false,
    usage_method: "declared",
    business_pct: 100,
    odometer_start: null,
    odometer_end: null,
    business_km: null,
    basis_note: "",
    small_value_claim: false,
    opening: null,
    useful_life_years: YA2026_CAPITAL_ALLOWANCE.default_useful_life_years.office_equipment,
    notes: "",
    source_ledger_line_id: null,
  };
}

export function answersFromAsset(
  asset: TaxAsset,
  profile: UsageProfile | undefined,
  ya: number,
): AssetAssistantAnswers {
  const entry =
    profile?.years.find((item) => item.ya === ya) ??
    [...(profile?.years ?? [])].reverse().find((item) => item.ya < ya);
  const financed = asset.financing.type === "cash" ? null : asset.financing;
  return {
    name: asset.name,
    asset_class: asset.asset_class,
    acquired_on: asset.acquired_on,
    cost: asset.cost,
    ownership: asset.ownership,
    paid_from: asset.paid_from,
    vehicle_commercial: asset.vehicle?.commercial_licensed ?? false,
    vehicle_condition: asset.vehicle?.condition ?? "new",
    registration_no: asset.vehicle?.registration_no ?? "",
    financing_type: asset.financing.type,
    deposit: financed?.deposit ?? 0,
    total_interest: financed?.total_interest ?? 0,
    instalments: financed?.instalments ?? 0,
    first_instalment_on: financed?.first_instalment_on ?? "",
    interest_method: financed?.interest_method ?? "straight_line",
    record_instalments: false,
    mixed_use: Boolean(profile),
    usage_method: entry?.method ?? "declared",
    business_pct: entry?.business_pct ?? 100,
    odometer_start: entry?.odometer_start ?? null,
    odometer_end: entry?.odometer_end ?? null,
    business_km: entry?.business_km ?? null,
    basis_note: entry?.basis_note ?? "",
    small_value_claim: asset.small_value_claim,
    opening: asset.opening_position,
    useful_life_years: asset.depreciation.useful_life_years,
    notes: asset.notes,
    source_ledger_line_id: asset.source_ledger_line_id ?? null,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function instalmentAmount(answers: Pick<AssetAssistantAnswers, "cost" | "deposit" | "total_interest" | "instalments">): number {
  if (answers.instalments <= 0) return 0;
  return round2((answers.cost - answers.deposit + answers.total_interest) / answers.instalments);
}

export function assetFromAnswers(
  answers: AssetAssistantAnswers,
  id: string,
  existing?: TaxAsset,
): TaxAsset {
  const financing: TaxAsset["financing"] =
    answers.financing_type === "cash"
      ? { type: "cash" }
      : {
          type: answers.financing_type,
          deposit: answers.deposit,
          amount_financed: round2(answers.cost - answers.deposit),
          total_interest: answers.total_interest,
          instalments: answers.instalments,
          first_instalment_on: answers.first_instalment_on,
          interest_method: answers.interest_method,
          actual_interest_by_ya:
            existing && existing.financing.type !== "cash"
              ? existing.financing.actual_interest_by_ya
              : [],
        };
  return {
    id,
    name: answers.name.trim(),
    asset_class: answers.asset_class,
    acquired_on: answers.acquired_on,
    cost: answers.cost,
    ownership: answers.ownership,
    paid_from: answers.paid_from,
    vehicle:
      answers.asset_class === "motor_vehicle"
        ? {
            commercial_licensed: answers.vehicle_commercial,
            condition: answers.vehicle_condition,
            registration_no: answers.registration_no.trim(),
          }
        : null,
    financing,
    small_value_claim: answers.financing_type === "cash" && answers.small_value_claim,
    depreciation: { method: "straight_line", useful_life_years: answers.useful_life_years },
    opening_position: answers.opening,
    disposal: existing?.disposal ?? null,
    vault_file_id: existing?.vault_file_id ?? null,
    source_ledger_line_id: answers.source_ledger_line_id,
    notes: answers.notes,
  };
}

export function usageYearFromAnswers(answers: AssetAssistantAnswers, ya: number): UsageYear {
  return {
    ya,
    method: answers.usage_method,
    business_pct: answers.business_pct,
    odometer_start: answers.usage_method === "odometer" ? answers.odometer_start : null,
    odometer_end: answers.usage_method === "odometer" ? answers.odometer_end : null,
    business_km: answers.usage_method === "odometer" ? answers.business_km : null,
    basis_note: answers.basis_note.trim(),
    vault_file_id: null,
  };
}

export function profileFromAnswers(
  answers: AssetAssistantAnswers,
  asset: TaxAsset,
  ya: number,
  existing: UsageProfile | undefined,
  newId: string,
): UsageProfile | null {
  if (!answers.mixed_use) return null;
  const base: UsageProfile = existing ?? {
    id: newId,
    name: asset.name,
    kind: profileKindForAsset(asset) ?? "other",
    asset_id: asset.id,
    years: [],
  };
  return upsertUsageYear({ ...base, name: asset.name }, usageYearFromAnswers(answers, ya));
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Expected instalment dates in a YA, up to `until` (inclusive, YYYY-MM-DD). */
export function instalmentDatesForYear(
  asset: TaxAsset,
  ya: number,
  until: string,
): string[] {
  if (asset.financing.type === "cash") return [];
  const terms = asset.financing;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(terms.first_instalment_on) || terms.instalments <= 0) return [];
  const firstYear = Number(terms.first_instalment_on.slice(0, 4));
  const firstMonth = Number(terms.first_instalment_on.slice(5, 7));
  const day = Number(terms.first_instalment_on.slice(8, 10));
  const dates: string[] = [];
  for (let n = 0; n < terms.instalments; n += 1) {
    const monthIndex = firstMonth - 1 + n;
    const year = firstYear + Math.floor(monthIndex / 12);
    const month = (monthIndex % 12) + 1;
    if (year < ya) continue;
    if (year > ya) break;
    const date = `${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, lastDayOfMonth(year, month))).padStart(2, "0")}`;
    if (date > until) break;
    dates.push(date);
  }
  return dates;
}

export function instalmentLedgerId(assetId: string, date: string): string {
  return `hp-${assetId}-${date.slice(0, 7)}`;
}

export function instalmentLedgerLines(
  asset: TaxAsset,
  ya: number,
  until: string,
  existingLedger: TaxLedgerLine[],
): TaxLedgerLine[] {
  if (asset.financing.type === "cash") return [];
  const amount = instalmentAmount({
    cost: asset.cost,
    deposit: asset.financing.deposit,
    total_interest: asset.financing.total_interest,
    instalments: asset.financing.instalments,
  });
  const recordedMonths = new Set(
    existingLedger
      .filter((line) => line.kind === "hp_instalment" && line.asset_id === asset.id)
      .map((line) => line.date.slice(0, 7)),
  );
  return instalmentDatesForYear(asset, ya, until)
    .filter((date) => !recordedMonths.has(date.slice(0, 7)))
    .map((date) => ({
      id: instalmentLedgerId(asset.id, date),
      ya,
      date,
      description: `${asset.name} instalment`,
      amount,
      kind: "hp_instalment" as const,
      tax_treatment: "taxable" as const,
      relief_type: null,
      source: "manual" as const,
      vault_file_id: null,
      source_document_id: null,
      asset_id: asset.id,
    }));
}

/**
 * Opening figures at the start of `ya` for an asset bought earlier, assuming
 * allowances were claimed every year and every instalment was paid on time.
 */
export function suggestedOpeningPosition(asset: TaxAsset, ya: number): AssetOpeningPosition | null {
  const purchaseYa = assetYearOf(asset.acquired_on);
  if (!(purchaseYa < ya)) return null;
  const history: TaxAsset = { ...asset, opening_position: null, disposal: null };
  const ledger: EngineLedgerLine[] = [];
  if (history.financing.type !== "cash") {
    const amount = instalmentAmount({
      cost: history.cost,
      deposit: history.financing.deposit,
      total_interest: history.financing.total_interest,
      instalments: history.financing.instalments,
    });
    for (let y = purchaseYa; y < ya; y += 1) {
      for (const date of instalmentDatesForYear(history, y, `${y}-12-31`)) {
        ledger.push({ id: `sim-${date}`, ya: y, date, amount, kind: "hp_instalment", asset_id: history.id });
      }
    }
  }
  const prior = ya - 1;
  const ca = capitalAllowanceForYear(history, prior, { ledger, profiles: [] });
  const depreciation = depreciationForYear(history, prior);
  const hp = hirePurchaseForYear(history, ledger, prior);
  return {
    first_ya: ya,
    qualifying_cost_to_date: ca?.cumulative_qualifying_cost ?? 0,
    allowances_claimed_to_date: ca ? round2(ca.cumulative_qualifying_cost - ca.residual_carried_forward) : 0,
    residual_expenditure: ca?.residual_carried_forward ?? 0,
    accumulated_depreciation: depreciation?.closing_accumulated ?? 0,
    hp_principal_outstanding: hp?.closing_liability ?? 0,
  };
}

export type AssistantPreview = {
  errors: string[];
  guidance: string[];
  capitalAllowance: number;
  capitalAllowanceFull: number;
  depreciation: number;
  closingNbv: number;
  hpInterestBusiness: number;
  hpClosingLiability: number;
  qualifyingCap: number | null;
  businessPct: number;
  warnings: string[];
};

export function assistantPreview(
  answers: AssetAssistantAnswers,
  state: Pick<TaxState, "assets" | "usageProfiles" | "ledger">,
  ya: number,
  options: { assetId?: string; until?: string } = {},
): AssistantPreview {
  const id = options.assetId ?? "preview-asset";
  const existing = state.assets.find((item) => item.id === id);
  const asset = assetFromAnswers(answers, id, existing);
  const errors = validateAsset(asset);
  if (answers.mixed_use) errors.push(...validateUsageYear(usageYearFromAnswers(answers, ya)));
  if (answers.financing_type !== "cash" && answers.deposit > answers.cost) {
    errors.push("The deposit cannot be more than the cost.");
  }
  if (assetYearOf(asset.acquired_on) < ya && answers.financing_type !== "cash" && !answers.opening) {
    errors.push("Bought before this year on financing: confirm the opening figures from last year.");
  }

  const guidance: string[] = [];
  const cap = vehicleCap(asset);
  if (asset.asset_class === "motor_vehicle") {
    if (cap == null) {
      guidance.push("Commercial vehicles (lorry, van, or vehicle with a commercial licence) have no cost cap.");
    } else if (asset.cost > cap) {
      guidance.push(
        `Capital allowance for a private car is capped at RM${cap.toLocaleString("en-MY")}${cap === YA2026_CAPITAL_ALLOWANCE.vehicle_cap_new_low_cost ? " because it is new and costs RM150,000 or less" : ""}. Only ${Math.round(qualifyingRatio(asset) * 100)}% of each payment counts.`,
      );
    }
  }
  if (answers.financing_type === "hire_purchase") {
    guidance.push(
      "On hire purchase, capital allowance grows as you pay: the deposit plus the principal part of each instalment paid. The interest part is a normal business expense.",
    );
  }
  if (answers.financing_type === "bank_loan") {
    guidance.push("With a bank loan you own the asset at once, so the full cost qualifies in the purchase year. Loan interest is an expense.");
  }
  if (answers.paid_from === "personal") {
    guidance.push("Paid from your own money: the app records it as capital you put into the business.");
  }
  if (answers.mixed_use && answers.usage_method === "declared" && asset.asset_class === "motor_vehicle") {
    guidance.push("A mileage log is the strongest evidence for the business share of a car. Without one, LHDN may challenge the percentage.");
  }
  if (
    answers.financing_type === "cash" &&
    answers.cost > 0 &&
    answers.cost <= YA2026_CAPITAL_ALLOWANCE.small_value_asset_limit &&
    !answers.small_value_claim
  ) {
    guidance.push("This costs RM2,000 or less: you can claim it in full this year as a small value asset.");
  }

  const empty: AssistantPreview = {
    errors,
    guidance,
    capitalAllowance: 0,
    capitalAllowanceFull: 0,
    depreciation: 0,
    closingNbv: 0,
    hpInterestBusiness: 0,
    hpClosingLiability: 0,
    qualifyingCap: cap,
    businessPct: answers.mixed_use ? answers.business_pct : 100,
    warnings: [],
  };
  if (errors.length > 0) return empty;

  const profiles = state.usageProfiles.filter((profile) => profile.asset_id !== id);
  const profile = profileFromAnswers(
    answers,
    asset,
    ya,
    state.usageProfiles.find((item) => item.asset_id === id),
    "preview-profile",
  );
  if (profile) profiles.push(profile);
  const ledger: EngineLedgerLine[] = [...state.ledger];
  if (answers.record_instalments) {
    ledger.push(...instalmentLedgerLines(asset, ya, options.until ?? `${ya}-12-31`, state.ledger));
  }
  const assets = [...state.assets.filter((item) => item.id !== id), asset];
  const summary = assetYearSummary(assets, profiles, ledger, ya);
  const row = summary.rows.find((item) => item.asset.id === id);
  if (!row) return empty;
  const hp = row.hire_purchase;
  return {
    ...empty,
    capitalAllowance: row.capital_allowance?.claimable ?? 0,
    capitalAllowanceFull: row.capital_allowance?.allowance_total ?? 0,
    depreciation: row.depreciation?.charge ?? 0,
    closingNbv: row.depreciation?.closing_nbv ?? 0,
    hpInterestBusiness: hp ? round2((hp.interest * row.business_pct) / 100) : 0,
    hpClosingLiability: hp?.closing_liability ?? 0,
    businessPct: row.business_pct,
    warnings: [
      ...(row.capital_allowance?.warnings ?? []).filter(
        (message) => !message.startsWith("Business share is not confirmed"),
      ),
      ...summary.warnings
        .filter((warning) => warning.asset_id === id)
        .map((warning) => warning.message)
        .filter((message) => !(row.capital_allowance?.warnings ?? []).includes(message)),
    ],
  };
}
