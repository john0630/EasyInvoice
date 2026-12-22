import {
  buildStatements,
  expenseHeadLabel,
  resolveTaxForm,
  type StatementResult,
  type TaxComputationResult,
  type TaxForm,
} from "@easy-invoice/tax";
import { buildYaTaxContext, reliefLabel } from "./taxDashboard";
import { DEFAULT_YA, emptyTaxYear } from "./taxProfileDefaults";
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
  selfBilledExpenses: SelfBilledExpenseScheduleRow[];
  complianceNotes: string[];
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
  drawings: number;
  capitalPurchases: number;
  books: TaxBooks | null;
  computation: TaxComputationResult | null;
  employmentIncome: number;
  otherIncome: number;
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

export function expenseCategoriesFromLedger(
  ledger: TaxState["ledger"],
  _invoices: StatementSelfBilledSource[] = [],
): ExpenseCategoryRow[] {
  const totals = new Map<string, number>();
  for (const line of ledger) {
    if (line.ya !== DEFAULT_YA || line.kind !== "business_expense") continue;
    const category = expenseHeadCategory(line);
    totals.set(category, (totals.get(category) ?? 0) + line.amount);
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

function sumMonth(
  ledger: TaxLedgerLine[],
  kind: TaxLedgerLine["kind"],
  description?: string,
): number {
  const prefix = monthPrefix(DEFAULT_YA);
  return ledger
    .filter((item) => {
      if (item.ya !== DEFAULT_YA || item.kind !== kind) return false;
      if (!item.date.startsWith(prefix)) return false;
      if (description == null) return true;
      if (kind === "business_expense") {
        return expenseHeadCategory(item) === description;
      }
      return (item.description.trim() || "") === description;
    })
    .reduce((sum, item) => sum + item.amount, 0);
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

export function buildTrialBalance(input: {
  books: TaxBooks;
  statements: StatementResult;
  incomeCategories: ExpenseCategoryRow[];
  expenseCategories: ExpenseCategoryRow[];
  drawings: number;
  capitalAllowance: number;
  ledger: TaxLedgerLine[];
}): TrialBalance {
  const rows: TrialBalanceRow[] = [];
  const cash = input.statements.balance_sheet.cash;
  const assets = input.statements.balance_sheet.assets;

  pushTb(rows, "1000/000", "CAPITAL", 0, input.books.opening_capital);
  if (input.drawings > 0) {
    pushTb(
      rows,
      "1050/000",
      "DRAWINGS",
      input.drawings,
      0,
      sumMonth(input.ledger, "drawing"),
      0,
    );
  }
  if (assets > 0) {
    pushTb(rows, "2000/000", "FIXED ASSETS", assets, 0);
  } else if (assets < 0) {
    pushTb(rows, "2000/000", "FIXED ASSETS", 0, Math.abs(assets));
  }
  if (input.statements.balance_sheet.receivables !== 0) {
    const rec = input.statements.balance_sheet.receivables;
    pushTb(
      rows,
      "3000/000",
      "TRADE DEBTORS",
      rec > 0 ? rec : 0,
      rec < 0 ? Math.abs(rec) : 0,
    );
  }
  const mtdCash =
    sumMonth(input.ledger, "business_income") -
    sumMonth(input.ledger, "business_expense") -
    sumMonth(input.ledger, "capital_purchase") -
    sumMonth(input.ledger, "drawing");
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
  if (input.statements.balance_sheet.payables !== 0) {
    const pay = input.statements.balance_sheet.payables;
    pushTb(
      rows,
      "4000/000",
      "TRADE CREDITORS",
      pay < 0 ? Math.abs(pay) : 0,
      pay > 0 ? pay : 0,
    );
  }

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

  input.expenseCategories.forEach((row, index) => {
    const code = `6000/${String(index + 1).padStart(3, "0")}`;
    pushTb(
      rows,
      code,
      row.category.toUpperCase(),
      row.amount,
      0,
      sumMonth(input.ledger, "business_expense", row.category),
      0,
    );
  });
  if (input.capitalAllowance !== 0) {
    pushTb(
      rows,
      "9000/000",
      "CAPITAL ALLOWANCE",
      input.capitalAllowance > 0 ? input.capitalAllowance : 0,
      input.capitalAllowance < 0 ? Math.abs(input.capitalAllowance) : 0,
    );
  }

  const ytdDebit = rows.reduce((sum, row) => sum + row.ytdDebit, 0);
  const ytdCredit = rows.reduce((sum, row) => sum + row.ytdCredit, 0);
  const mtdDebit = rows.reduce((sum, row) => sum + row.mtdDebit, 0);
  const mtdCredit = rows.reduce((sum, row) => sum + row.mtdCredit, 0);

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
  capitalAllowance: number;
  drawings: number;
  openingCapital: number;
}): StatementLine[] {
  const lines: StatementLine[] = [line("SALES", null, "section")];
  if (input.incomeCategories.length === 0) {
    lines.push(line("SALES", 0, "item", null, 1));
  } else {
    for (const row of input.incomeCategories) {
      lines.push(line(row.category.toUpperCase(), row.amount, "item", null, 1));
    }
  }
  lines.push(
    line("TOTAL SALES", input.statements.profit_and_loss.business_income, "subtotal"),
  );
  lines.push(line("EXPENSES", null, "section"));
  if (input.expenseCategories.length === 0) {
    lines.push(line("ALLOWABLE EXPENSES", 0, "item", null, 1));
  } else {
    for (const row of input.expenseCategories) {
      lines.push(line(row.category.toUpperCase(), row.amount, "item", null, 1));
    }
  }
  if (input.capitalAllowance !== 0) {
    lines.push(
      line("CAPITAL ALLOWANCE", input.capitalAllowance, "item", null, 1),
    );
  }
  const totalCharges =
    input.statements.profit_and_loss.business_expenses + input.capitalAllowance;
  lines.push(line("TOTAL EXPENSES", totalCharges, "subtotal"));
  lines.push(
    line(
      "NET PROFIT/(LOSS)",
      input.statements.profit_and_loss.net_profit,
      "total",
    ),
  );
  lines.push(line("CAPITAL BROUGHT FORWARD", input.openingCapital, "item"));
  lines.push(
    line("NET PROFIT/(LOSS)", input.statements.profit_and_loss.net_profit, "item"),
  );
  if (input.drawings !== 0) {
    lines.push(line("DRAWINGS", -input.drawings, "item"));
  }
  lines.push(
    line(
      "CAPITAL CARRIED FORWARD",
      input.statements.capital_account.closing_capital,
      "grand",
    ),
  );
  return lines;
}

function buildBalanceSheet(input: {
  books: TaxBooks;
  statements: StatementResult;
}): StatementLine[] {
  const cash = input.statements.balance_sheet.cash;
  const openingCash = input.books.opening_cash;
  const currentAssets =
    Math.max(cash, 0) + input.statements.balance_sheet.receivables;
  const openingCurrentAssets =
    Math.max(openingCash, 0) + input.books.opening_receivables;
  const currentLiabilities =
    input.statements.balance_sheet.payables + Math.max(-cash, 0);
  const openingCurrentLiabilities =
    input.books.opening_payables + Math.max(-openingCash, 0);
  const netCurrent = currentAssets - currentLiabilities;
  const openingNetCurrent = openingCurrentAssets - openingCurrentLiabilities;
  const netAssets = input.statements.balance_sheet.assets + netCurrent;
  const openingNetAssets = input.books.opening_assets + openingNetCurrent;

  const lines: StatementLine[] = [
    line("FIXED ASSETS", null, "section"),
    line(
      "FIXED ASSETS",
      input.statements.balance_sheet.assets,
      "item",
      input.books.opening_assets,
      1,
    ),
    line(
      "TOTAL FIXED ASSETS",
      input.statements.balance_sheet.assets,
      "subtotal",
      input.books.opening_assets,
    ),
    line("CURRENT ASSETS", null, "section"),
    line(
      "TRADE DEBTORS",
      input.statements.balance_sheet.receivables,
      "item",
      input.books.opening_receivables,
      1,
    ),
  ];
  if (cash >= 0 || openingCash >= 0) {
    lines.push(
      line(
        "CASH AT BANK",
        Math.max(cash, 0),
        "item",
        Math.max(openingCash, 0),
        1,
      ),
    );
  }
  lines.push(
    line("TOTAL CURRENT ASSETS", currentAssets, "subtotal", openingCurrentAssets),
    line("CURRENT LIABILITIES", null, "section"),
    line(
      "TRADE CREDITORS",
      input.statements.balance_sheet.payables,
      "item",
      input.books.opening_payables,
      1,
    ),
  );
  if (cash < 0 || openingCash < 0) {
    lines.push(
      line(
        "BANK OVERDRAFT",
        Math.max(-cash, 0),
        "item",
        Math.max(-openingCash, 0),
        1,
      ),
    );
  }
  lines.push(
    line(
      "TOTAL CURRENT LIABILITIES",
      currentLiabilities,
      "subtotal",
      openingCurrentLiabilities,
    ),
    line("NET CURRENT ASSETS", netCurrent, "total", openingNetCurrent),
    line("NET ASSETS", netAssets, "grand", openingNetAssets),
    line("FINANCED BY", null, "section"),
    line("CAPITAL", null, "section"),
    line(
      "CAPITAL ACCOUNT",
      input.statements.capital_account.closing_capital,
      "item",
      input.books.opening_capital,
      1,
    ),
    line(
      "TOTAL CAPITAL",
      input.statements.capital_account.closing_capital,
      "grand",
      input.books.opening_capital,
    ),
  );
  return lines;
}

function buildCapitalAccount(statements: StatementResult): StatementLine[] {
  return [
    line("OPENING CAPITAL", statements.capital_account.opening_capital, "item"),
    line("NET PROFIT/(LOSS)", statements.capital_account.net_profit, "item"),
    line("DRAWINGS", -statements.capital_account.drawings, "item"),
    line("CLOSING CAPITAL", statements.capital_account.closing_capital, "grand"),
  ];
}

function buildTaxComputation(input: {
  statements: StatementResult;
  capitalAllowance: number;
  computation: TaxComputationResult | null;
  employmentIncome: number;
  otherIncome: number;
}): StatementLine[] {
  const accounts = input.statements.profit_and_loss.net_profit;
  const lines: StatementLine[] = [
    line("NET PROFIT/(LOSS) AS PER ACCOUNTS", accounts, "item"),
  ];
  if (input.capitalAllowance !== 0) {
    lines.push(
      line(
        "ADD: CAPITAL ALLOWANCE DEDUCTED IN ACCOUNTS",
        input.capitalAllowance,
        "item",
        null,
        1,
      ),
    );
    lines.push(
      line(
        "ADJUSTED BUSINESS PROFIT/(LOSS)",
        accounts + input.capitalAllowance,
        "total",
      ),
    );
    lines.push(
      line("LESS: CAPITAL ALLOWANCE", -input.capitalAllowance, "item", null, 1),
    );
  }
  lines.push(
    line(
      "STATUTORY INCOME/(LOSS) FROM BUSINESS",
      accounts,
      "total",
    ),
  );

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

function buildCapitalAllowance(input: {
  capitalAllowance: number;
  capitalPurchases: number;
}): StatementLine[] {
  return [
    line("QUALIFYING CAPITAL EXPENDITURE", input.capitalPurchases, "item"),
    line("CAPITAL ALLOWANCE CLAIMED", input.capitalAllowance, "total"),
    line(
      "Capital allowance is the amount entered for this year of assessment. A full Schedule CA needs an asset-level register.",
      null,
      "note",
    ),
  ];
}

function buildFixedAssets(input: {
  books: TaxBooks;
  capitalPurchases: number;
  capitalAllowance: number;
  closingAssets: number;
}): StatementLine[] {
  return [
    line("BALANCE BROUGHT FORWARD", input.books.opening_assets, "item"),
    line("ADDITIONS", input.capitalPurchases, "item"),
    line("CAPITAL ALLOWANCE", -input.capitalAllowance, "item"),
    line("NET BOOK VALUE CARRIED FORWARD", input.closingAssets, "grand"),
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
      drawings: 0,
      capitalPurchases: 0,
      books: null,
      computation: context.computation,
      employmentIncome: context.employmentIncome,
      otherIncome: context.otherIncome,
    };
  }

  const books = state.books.find((item) => item.ya === DEFAULT_YA) ?? {
    ...EMPTY_BOOKS,
  };
  const businessIncome = sumLedger(
    state,
    (line) => line.kind === "business_income",
  );
  const businessExpenses = sumLedger(
    state,
    (line) => line.kind === "business_expense",
  );
  const drawings = sumLedger(state, (line) => line.kind === "drawing");
  const capitalPurchases = sumLedger(
    state,
    (line) => line.kind === "capital_purchase",
  );
  const statements = buildStatements({
    opening_cash: books.opening_cash,
    opening_receivables: books.opening_receivables,
    opening_payables: books.opening_payables,
    opening_assets: books.opening_assets,
    opening_capital: books.opening_capital,
    closing_receivables: books.closing_receivables,
    closing_payables: books.closing_payables,
    business_income: businessIncome,
    business_expenses: businessExpenses,
    capital_allowance: year.capital_allowance,
    capital_purchases: capitalPurchases,
    drawings,
  });

  const model: StatementsPageModel = {
    form,
    ya: DEFAULT_YA,
    applies: true,
    taxpayerName,
    tin,
    statements,
    expenseCategories: expenseCategoriesFromLedger(state.ledger, invoices),
    incomeCategories: incomeCategoriesFromLedger(state.ledger),
    pack: null,
    capitalAllowance: year.capital_allowance,
    drawings,
    capitalPurchases,
    books,
    computation: context.computation,
    employmentIncome: context.employmentIncome,
    otherIncome: context.otherIncome,
  };
  const selfBilledExpenses = selfBilledExpenseSchedule(state.ledger, invoices);
  const complianceNotes = statementComplianceNotes(selfBilledExpenses);
  const profitAndLoss = buildProfitAndLoss({
    incomeCategories: model.incomeCategories,
    expenseCategories: model.expenseCategories,
    statements,
    capitalAllowance: year.capital_allowance,
    drawings,
    openingCapital: books.opening_capital,
  });
  const taxComputation = buildTaxComputation({
    statements,
    capitalAllowance: year.capital_allowance,
    computation: context.computation,
    employmentIncome: context.employmentIncome,
    otherIncome: context.otherIncome,
  });
  for (const note of complianceNotes) {
    profitAndLoss.push(line(note, null, "note"));
    taxComputation.push(line(note, null, "note"));
  }

  model.pack = {
    entityName: taxpayerName || "SOLE PROPRIETOR",
    tin,
    ya: DEFAULT_YA,
    basisPeriod: `1 JANUARY ${DEFAULT_YA} TO 31 DECEMBER ${DEFAULT_YA}`,
    periodEnd: `31/12/${DEFAULT_YA}`,
    comparativePeriodEnd: `31/12/${DEFAULT_YA - 1}`,
    profitAndLoss,
    balanceSheet: buildBalanceSheet({ books, statements }),
    capitalAccount: buildCapitalAccount(statements),
    trialBalance: buildTrialBalance({
      books,
      statements,
      incomeCategories: model.incomeCategories,
      expenseCategories: model.expenseCategories,
      drawings,
      capitalAllowance: year.capital_allowance,
      ledger: statementLedger,
    }),
    taxComputation,
    capitalAllowance: buildCapitalAllowance({
      capitalAllowance: year.capital_allowance,
      capitalPurchases,
    }),
    fixedAssets: buildFixedAssets({
      books,
      capitalPurchases,
      capitalAllowance: year.capital_allowance,
      closingAssets: statements.balance_sheet.assets,
    }),
    selfBilledExpenses,
    complianceNotes,
  };
  return model;
}

export function statementsPdfDataFromModel(model: StatementsPageModel) {
  if (!model.pack || !model.statements) return null;
  return {
    ya: model.ya,
    taxpayerName: model.taxpayerName,
    tin: model.tin,
    currency: "MYR",
    pack: model.pack,
    balanced: model.statements.balance_sheet.balanced,
    difference: model.statements.balance_sheet.difference,
  };
}
