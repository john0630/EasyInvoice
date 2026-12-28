import { monthIndex, round2, yearOf } from "./dates";
import type { EngineLedgerLine, FinancedTerms, TaxAsset } from "./types";

export type HirePurchaseYearResult = {
  ya: number;
  instalments_paid_total: number;
  principal_paid: number;
  interest: number;
  drawn: number;
  opening_liability: number;
  closing_liability: number;
  due_within_12_months: number;
  due_after_12_months: number;
  instalments_expected: number;
  instalments_recorded: number;
  mismatch: boolean;
};

export function financedTerms(asset: TaxAsset): FinancedTerms | null {
  return asset.financing.type === "cash" ? null : asset.financing;
}

export function instalmentLines(
  asset: Pick<TaxAsset, "id">,
  ledger: EngineLedgerLine[],
  ya: number,
): EngineLedgerLine[] {
  return ledger.filter(
    (line) => line.kind === "hp_instalment" && line.asset_id === asset.id && line.ya === ya,
  );
}

export function interestPerInstalment(terms: FinancedTerms): number {
  if (terms.instalments <= 0) return 0;
  return round2(terms.total_interest / terms.instalments);
}

export function expectedInstalments(terms: FinancedTerms, ya: number): number {
  if (!terms.first_instalment_on || terms.instalments <= 0) return 0;
  const first = monthIndex(terms.first_instalment_on);
  const last = first + terms.instalments - 1;
  const from = Math.max(first, ya * 12);
  const to = Math.min(last, ya * 12 + 11);
  return Math.max(to - from + 1, 0);
}

function interestForYear(terms: FinancedTerms, lines: EngineLedgerLine[], ya: number): number {
  if (terms.interest_method === "actual") {
    return round2(
      terms.actual_interest_by_ya
        .filter((entry) => entry.ya === ya)
        .reduce((sum, entry) => sum + entry.interest, 0),
    );
  }
  return round2(lines.length * interestPerInstalment(terms));
}

/** First YA tracked in EasyInvoice for this asset. */
export function trackingStartYa(asset: TaxAsset): number {
  return asset.opening_position?.first_ya ?? yearOf(asset.acquired_on);
}

type HpYearCore = { paid: number; principal: number; interest: number; recorded: number };

function hpCore(asset: TaxAsset, terms: FinancedTerms, ledger: EngineLedgerLine[], ya: number): HpYearCore {
  const lines = instalmentLines(asset, ledger, ya);
  const paid = round2(lines.reduce((sum, line) => sum + line.amount, 0));
  const interest = interestForYear(terms, lines, ya);
  return { paid, principal: round2(paid - interest), interest, recorded: lines.length };
}

/** Principal paid in each YA from the tracking start, used for liability and qualifying cost. */
export function principalPaidByYear(
  asset: TaxAsset,
  ledger: EngineLedgerLine[],
  upToYa: number,
): Map<number, number> {
  const terms = financedTerms(asset);
  const result = new Map<number, number>();
  if (!terms) return result;
  for (let ya = trackingStartYa(asset); ya <= upToYa; ya += 1) {
    result.set(ya, hpCore(asset, terms, ledger, ya).principal);
  }
  return result;
}

export function hirePurchaseForYear(
  asset: TaxAsset,
  ledger: EngineLedgerLine[],
  ya: number,
): HirePurchaseYearResult | null {
  const terms = financedTerms(asset);
  if (!terms) return null;
  const startYa = trackingStartYa(asset);
  if (ya < startYa) return null;
  const opening = asset.opening_position;
  const acquiredHere = !opening && yearOf(asset.acquired_on) === ya;
  let liability = opening ? opening.hp_principal_outstanding : 0;
  for (let y = startYa; y < ya; y += 1) {
    if (!opening && y === yearOf(asset.acquired_on)) liability += terms.amount_financed;
    liability -= hpCore(asset, terms, ledger, y).principal;
  }
  const opening_liability = round2(liability);
  const core = hpCore(asset, terms, ledger, ya);
  const drawn = acquiredHere ? terms.amount_financed : 0;
  const closing_liability = round2(opening_liability + drawn - core.principal);
  const principalPerInstalment =
    terms.instalments > 0 ? terms.amount_financed / terms.instalments : 0;
  const nextYearPrincipal = round2(expectedInstalments(terms, ya + 1) * principalPerInstalment);
  const due_within_12_months = round2(
    Math.min(Math.max(nextYearPrincipal, 0), Math.max(closing_liability, 0)),
  );
  const instalments_expected = expectedInstalments(terms, ya);
  return {
    ya,
    instalments_paid_total: core.paid,
    principal_paid: core.principal,
    interest: core.interest,
    drawn,
    opening_liability,
    closing_liability,
    due_within_12_months,
    due_after_12_months: round2(Math.max(closing_liability, 0) - due_within_12_months),
    instalments_expected,
    instalments_recorded: core.recorded,
    mismatch: core.recorded !== instalments_expected || closing_liability < -0.005,
  };
}
