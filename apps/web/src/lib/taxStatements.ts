import {
  assetYearSummary,
  expenseHeadLabel,
  profileUsage,
  qualifyingRatio,
  resolveTaxForm,
  splitLine,
  usageYearPct,
  type MissedClaimFinding,
  type PackReadinessResult,
  type StatementResult,
  type TaxAsset,
  type TaxComputationResult,
  type TaxForm,
  type UsageProfile,
} from "@yisuan/tax";
import { ASSET_CLASS_STATEMENT_LABELS, profileKindLabel } from "./taxAssetLabels";
import type { BusinessYear, CapitalAllowanceSource } from "./taxBusinessYear";
import { buildYaTaxContext, reliefLabel } from "./taxDashboard";
import { DEFAULT_YA, emptyTaxYear } from "./taxProfileDefaults";
import type { SubmissionReview } from "./taxStatementReview";
import type { TaxBooks, TaxLedgerLine, TaxState, TaxYearFile } from "./taxStorage";

export type ExpenseCategoryRow = {
  category: string;
  amount: number;
};

export type StatementSelfBilledSource = {
  id: string;
  number: string;
  issue_date: string;
  supplier_name: string;
  descriptions: string[];
};

export type SelfBilledExpenseScheduleRow = {
  date: string;
  reference: string;
  supplier: string;
  description: string;
  amount: number;
};

export type StatementBuildSources = {
  selfBilledInvoices?: StatementSelfBilledSource[];
  /** The business these statements are for, shown as the trading name. */
  business?: { name: string } | null;
};

export type AccountNote = {
  title: string;
  paragraphs: string[];
  items?: string[];
};

export type StatementLineKind =
  | "section"
  | "item"
  | "subtotal"
  | "total"
  | "grand"
  | "note";

export type StatementLine = {
  label: string;
  current: number | null;
  comparative: number | null;
  kind: StatementLineKind;
  indent?: number;
};

export type TrialBalanceRow = {
  code: string;
  description: string;
  ytdDebit: number;
  ytdCredit: number;
  mtdDebit: number;
  mtdCredit: number;
};

export type TrialBalance = {
  rows: TrialBalanceRow[];
  ytdDebit: number;
  ytdCredit: number;
  mtdDebit: number;
  mtdCredit: number;
  balanced: boolean;
};

export type StatementPack = {
  entityName: string;
  tradingName: string;
  identityNumber: string;
  tin: string;
  ya: number;
  basisPeriod: string;
  periodEnd: string;
  comparativePeriodEnd: string;
  profitAndLoss: StatementLine[];
  balanceSheet: StatementLine[];
  capitalAccount: StatementLine[];
  trialBalance: TrialBalance;
  taxComputation: StatementLine[];
  capitalAllowance: StatementLine[];
  fixedAssets: StatementLine[];
  hirePurchase: StatementLine[];
  usage: StatementLine[];
  selfBilledExpenses: SelfBilledExpenseScheduleRow[];
  complianceNotes: string[];
  accountNotes: AccountNote[];
  declaration: string[];
};

export type StatementsPageModel = {
  form: TaxForm;
  ya: number;
  applies: boolean;
  taxpayerName: string;
  tin: string;
  statements: StatementResult | null;
  expenseCategories: ExpenseCategoryRow[];
  incomeCategories: ExpenseCategoryRow[];
  pack: StatementPack | null;
  capitalAllowance: number;
  capitalAllowanceSource: CapitalAllowanceSource;
  drawings: number;
  capitalPurchases: number;
  books: TaxBooks | null;
  computation: TaxComputationResult | null;
  businessYear: BusinessYear | null;
  employmentIncome: number;
  otherIncome: number;
  readiness: PackReadinessResult;
  missedClaimFindings: MissedClaimFinding[];
};

const EMPTY_BOOKS: TaxBooks = {
  ya: DEFAULT_YA,
  opening_cash: 0,
  opening_receivables: 0,
  opening_payables: 0,
  opening_assets: 0,
  opening_capital: 0,
  closing_receivables: 0,
  closing_payables: 0,
};

