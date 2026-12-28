import {
  assetYearSummary,
  buildStatements,
  businessLedgerTotals,
  type AssetYearSummary,
  type BusinessLedgerTotals,
  type StatementInput,
  type StatementResult,
  type TaxAsset,
  type UsageProfile,
} from "@yisuan/tax";
import type { TaxBooks, TaxLedgerLine, TaxYearFile } from "./taxStorage";

export type CapitalAllowanceSource = "register" | "manual_override" | "none";

export type BusinessYearInput = {
  ledger: TaxLedgerLine[];
  assets: TaxAsset[];
  usageProfiles: UsageProfile[];
  books: TaxBooks | null | undefined;
  year: Pick<
    TaxYearFile,
    "capital_allowance_manual_override" | "unabsorbed_ca_brought_forward"
  >;
  ya: number;
};

export type BusinessComputationFigures = {
  business_income: number;
  business_expenses: number;
  capital_allowance: number;
  non_deductible: number;
  balancing_charge: number;
  balancing_allowance: number;
  unabsorbed_ca_brought_forward: number;
};

export type BusinessYear = {
  totals: BusinessLedgerTotals;
  assets: AssetYearSummary;
  capitalAllowance: number;
  capitalAllowanceSource: CapitalAllowanceSource;
  statementInput: StatementInput;
  statements: StatementResult;
  computation: BusinessComputationFigures;
  /** Fixed assets kept outside the register (opening book value plus unlinked purchases at cost). */
  unregisteredFixedAssets: number;
  /** Set when both the register and `TaxBooks.opening_assets` give an opening figure and they differ. */
  openingAssetsMismatch: { register: number; books: number } | null;
};

export function buildBusinessYear(input: BusinessYearInput): BusinessYear {
  const totals = businessLedgerTotals(input.ledger, input.usageProfiles, input.ya);
  const assets = assetYearSummary(input.assets, input.usageProfiles, input.ledger, input.ya);
  const usesRegister = assets.rows.length > 0;
  const manual = input.year.capital_allowance_manual_override ?? 0;
  const capitalAllowanceSource: CapitalAllowanceSource = usesRegister
    ? "register"
    : manual > 0
      ? "manual_override"
      : "none";
  const capitalAllowance =
    capitalAllowanceSource === "register"
      ? assets.capital_allowance_claimable
      : capitalAllowanceSource === "manual_override"
        ? manual
        : 0;

  const booksOpeningAssets = input.books?.opening_assets ?? 0;
  const legacyOpening = assets.opening_nbv > 0 ? 0 : booksOpeningAssets;
  const unregisteredFixedAssets = legacyOpening + totals.unlinked_capital_purchases;
  const openingAssetsMismatch =
    assets.opening_nbv > 0 &&
    booksOpeningAssets > 0 &&
    Math.abs(assets.opening_nbv - booksOpeningAssets) > 0.005
      ? { register: assets.opening_nbv, books: booksOpeningAssets }
      : null;

  const statementInput: StatementInput = {
    opening_cash: input.books?.opening_cash ?? 0,
    opening_receivables: input.books?.opening_receivables ?? 0,
    opening_payables: input.books?.opening_payables ?? 0,
    opening_capital: input.books?.opening_capital ?? 0,
    closing_receivables: input.books?.closing_receivables ?? 0,
    closing_payables: input.books?.closing_payables ?? 0,
    business_income: totals.business_income,
    expenses_gross: totals.expenses_gross,
    expenses_business: totals.expenses_business,
    depreciation: assets.depreciation,
    disposal_gains: assets.disposal_gains,
    disposal_losses: assets.disposal_losses,
    disposal_proceeds: assets.disposal_proceeds,
    hp_interest_business: assets.hp_interest_business,
    hp_interest_private: assets.hp_interest_private,
    hp_instalments_paid: assets.hp_instalments_paid,
    asset_cash_purchases: assets.cash_purchases,
    capital_introduced: assets.capital_introduced,
    unregistered_asset_purchases: totals.unlinked_capital_purchases,
    opening_fixed_assets: assets.opening_nbv + legacyOpening,
    closing_fixed_assets: assets.closing_nbv + unregisteredFixedAssets,
    opening_liabilities: assets.hp_opening_liability,
    closing_liabilities: assets.hp_closing_liability,
    cash_drawings: totals.cash_drawings,
    cash_capital_introduced: totals.cash_capital_introduced,
    other_receipts: totals.other_receipts,
    investments_paid: totals.investments_paid,
  };

  return {
    totals,
    assets,
    capitalAllowance,
    capitalAllowanceSource,
    statementInput,
    statements: buildStatements(statementInput),
    computation: {
      business_income: totals.business_income,
      business_expenses: Math.round((totals.expenses_business + assets.hp_interest_business) * 100) / 100,
      capital_allowance: capitalAllowance,
      non_deductible: totals.non_deductible,
      balancing_charge: assets.balancing_charge,
      balancing_allowance: assets.balancing_allowance,
      unabsorbed_ca_brought_forward: input.year.unabsorbed_ca_brought_forward ?? 0,
    },
    unregisteredFixedAssets,
    openingAssetsMismatch,
  };
}