export function formatStatementAmount(
  amount: number | null,
  blankZero = false,
): string {
  if (amount == null) return "";
  if (blankZero && amount === 0) return "";
  const formatted = Math.abs(amount).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `(${formatted})` : formatted;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function yearForStatements(state: TaxState): TaxYearFile {
  const stored = state.years.find((item) => item.ya === DEFAULT_YA);
  const year = stored ? { ...emptyTaxYear(), ...stored } : emptyTaxYear();
  year.form = resolveTaxForm({
    has_employment: year.has_employment,
    has_business: year.has_business,
    has_other_income: year.has_other_income,
  });
  return year;
}

function sumLedger(
  state: TaxState,
  predicate: (line: TaxLedgerLine) => boolean,
): number {
  return state.ledger
    .filter((line) => line.ya === DEFAULT_YA && predicate(line))
    .reduce((sum, line) => sum + line.amount, 0);
}

const MOTOR_VEHICLE_PATTERN =
  /\b(yamaha|honda|suzuki|kawasaki|motorcycle|motorbike|motor vehicle|toyota|proton|perodua|car|van|lorry|truck)\b/i;

export function toStatementSelfBilledSource(invoice: {
  id: string;
  number: string;
  issue_date: string;
  supplier?: { name?: string };
  line_items?: { description?: string }[];
}): StatementSelfBilledSource {
  return {
    id: invoice.id,
    number: invoice.number,
    issue_date: invoice.issue_date,
    supplier_name: invoice.supplier?.name?.trim() ?? "",
    descriptions: (invoice.line_items ?? [])
      .map((item) => item.description?.trim() ?? "")
      .filter(Boolean),
  };
}

export function statementExpenseDescription(
  line: TaxLedgerLine,
  invoices: StatementSelfBilledSource[] = [],
): string {
  const stated = line.statement_description?.trim();
  if (stated) return stated;
  const fallback = line.description.trim() || "Uncategorised";
  if (line.kind !== "business_expense" || !line.source_document_id) {
    return fallback;
  }
  const invoice = invoices.find((item) => item.id === line.source_document_id);
  if (!invoice) return fallback;
  const description = invoice.descriptions.join("; ");
  return description || fallback;
}

export function ledgerForStatements(
  ledger: TaxLedgerLine[],
  invoices: StatementSelfBilledSource[] = [],
): TaxLedgerLine[] {
  return ledger.map((line) => ({
    ...line,
    description: statementExpenseDescription(line, invoices),
  }));
}

function looksLikeMotorVehicle(description: string): boolean {
  return MOTOR_VEHICLE_PATTERN.test(description);
}

function groupLedger(
  ledger: TaxLedgerLine[],
  kind: TaxLedgerLine["kind"],
  fallback: string,
): ExpenseCategoryRow[] {
  const totals = new Map<string, number>();
  for (const line of ledger) {
    if (line.ya !== DEFAULT_YA || line.kind !== kind) continue;
    const category = line.description.trim() || fallback;
    totals.set(category, (totals.get(category) ?? 0) + line.amount);
  }
  return [...totals.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => a.category.localeCompare(b.category));
}

export function expenseHeadCategory(line: TaxLedgerLine): string {
  return expenseHeadLabel(line.expense_head);
}

/** Business share of each expense head; the private share goes to drawings. */
export function expenseCategoriesFromLedger(
  ledger: TaxState["ledger"],
  profiles: UsageProfile[] = [],
): ExpenseCategoryRow[] {
  const totals = new Map<string, number>();
  for (const line of ledger) {
    if (line.ya !== DEFAULT_YA || line.kind !== "business_expense") continue;
    const category = expenseHeadCategory(line);
    const amount = splitLine(line, profiles).business_amount;
    totals.set(category, round2((totals.get(category) ?? 0) + amount));
  }
  return [...totals.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => a.category.localeCompare(b.category));
}

export function selfBilledExpenseSchedule(
  ledger: TaxLedgerLine[],
  invoices: StatementSelfBilledSource[],
): SelfBilledExpenseScheduleRow[] {
  return ledger
    .filter(
      (line) =>
        line.ya === DEFAULT_YA &&
        line.kind === "business_expense" &&
        line.source_document_id,
    )
    .map((line) => {
      const invoice = invoices.find((item) => item.id === line.source_document_id);
      return {
        date: line.date,
        reference: invoice?.number || line.description,
        supplier: invoice?.supplier_name || "",
        description: statementExpenseDescription(line, invoices),
        amount: line.amount,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference));
}

export function statementComplianceNotes(
  schedule: SelfBilledExpenseScheduleRow[],
): string[] {
  const notes =
    schedule.length === 0
      ? []
      : [
          "Expense lines show the nature of the cost. Self-billed invoice numbers are kept on the ledger, vault, and self-billed expense schedule.",
        ];
  for (const row of schedule) {
    if (!looksLikeMotorVehicle(row.description)) continue;
    notes.push(
      `${row.description} (${row.reference}, ${formatStatementAmount(row.amount)}) appears to be a motor vehicle. Capital expenditure is not deductible as a revenue expense. Review whether it should be capitalised and claimed by capital allowance before filing.`,
    );
  }
  return notes;
}

function businessYearNotes(businessYear: BusinessYear): string[] {
  const notes: string[] = [];
  const unlinked = businessYear.totals.unlinked_capital_purchases;
  if (unlinked > 0) {
    notes.push(
      `Capital purchases of ${formatStatementAmount(unlinked)} are not in the asset register. They are shown at cost with no depreciation and no capital allowance. Add them to the asset register to claim capital allowance.`,
    );
  }
  if (businessYear.capitalAllowanceSource === "manual_override") {
    notes.push(
      `Capital allowance of ${formatStatementAmount(businessYear.capitalAllowance)} is a figure typed in without an asset register, so it cannot be checked. Add the assets to the register to calculate it.`,
    );
  }
  if (businessYear.openingAssetsMismatch) {
    notes.push(
      `Opening fixed assets in the books (${formatStatementAmount(businessYear.openingAssetsMismatch.books)}) differ from the asset register (${formatStatementAmount(businessYear.openingAssetsMismatch.register)}). The register figure is used.`,
    );
  }
  if (businessYear.totals.unconfirmed_share_lines > 0) {
    notes.push(
      `${businessYear.totals.unconfirmed_share_lines} mixed-use expense line(s) have no confirmed business share for this year. They are claimed in full until a usage profile is set.`,
    );
  }
  const names = new Map(businessYear.assets.rows.map((row) => [row.asset.id, row.asset.name]));
  for (const warning of businessYear.assets.warnings) {
    notes.push(`${names.get(warning.asset_id) ?? "Asset"}: ${warning.message}`);
  }
  return notes;
}

export function incomeCategoriesFromLedger(
  ledger: TaxState["ledger"],
): ExpenseCategoryRow[] {
  const grouped = groupLedger(ledger, "business_income", "Sales");
  const total = grouped.reduce((sum, row) => sum + row.amount, 0);
  return total === 0 ? [] : [{ category: "Sales", amount: total }];
}

function line(
  label: string,
  current: number | null,
  kind: StatementLineKind,
  comparative: number | null = null,
  indent = 0,
): StatementLine {
  return { label, current, comparative, kind, indent };
}

function monthPrefix(ya: number): string {
  return `${ya}-12`;
}

function inMonth(item: TaxLedgerLine): boolean {
  return item.ya === DEFAULT_YA && item.date.startsWith(monthPrefix(DEFAULT_YA));
}

function sumMonth(
  ledger: TaxLedgerLine[],
  kind: TaxLedgerLine["kind"],
  description?: string,
  profiles: UsageProfile[] = [],
): number {
  return round2(
    ledger
      .filter((item) => {
        if (item.kind !== kind || !inMonth(item)) return false;
        if (description == null) return true;
        if (kind === "business_expense") {
          return expenseHeadCategory(item) === description;
        }
        return (item.description.trim() || "") === description;
      })
      .reduce(
        (sum, item) =>
          sum + (kind === "business_expense" ? splitLine(item, profiles).business_amount : item.amount),
        0,
      ),
  );
}

function pushTb(
  rows: TrialBalanceRow[],
  code: string,
  description: string,
  debit: number,
  credit: number,
  mtdDebit = 0,
  mtdCredit = 0,
) {
  if (
    debit === 0 &&
    credit === 0 &&
    mtdDebit === 0 &&
    mtdCredit === 0
  ) {
    return;
  }
  rows.push({
    code,
    description,
    ytdDebit: debit,
    ytdCredit: credit,
    mtdDebit,
    mtdCredit,
  });
}

function pushSigned(
  rows: TrialBalanceRow[],
  code: string,
  description: string,
  debitBalance: number,
) {
  pushTb(
    rows,
    code,
    description,
    debitBalance > 0 ? debitBalance : 0,
    debitBalance < 0 ? Math.abs(debitBalance) : 0,
  );
}

function fixedAssetTotals(businessYear: BusinessYear) {
  const cost = businessYear.assets.by_class.reduce((sum, row) => sum + row.closing_cost, 0);
  const accumulated = businessYear.assets.by_class.reduce(
    (sum, row) => sum + row.closing_accumulated,
    0,
  );
  return {
    cost: round2(cost + businessYear.unregisteredFixedAssets),
    accumulated: round2(accumulated),
  };
}

export function buildTrialBalance(input: {
  books: TaxBooks;
  statements: StatementResult;
  businessYear: BusinessYear;
  incomeCategories: ExpenseCategoryRow[];
  expenseCategories: ExpenseCategoryRow[];
  ledger: TaxLedgerLine[];
  profiles: UsageProfile[];
}): TrialBalance {
  const rows: TrialBalanceRow[] = [];
  const { statements, businessYear } = input;
  const cash = statements.balance_sheet.cash;
  const assets = businessYear.assets;
  const fixed = fixedAssetTotals(businessYear);

  pushTb(rows, "1000/000", "CAPITAL", 0, input.books.opening_capital);
  pushTb(rows, "1010/000", "CAPITAL INTRODUCED", 0, statements.capital_account.capital_introduced);
  pushTb(
    rows,
    "1050/000",
    "DRAWINGS",
    statements.capital_account.drawings,
    0,
    sumMonth(input.ledger, "drawing"),
    0,
  );
  pushSigned(rows, "2000/000", "FIXED ASSETS AT COST", fixed.cost);
  pushTb(rows, "2050/000", "ACCUMULATED DEPRECIATION", 0, fixed.accumulated);
  pushSigned(rows, "3000/000", "TRADE DEBTORS", statements.balance_sheet.receivables);
  pushSigned(rows, "3005/000", "INVESTMENTS", statements.balance_sheet.investments);
  if (statements.capital_account.other_receipts !== 0) {
    pushTb(rows, "1020/000", "OTHER RECEIPTS (NON-BUSINESS)", 0, statements.capital_account.other_receipts);
  }

  const mtdCash = round2(
    input.ledger
      .filter(inMonth)
      .reduce((sum, item) => {
        if (
          item.kind === "business_income" ||
          item.kind === "capital_introduced" ||
          (item.kind === "other_income" && item.source === "bank_statement")
        ) {
          return sum + item.amount;
        }
        if (
          item.kind === "business_expense" ||
          item.kind === "drawing" ||
          item.kind === "hp_instalment" ||
          item.kind === "investment" ||
          (item.kind === "capital_purchase" && !item.asset_id)
        ) {
          return sum - item.amount;
        }
        return sum;
      }, 0),
  );
  const mtdCashDebit = mtdCash > 0 ? mtdCash : 0;
  const mtdCashCredit = mtdCash < 0 ? Math.abs(mtdCash) : 0;
  if (cash > 0) {
    pushTb(rows, "3010/000", "CASH AT BANK", cash, 0, mtdCashDebit, mtdCashCredit);
  } else if (cash < 0) {
    pushTb(
      rows,
      "3015/000",
      "BANK OVERDRAFT",
      0,
      Math.abs(cash),
      mtdCashDebit,
      mtdCashCredit,
    );
  } else if (mtdCash !== 0) {
    pushTb(rows, "3010/000", "CASH AT BANK", 0, 0, mtdCashDebit, mtdCashCredit);
  }
  pushSigned(rows, "4000/000", "TRADE CREDITORS", -statements.balance_sheet.payables);
  pushTb(rows, "4100/000", "HIRE PURCHASE CREDITORS", 0, assets.hp_closing_liability);

  const sales = input.incomeCategories.reduce((sum, row) => sum + row.amount, 0);
  if (sales !== 0) {
    pushTb(
      rows,
      "5000/000",
      "SALES",
      0,
      sales,
      0,
      sumMonth(input.ledger, "business_income"),
    );
  }
  pushTb(rows, "5100/000", "GAIN ON DISPOSAL OF FIXED ASSETS", 0, assets.disposal_gains);

  input.expenseCategories.forEach((row, index) => {
    const code = `6000/${String(index + 1).padStart(3, "0")}`;
    pushTb(
      rows,
      code,
      row.category.toUpperCase(),
      row.amount,
      0,
      sumMonth(input.ledger, "business_expense", row.category, input.profiles),
      0,
    );
  });
  pushTb(rows, "6800/000", "HIRE PURCHASE INTEREST", assets.hp_interest_business, 0);
  pushTb(rows, "6900/000", "DEPRECIATION", assets.depreciation, 0);
  pushTb(rows, "6950/000", "LOSS ON DISPOSAL OF FIXED ASSETS", assets.disposal_losses, 0);

  const ytdDebit = round2(rows.reduce((sum, row) => sum + row.ytdDebit, 0));
  const ytdCredit = round2(rows.reduce((sum, row) => sum + row.ytdCredit, 0));
  const mtdDebit = round2(rows.reduce((sum, row) => sum + row.mtdDebit, 0));
  const mtdCredit = round2(rows.reduce((sum, row) => sum + row.mtdCredit, 0));

  return {
    rows,
    ytdDebit,
    ytdCredit,
    mtdDebit,
    mtdCredit,
    balanced: Math.abs(ytdDebit - ytdCredit) < 0.005,
  };
}

function buildProfitAndLoss(input: {
  incomeCategories: ExpenseCategoryRow[];
  expenseCategories: ExpenseCategoryRow[];
  statements: StatementResult;
}): StatementLine[] {
  const pl = input.statements.profit_and_loss;
  const capital = input.statements.capital_account;
  const lines: StatementLine[] = [line("SALES", null, "section")];
  if (input.incomeCategories.length === 0) {
    lines.push(line("SALES", 0, "item", null, 1));
  } else {
    for (const row of input.incomeCategories) {
      lines.push(line(row.category.toUpperCase(), row.amount, "item", null, 1));
    }
  }
  lines.push(line("TOTAL SALES", pl.business_income, "subtotal"));
  if (pl.disposal_gains !== 0) {
    lines.push(line("OTHER INCOME", null, "section"));
    lines.push(line("GAIN ON DISPOSAL OF FIXED ASSETS", pl.disposal_gains, "item", null, 1));
  }
  lines.push(line("EXPENSES", null, "section"));
  if (input.expenseCategories.length === 0 && pl.business_expenses === 0) {
    lines.push(line("ALLOWABLE EXPENSES", 0, "item", null, 1));
  } else {
    for (const row of input.expenseCategories) {
      lines.push(line(row.category.toUpperCase(), row.amount, "item", null, 1));
    }
  }
  if (pl.hp_interest !== 0) {
    lines.push(line("HIRE PURCHASE INTEREST", pl.hp_interest, "item", null, 1));
  }
  if (pl.depreciation !== 0) {
    lines.push(line("DEPRECIATION", pl.depreciation, "item", null, 1));
  }
  if (pl.disposal_losses !== 0) {
    lines.push(line("LOSS ON DISPOSAL OF FIXED ASSETS", pl.disposal_losses, "item", null, 1));
  }
  const totalCharges = round2(
    pl.business_expenses + pl.hp_interest + pl.depreciation + pl.disposal_losses,
  );
  lines.push(line("TOTAL EXPENSES", totalCharges, "subtotal"));
  lines.push(line("NET PROFIT/(LOSS)", pl.net_profit, "total"));
  lines.push(line("CAPITAL BROUGHT FORWARD", capital.opening_capital, "item"));
  if (capital.capital_introduced !== 0) {
    lines.push(line("CAPITAL INTRODUCED", capital.capital_introduced, "item"));
  }
  if (capital.other_receipts !== 0) {
    lines.push(line("OTHER RECEIPTS (NON-BUSINESS)", capital.other_receipts, "item"));
  }
  lines.push(line("NET PROFIT/(LOSS)", pl.net_profit, "item"));
  if (capital.drawings !== 0) {
    lines.push(line("DRAWINGS", -capital.drawings, "item"));
  }
  lines.push(line("CAPITAL CARRIED FORWARD", capital.closing_capital, "grand"));
  if (capital.private_use !== 0) {
    lines.push(
      line(
        `The private share of mixed-use costs (${formatStatementAmount(capital.private_use)}) is treated as drawings, not as a business expense.`,
        null,
        "note",
      ),
    );
  }
  return lines;
}

function openingHpSplit(state: TaxState, businessYear: BusinessYear) {
  const opening = businessYear.assets.hp_opening_liability;
  if (opening === 0) return { within: 0, after: 0 };
  const prior = assetYearSummary(state.assets, state.usageProfiles, state.ledger, DEFAULT_YA - 1);
  if (Math.abs(prior.hp_closing_liability - opening) < 0.005) {
    return { within: prior.hp_due_within_12_months, after: prior.hp_due_after_12_months };
  }
  return { within: 0, after: opening };
}

function buildBalanceSheet(input: {
  state: TaxState;
  books: TaxBooks;
  statements: StatementResult;
  businessYear: BusinessYear;
}): StatementLine[] {
  const { statements, businessYear } = input;
  const assets = businessYear.assets;
  const cash = statements.balance_sheet.cash;
  const openingCash = input.books.opening_cash;
  const openingFixed = businessYear.statementInput.opening_fixed_assets;
  const openingHp = openingHpSplit(input.state, businessYear);

  const investments = statements.balance_sheet.investments;
  const currentAssets = Math.max(cash, 0) + statements.balance_sheet.receivables + investments;
  const openingCurrentAssets =
    Math.max(openingCash, 0) + input.books.opening_receivables;
  const currentLiabilities =
    statements.balance_sheet.payables + Math.max(-cash, 0) + assets.hp_due_within_12_months;
  const openingCurrentLiabilities =
    input.books.opening_payables + Math.max(-openingCash, 0) + openingHp.within;
  const netCurrent = round2(currentAssets - currentLiabilities);
  const openingNetCurrent = round2(openingCurrentAssets - openingCurrentLiabilities);
  const netAssets = round2(
    statements.balance_sheet.assets + netCurrent - assets.hp_due_after_12_months,
  );
  const openingNetAssets = round2(openingFixed + openingNetCurrent - openingHp.after);

  const lines: StatementLine[] = [line("FIXED ASSETS (NET BOOK VALUE)", null, "section")];
  for (const row of assets.by_class) {
    lines.push(
      line(
        ASSET_CLASS_STATEMENT_LABELS[row.asset_class],
        row.closing_nbv,
        "item",
        row.opening_nbv,
        1,
      ),
    );
  }
  const legacyOpening = round2(openingFixed - assets.opening_nbv);
  if (businessYear.unregisteredFixedAssets !== 0 || legacyOpening !== 0) {
    lines.push(
      line(
        assets.by_class.length > 0 ? "OTHER FIXED ASSETS (NOT IN REGISTER)" : "FIXED ASSETS",
        businessYear.unregisteredFixedAssets,
        "item",
        legacyOpening,
        1,
      ),
    );
  }
  if (assets.by_class.length === 0 && businessYear.unregisteredFixedAssets === 0 && legacyOpening === 0) {
    lines.push(line("FIXED ASSETS", 0, "item", 0, 1));
  }
  lines.push(
    line("TOTAL FIXED ASSETS", statements.balance_sheet.assets, "subtotal", openingFixed),
    line("CURRENT ASSETS", null, "section"),
    line(
      "TRADE DEBTORS",
      statements.balance_sheet.receivables,
      "item",
      input.books.opening_receivables,
      1,
    ),
  );
  if (investments !== 0) {
    lines.push(line("INVESTMENTS (AT COST)", investments, "item", 0, 1));
  }
  if (cash >= 0 || openingCash >= 0) {
    lines.push(line("CASH AT BANK", Math.max(cash, 0), "item", Math.max(openingCash, 0), 1));
  }
  lines.push(
    line("TOTAL CURRENT ASSETS", currentAssets, "subtotal", openingCurrentAssets),
    line("CURRENT LIABILITIES", null, "section"),
    line(
      "TRADE CREDITORS",
      statements.balance_sheet.payables,
      "item",
      input.books.opening_payables,
      1,
    ),
  );
  if (cash < 0 || openingCash < 0) {
    lines.push(line("BANK OVERDRAFT", Math.max(-cash, 0), "item", Math.max(-openingCash, 0), 1));
  }
  if (assets.hp_due_within_12_months !== 0 || openingHp.within !== 0) {
    lines.push(
      line(
        "HIRE PURCHASE CREDITORS (DUE WITHIN 12 MONTHS)",
        assets.hp_due_within_12_months,
        "item",
        openingHp.within,
        1,
      ),
    );
  }
  lines.push(
    line("TOTAL CURRENT LIABILITIES", currentLiabilities, "subtotal", openingCurrentLiabilities),
    line("NET CURRENT ASSETS", netCurrent, "total", openingNetCurrent),
  );
  if (assets.hp_due_after_12_months !== 0 || openingHp.after !== 0) {
    lines.push(
      line("NON-CURRENT LIABILITIES", null, "section"),
      line(
        "HIRE PURCHASE CREDITORS (DUE AFTER 12 MONTHS)",
        -assets.hp_due_after_12_months,
        "item",
        -openingHp.after,
        1,
      ),
    );
  }
  lines.push(
    line("NET ASSETS", netAssets, "grand", openingNetAssets),
    line("FINANCED BY", null, "section"),
    line("CAPITAL", null, "section"),
    line(
      "CAPITAL ACCOUNT",
      statements.capital_account.closing_capital,
      "item",
      input.books.opening_capital,
      1,
    ),
    line(
      "TOTAL CAPITAL",
      statements.capital_account.closing_capital,
      "grand",
      input.books.opening_capital,
    ),
  );
  return lines;
}

function buildCapitalAccount(statements: StatementResult): StatementLine[] {
  const capital = statements.capital_account;
  const lines = [line("OPENING CAPITAL", capital.opening_capital, "item")];
  if (capital.capital_introduced !== 0) {
    lines.push(line("CAPITAL INTRODUCED", capital.capital_introduced, "item"));
  }
  if (capital.other_receipts !== 0) {
    lines.push(line("OTHER RECEIPTS (NON-BUSINESS)", capital.other_receipts, "item"));
  }
  lines.push(line("NET PROFIT/(LOSS)", capital.net_profit, "item"));
  if (capital.private_use !== 0) {
    lines.push(line("LESS: DRAWINGS", null, "section"));
    lines.push(line("CASH DRAWINGS", -capital.cash_drawings, "item", null, 1));
    lines.push(line("PRIVATE SHARE OF BUSINESS COSTS", -capital.private_use, "item", null, 1));
    lines.push(line("TOTAL DRAWINGS", -capital.drawings, "subtotal"));
  } else {
    lines.push(line("DRAWINGS", -capital.drawings, "item"));
  }
  lines.push(line("CLOSING CAPITAL", capital.closing_capital, "grand"));
  return lines;
}

function buildTaxComputation(input: {
  statements: StatementResult;
  businessYear: BusinessYear;
  computation: TaxComputationResult | null;
  employmentIncome: number;
  otherIncome: number;
}): StatementLine[] {
  const pl = input.statements.profit_and_loss;
  const figures = input.businessYear.computation;
  const lines: StatementLine[] = [
    line("NET PROFIT/(LOSS) AS PER ACCOUNTS", pl.net_profit, "item"),
  ];
  const addBacks: [string, number][] = [
    ["DEPRECIATION", pl.depreciation],
    ["LOSS ON DISPOSAL OF FIXED ASSETS", pl.disposal_losses],
    ["NON-DEDUCTIBLE EXPENSES", figures.non_deductible],
  ];
  const visibleAddBacks = addBacks.filter(([, amount]) => amount !== 0);
  if (visibleAddBacks.length > 0) {
    lines.push(line("ADD: EXPENSES NOT ALLOWED FOR TAX", null, "section"));
    for (const [label, amount] of visibleAddBacks) {
      lines.push(line(label, amount, "item", null, 1));
    }
  }
  if (pl.disposal_gains !== 0) {
    lines.push(line("LESS: INCOME NOT TAXABLE", null, "section"));
    lines.push(line("GAIN ON DISPOSAL OF FIXED ASSETS", -pl.disposal_gains, "item", null, 1));
  }
  const adjustedBeforeBalancing = round2(
    pl.net_profit + pl.depreciation + pl.disposal_losses + figures.non_deductible - pl.disposal_gains,
  );
  if (figures.balancing_charge !== 0) {
    lines.push(line("ADD: BALANCING CHARGE", figures.balancing_charge, "item", null, 1));
  }
  if (figures.balancing_allowance !== 0) {
    lines.push(line("LESS: BALANCING ALLOWANCE", -figures.balancing_allowance, "item", null, 1));
  }
  const adjusted =
    input.computation?.adjusted_income ??
    round2(adjustedBeforeBalancing + figures.balancing_charge - figures.balancing_allowance);
  lines.push(line("ADJUSTED INCOME/(LOSS)", adjusted, "total"));

  const caAvailable =
    input.computation?.ca_available ??
    round2(figures.capital_allowance + figures.unabsorbed_ca_brought_forward);
  const caUsed = input.computation?.ca_used ?? Math.min(caAvailable, Math.max(adjusted, 0));
  const caCarried =
    input.computation?.unabsorbed_ca_carried_forward ?? round2(caAvailable - caUsed);
  if (caAvailable !== 0) {
    lines.push(line("CAPITAL ALLOWANCE", null, "section"));
    if (figures.unabsorbed_ca_brought_forward !== 0) {
      lines.push(
        line("UNABSORBED BROUGHT FORWARD", figures.unabsorbed_ca_brought_forward, "item", null, 1),
      );
    }
    lines.push(line("FOR THE YEAR (SCHEDULE CA)", figures.capital_allowance, "item", null, 1));
    lines.push(line("LESS: ABSORBED THIS YEAR", -caUsed, "subtotal", null, 1));
  }
  const statutory = input.computation?.business_profit ?? round2(Math.max(adjusted, 0) - caUsed);
  lines.push(line("STATUTORY INCOME FROM BUSINESS", statutory, "total"));
  if (caCarried > 0) {
    lines.push(
      line(
        `Unabsorbed capital allowance of ${formatStatementAmount(caCarried)} is carried forward to YA ${DEFAULT_YA + 1}. Capital allowance cannot create a loss.`,
        null,
        "note",
      ),
    );
  }
  if (adjusted < 0) {
    lines.push(
      line(
        `The adjusted business loss of ${formatStatementAmount(-adjusted)} is set off against other income this year; any balance is carried forward.`,
        null,
        "note",
      ),
    );
  }

  if (!input.computation) {
    lines.push(
      line(
        "Tax computation will appear when the YA file is ready.",
        null,
        "note",
      ),
    );
    return lines;
  }

  const computation = input.computation;
  if (input.employmentIncome !== 0) {
    lines.push(line("EMPLOYMENT INCOME", input.employmentIncome, "item"));
  }
  if (input.otherIncome !== 0) {
    lines.push(line("OTHER INCOME", input.otherIncome, "item"));
  }
  if (computation.exempt_income !== 0) {
    lines.push(
      line(
        "EXEMPT RESIDENT-COMPANY DIVIDENDS",
        computation.exempt_income,
        "item",
      ),
    );
  }
  lines.push(line("AGGREGATE INCOME", computation.aggregate_income, "total"));
  if (computation.donations_allowed !== 0) {
    lines.push(
      line("LESS: DONATIONS ALLOWED", -computation.donations_allowed, "item"),
    );
  }
  const reliefEntries = Object.entries(computation.reliefs.claimed).filter(
    ([, amount]) => amount > 0,
  );
  if (reliefEntries.length > 0) {
    lines.push(line("LESS: RELIEFS", null, "section"));
    for (const [key, amount] of reliefEntries) {
      lines.push(
        line(reliefLabel(key).toUpperCase(), -amount, "item", null, 1),
      );
    }
    lines.push(line("TOTAL RELIEFS", -computation.relief_total, "subtotal"));
  }
  lines.push(line("CHARGEABLE INCOME", computation.chargeable_income, "grand"));
  lines.push(line("TAX CHARGED", computation.tax_charged, "item"));
  if (computation.dividend_tax !== 0) {
    lines.push(
      line("TAX ON RESIDENT-COMPANY DIVIDENDS", computation.dividend_tax, "item"),
    );
  }
  if (computation.rebate !== 0) {
    lines.push(line("LESS: REBATE", -computation.rebate, "item"));
  }
  if (computation.zakat !== 0) {
    lines.push(line("LESS: ZAKAT", -computation.zakat, "item"));
  }
  if (computation.pcb !== 0) {
    lines.push(line("LESS: PCB", -computation.pcb, "item"));
  }
  if (computation.tax_refund > 0) {
    lines.push(line("TAX REFUNDABLE", computation.tax_refund, "grand"));
  } else {
    lines.push(line("TAX PAYABLE", computation.tax_payable, "grand"));
  }
  return lines;
}

function pctLabel(pct: number): string {
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2)}%`;
}

function buildCapitalAllowance(businessYear: BusinessYear): StatementLine[] {
  const rows = businessYear.assets.rows.filter((row) => row.capital_allowance);
  if (rows.length === 0) {
    const lines = [line("CAPITAL ALLOWANCE CLAIMED", businessYear.capitalAllowance, "total")];
    lines.push(
      line(
        businessYear.capitalAllowanceSource === "manual_override"
          ? "This figure was typed in without an asset register and cannot be checked. Add the assets to the register for a full Schedule CA."
          : "No assets are in the register for this year. Add business assets to the register to claim capital allowance.",
        null,
        "note",
      ),
    );
    return lines;
  }
  const lines: StatementLine[] = [];
  for (const row of rows) {
    const ca = row.capital_allowance!;
    const asset = row.asset;
    lines.push(
      line(
        `${asset.name.toUpperCase()} (${ASSET_CLASS_STATEMENT_LABELS[asset.asset_class]}, ACQUIRED ${asset.acquired_on})`,
        null,
        "section",
      ),
    );
    lines.push(line("COST", asset.cost, "item", null, 1));
    const ratio = qualifyingRatio(asset);
    if (ratio < 1) {
      lines.push(
        line(
          `QUALIFYING COST (CAPPED AT ${formatStatementAmount(round2(asset.cost * ratio))})`,
          round2(asset.cost * ratio),
          "item",
          null,
          1,
        ),
      );
    }
    lines.push(line("RESIDUAL EXPENDITURE BROUGHT FORWARD", ca.residual_brought_forward, "item", null, 1));
    if (ca.qualifying_cost_this_year !== 0) {
      lines.push(line("QUALIFYING EXPENDITURE THIS YEAR", ca.qualifying_cost_this_year, "item", null, 1));
    }
    if (ca.small_value !== 0) {
      lines.push(line("SMALL VALUE ASSET ALLOWANCE (100%)", -ca.small_value, "item", null, 1));
    }
    if (ca.ia !== 0) lines.push(line("INITIAL ALLOWANCE", -ca.ia, "item", null, 1));
    if (ca.aa !== 0) lines.push(line("ANNUAL ALLOWANCE", -ca.aa, "item", null, 1));
    if (ca.disposal_value !== 0) {
      lines.push(line("DISPOSAL VALUE", -ca.disposal_value, "item", null, 1));
    }
    if (ca.balancing_allowance !== 0) {
      lines.push(line("BALANCING ALLOWANCE", ca.balancing_allowance, "item", null, 1));
    }
    if (ca.balancing_charge !== 0) {
      lines.push(line("BALANCING CHARGE", ca.balancing_charge, "item", null, 1));
    }
    lines.push(line("RESIDUAL EXPENDITURE CARRIED FORWARD", ca.residual_carried_forward, "subtotal", null, 1));
    lines.push(
      line(
        `CLAIMABLE AT ${pctLabel(ca.business_pct)} BUSINESS USE${ca.business_pct_confirmed ? "" : " (NOT CONFIRMED FOR THIS YEAR)"}`,
        ca.claimable,
        "total",
        null,
        1,
      ),
    );
  }
  lines.push(
    line("TOTAL CAPITAL ALLOWANCE FOR THE YEAR", businessYear.assets.capital_allowance_claimable, "grand"),
  );
  if (businessYear.totals.unlinked_capital_purchases > 0) {
    lines.push(
      line(
        `Capital purchases of ${formatStatementAmount(businessYear.totals.unlinked_capital_purchases)} are not in the register and earn no capital allowance yet.`,
        null,
        "note",
      ),
    );
  }
  return lines;
}

function buildFixedAssets(businessYear: BusinessYear): StatementLine[] {
  const lines: StatementLine[] = [];
  for (const row of businessYear.assets.by_class) {
    lines.push(line(ASSET_CLASS_STATEMENT_LABELS[row.asset_class], null, "section"));
    lines.push(line("COST BROUGHT FORWARD", row.opening_cost, "item", null, 1));
    if (row.additions !== 0) lines.push(line("ADDITIONS", row.additions, "item", null, 1));
    if (row.disposals_cost !== 0) lines.push(line("DISPOSALS", -row.disposals_cost, "item", null, 1));
    lines.push(line("COST CARRIED FORWARD", row.closing_cost, "subtotal", null, 1));
    lines.push(line("ACCUMULATED DEPRECIATION BROUGHT FORWARD", -row.opening_accumulated, "item", null, 1));
    lines.push(line("CHARGE FOR THE YEAR", -row.charge, "item", null, 1));
    if (row.disposal_accumulated !== 0) {
      lines.push(line("ON DISPOSALS", row.disposal_accumulated, "item", null, 1));
    }
    lines.push(line("ACCUMULATED DEPRECIATION CARRIED FORWARD", -row.closing_accumulated, "subtotal", null, 1));
    for (const assetRow of businessYear.assets.rows) {
      if (assetRow.asset.asset_class !== row.asset_class || !assetRow.depreciation) continue;
      lines.push(
        line(
          `${assetRow.asset.name.toUpperCase()} (${assetRow.asset.acquired_on}, ${assetRow.asset.depreciation.useful_life_years} YEARS)`,
          assetRow.depreciation.closing_nbv,
          "item",
          null,
          2,
        ),
      );
    }
    lines.push(line("NET BOOK VALUE", row.closing_nbv, "total", null, 1));
  }
  if (businessYear.unregisteredFixedAssets !== 0) {
    lines.push(line("OTHER FIXED ASSETS (NOT IN REGISTER)", null, "section"));
    lines.push(line("AT COST, NOT DEPRECIATED", businessYear.unregisteredFixedAssets, "total", null, 1));
  }
  lines.push(
    line("TOTAL NET BOOK VALUE CARRIED FORWARD", businessYear.statementInput.closing_fixed_assets, "grand"),
  );
  lines.push(
    line(
      "Depreciation is straight-line by month in the accounts. It is added back in the tax computation and replaced by capital allowance.",
      null,
      "note",
    ),
  );
  return lines;
}

function buildHirePurchase(businessYear: BusinessYear): StatementLine[] {
  const lines: StatementLine[] = [];
  for (const row of businessYear.assets.rows) {
    const hp = row.hire_purchase;
    if (!hp) continue;
    lines.push(line(row.asset.name.toUpperCase(), null, "section"));
    lines.push(line("BALANCE BROUGHT FORWARD", hp.opening_liability, "item", null, 1));
    if (hp.drawn !== 0) lines.push(line("AMOUNT FINANCED", hp.drawn, "item", null, 1));
    lines.push(line("PRINCIPAL REPAID", -hp.principal_paid, "item", null, 1));
    lines.push(line("BALANCE CARRIED FORWARD", hp.closing_liability, "subtotal", null, 1));
    lines.push(line("DUE WITHIN 12 MONTHS", hp.due_within_12_months, "item", null, 2));
    lines.push(line("DUE AFTER 12 MONTHS", hp.due_after_12_months, "item", null, 2));
    lines.push(line("INSTALMENTS PAID", hp.instalments_paid_total, "item", null, 1));
    lines.push(
      line(
        `INTEREST (${pctLabel(row.business_pct)} BUSINESS)`,
        round2((hp.interest * row.business_pct) / 100),
        "item",
        null,
        1,
      ),
    );
    if (hp.mismatch) {
      lines.push(
        line(
          `${hp.instalments_recorded} of ${hp.instalments_expected} expected instalment(s) are recorded for this year.`,
          null,
          "note",
        ),
      );
    }
  }
  if (lines.length > 0) {
    lines.push(
      line("TOTAL HIRE PURCHASE CREDITORS", businessYear.assets.hp_closing_liability, "grand"),
    );
  }
  return lines;
}

function buildUsage(state: TaxState, ledger: TaxLedgerLine[]): StatementLine[] {
  const lines: StatementLine[] = [];
  for (const profile of state.usageProfiles) {
    const usage = profileUsage(profile, DEFAULT_YA);
    const entry = profile.years.find((item) => item.ya === DEFAULT_YA);
    let gross = 0;
    let business = 0;
    for (const item of ledger) {
      if (item.ya !== DEFAULT_YA || item.kind !== "business_expense") continue;
      const split = splitLine(item, state.usageProfiles);
      if (split.profile_id !== profile.id) continue;
      gross += item.amount;
      business += split.business_amount;
    }
    const asset = profile.asset_id
      ? state.assets.find((item) => item.id === profile.asset_id)
      : undefined;
    if (gross === 0 && !asset && !entry) continue;
    lines.push(
      line(
        `${profile.name.toUpperCase()} (${profileKindLabel(profile.kind).toUpperCase()})`,
        null,
        "section",
      ),
    );
    let basis = usage.confirmed
      ? `Business use ${pctLabel(usage.pct)}`
      : `Business use ${pctLabel(usage.pct)} — not confirmed for YA ${DEFAULT_YA}`;
    if (entry?.method === "odometer" && entry.odometer_end != null && entry.odometer_start != null) {
      basis += ` from odometer log: ${entry.business_km ?? 0} business km of ${entry.odometer_end - entry.odometer_start} km driven (${pctLabel(usageYearPct(entry))})`;
    } else if (entry) {
      basis += " as declared";
    }
    if (entry?.basis_note) basis += `. ${entry.basis_note}`;
    lines.push(line(`${basis}.`, null, "note"));
    if (gross !== 0) {
      lines.push(line("COSTS LINKED TO THIS PROFILE", round2(gross), "item", null, 1));
      lines.push(line("BUSINESS SHARE CLAIMED", round2(business), "item", null, 1));
      lines.push(line("PRIVATE SHARE TO DRAWINGS", round2(gross - business), "subtotal", null, 1));
    }
    if (asset) {
      const applied =
        asset.financing.type === "cash"
          ? "capital allowance"
          : "capital allowance and hire purchase interest";
      lines.push(line(`Also applied to ${applied} for ${asset.name}.`, null, "note"));
    }
  }
  return lines;
}

function sentenceCase(label: string): string {
  const lower = label.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function rmAmount(amount: number): string {
  return amount < 0 ? `-RM${formatStatementAmount(-amount)}` : `RM${formatStatementAmount(amount)}`;
}

function buildAccountNotes(input: {
  state: TaxState;
  books: TaxBooks;
  statements: StatementResult;
  businessYear: BusinessYear;
}): AccountNote[] {
  const { state, books, statements, businessYear } = input;
  const ya = DEFAULT_YA;
  const notes: AccountNote[] = [
    {
      title: "Basis of preparation",
      paragraphs: [
        `These are the unaudited accounts of a sole proprietorship for the year ended 31 December ${ya}, prepared from the business ledger under the historical cost convention.`,
        "Sales are recorded on the date of the invoice or receipt. Amounts still owed by customers or to suppliers at the year end are shown as trade debtors and trade creditors.",
        "Expenses show the business share of each cost. The private share is treated as drawings.",
      ],
    },
  ];

  const lives = new Map<TaxAsset["asset_class"], Set<number>>();
  for (const row of businessYear.assets.rows) {
    const set = lives.get(row.asset.asset_class) ?? new Set<number>();
    set.add(row.asset.depreciation.useful_life_years);
    lives.set(row.asset.asset_class, set);
  }
  if (businessYear.assets.by_class.length > 0) {
    notes.push({
      title: "Fixed assets and depreciation",
      paragraphs: [
        "Fixed assets are stated at cost less accumulated depreciation. Depreciation is charged on a straight-line basis by month, from the month of acquisition, over the useful life of each asset:",
      ],
      items: businessYear.assets.by_class.map((row) => {
        const years = [...(lives.get(row.asset_class) ?? [])].sort((a, b) => a - b);
        return `${sentenceCase(ASSET_CLASS_STATEMENT_LABELS[row.asset_class])}: ${years.join(" or ")} years`;
      }),
    });
  }

  if (businessYear.assets.rows.length > 0 || businessYear.capitalAllowance > 0) {
    notes.push({
      title: "Capital allowance",
      paragraphs: [
        "Depreciation is not deductible for tax. It is added back in the tax computation and replaced by capital allowance under Schedule 3 of the Income Tax Act 1967, restricted to the business share of each asset.",
        "Capital allowance cannot create or increase a business loss. Any amount not absorbed is carried forward to the following year for the same business.",
      ],
    });
  }

  const shared = state.usageProfiles.flatMap((profile) => {
    const entry = profile.years.find((item) => item.ya === ya);
    const usage = profileUsage(profile, ya);
    if (!entry && !profile.asset_id) return [];
    if (usage.pct >= 100) return [];
    const basis =
      entry?.method === "odometer" ? "from the odometer log" : usage.confirmed ? "declared" : "not confirmed for this year";
    return [`${profile.name}: ${pctLabel(usage.pct)} business use (${basis})`];
  });
  if (shared.length > 0) {
    notes.push({
      title: "Private use",
      paragraphs: [
        "Some assets and costs are used partly for private purposes. Only the business share of running costs and capital allowance is claimed:",
      ],
      items: shared,
    });
  }

  const introduced = statements.capital_account.capital_introduced;
  if (introduced !== 0) {
    notes.push({
      title: "Capital introduced",
      paragraphs: [
        `Capital introduced of ${rmAmount(introduced)} is money and assets the proprietor put into the business during the year, including assets paid for from personal funds.`,
      ],
    });
  }
  const otherReceipts = statements.capital_account.other_receipts;
  if (otherReceipts !== 0) {
    notes.push({
      title: "Other receipts",
      paragraphs: [
        `Other receipts of ${rmAmount(otherReceipts)} are non-business income, such as bank interest, credited to the business bank account. They belong to the proprietor and are added to capital, not to business profit.`,
      ],
    });
  }
  const investments = statements.balance_sheet.investments;
  if (investments !== 0) {
    notes.push({
      title: "Investments",
      paragraphs: [
        `Investments of ${rmAmount(investments)} were paid from the business bank account during the year and are shown at cost. They are not a business expense.`,
      ],
    });
  }

  const cash = statements.balance_sheet.cash;
  const bank = books.closing_bank_balance;
  let cashNote: string;
  if (bank == null) {
    cashNote = `Cash at bank of ${rmAmount(cash)} is worked out from the books and has not been agreed to a bank statement.`;
  } else if (Math.abs(bank - cash) < 0.005) {
    cashNote = `Cash at bank of ${rmAmount(cash)} agrees with the bank statement balance at 31 December ${ya}.`;
  } else {
    cashNote = `Cash at bank per the books is ${rmAmount(cash)}; the bank statement at 31 December ${ya} shows ${rmAmount(bank)}. The difference of ${rmAmount(Math.abs(round2(bank - cash)))} is not reconciled.`;
  }
  notes.push({ title: "Cash at bank", paragraphs: [cashNote] });
  return notes;
}

function buildDeclaration(input: {
  name: string;
  identityNumber: string;
  tradingName: string;
}): string[] {
  const who = input.name || "the proprietor";
  const id = input.identityNumber ? ` (identity no. ${input.identityNumber})` : "";
  return [
    `I, ${who}${id}, am the sole proprietor of ${input.tradingName || "the business"}.`,
    `I declare that the accounts for the year ended 31 December ${DEFAULT_YA} in this file are true and complete to the best of my knowledge, that they include all income of the business, and that the expenses claimed were incurred wholly and exclusively in producing that income.`,
    "I have kept the records and receipts that support these accounts and will keep them for seven years.",
  ];
}

export function buildStatementPack(
  state: TaxState,
  sources: StatementBuildSources = {},
): StatementPack | null {
  return buildStatementsPage(state, sources).pack;
}

export function buildStatementsPage(
  state: TaxState,
  sources: StatementBuildSources = {},
): StatementsPageModel {
  const invoices = sources.selfBilledInvoices ?? [];
  const statementLedger = ledgerForStatements(state.ledger, invoices);
  const year = yearForStatements(state);
  const form = year.form;
  const taxpayerName = state.profile?.full_name ?? "";
  const tin = state.profile?.tin ?? "";
  const context = buildYaTaxContext(state);

  if (form !== "B") {
    return {
      form,
      ya: DEFAULT_YA,
      applies: false,
      taxpayerName,
      tin,
      statements: null,
      expenseCategories: [],
      incomeCategories: [],
      pack: null,
      capitalAllowance: 0,
      capitalAllowanceSource: "none",
      drawings: 0,
      capitalPurchases: 0,
      books: null,
      computation: context.computation,
      businessYear: null,
      employmentIncome: context.employmentIncome,
      otherIncome: context.otherIncome,
      readiness: context.readiness,
      missedClaimFindings: context.missedClaims.findings,
    };
  }

  const books = state.books.find((item) => item.ya === DEFAULT_YA) ?? {
    ...EMPTY_BOOKS,
  };
  const businessYear = context.businessYear;
  const statements = businessYear.statements;
  const capitalPurchases = sumLedger(state, (item) => item.kind === "capital_purchase");

  const model: StatementsPageModel = {
    form,
    ya: DEFAULT_YA,
    applies: true,
    taxpayerName,
    tin,
    statements,
    expenseCategories: expenseCategoriesFromLedger(state.ledger, state.usageProfiles),
    incomeCategories: incomeCategoriesFromLedger(state.ledger),
    pack: null,
    capitalAllowance: businessYear.capitalAllowance,
    capitalAllowanceSource: businessYear.capitalAllowanceSource,
    drawings: statements.capital_account.drawings,
    capitalPurchases,
    books,
    computation: context.computation,
    businessYear,
    employmentIncome: context.employmentIncome,
    otherIncome: context.otherIncome,
    readiness: context.readiness,
    missedClaimFindings: context.missedClaims.findings,
  };
  const selfBilledExpenses = selfBilledExpenseSchedule(state.ledger, invoices);
  const complianceNotes = [
    ...statementComplianceNotes(selfBilledExpenses),
    ...businessYearNotes(businessYear),
  ];
  const profitAndLoss = buildProfitAndLoss({
    incomeCategories: model.incomeCategories,
    expenseCategories: model.expenseCategories,
    statements,
  });
  const taxComputation = buildTaxComputation({
    statements,
    businessYear,
    computation: context.computation,
    employmentIncome: context.employmentIncome,
    otherIncome: context.otherIncome,
  });
  const tradingName = sources.business?.name?.trim() ?? "";
  const identityNumber = state.profile?.mykad_or_passport ?? "";

  model.pack = {
    entityName: taxpayerName || "SOLE PROPRIETOR",
    tradingName,
    identityNumber,
    tin,
    ya: DEFAULT_YA,
    basisPeriod: `1 JANUARY ${DEFAULT_YA} TO 31 DECEMBER ${DEFAULT_YA}`,
    periodEnd: `31/12/${DEFAULT_YA}`,
    comparativePeriodEnd: `31/12/${DEFAULT_YA - 1}`,
    profitAndLoss,
    balanceSheet: buildBalanceSheet({ state, books, statements, businessYear }),
    capitalAccount: buildCapitalAccount(statements),
    trialBalance: buildTrialBalance({
      books,
      statements,
      businessYear,
      incomeCategories: model.incomeCategories,
      expenseCategories: model.expenseCategories,
      ledger: statementLedger,
      profiles: state.usageProfiles,
    }),
    taxComputation,
    capitalAllowance: buildCapitalAllowance(businessYear),
    fixedAssets: buildFixedAssets(businessYear),
    hirePurchase: buildHirePurchase(businessYear),
    usage: buildUsage(state, state.ledger),
    selfBilledExpenses,
    complianceNotes,
    accountNotes: buildAccountNotes({ state, books, statements, businessYear }),
    declaration: buildDeclaration({ name: taxpayerName, identityNumber, tradingName }),
  };
  return model;
}

/** Without a review the PDF is always marked as a draft. */
export function statementsPdfDataFromModel(
  model: StatementsPageModel,
  review?: Pick<SubmissionReview, "ready" | "blocking" | "warnings">,
) {
  if (!model.pack || !model.statements) return null;
  return {
    ya: model.ya,
    taxpayerName: model.taxpayerName,
    tin: model.tin,
    currency: "MYR",
    pack: model.pack,
    balanced: model.statements.balance_sheet.balanced,
    difference: model.statements.balance_sheet.difference,
    draft: !review?.ready,
    outstanding: review
      ? review.blocking.map((item) => item.message)
      : ["The submission review has not been run for this download."],
    toCheck: review ? review.warnings.map((item) => item.message) : [],
  };
}
