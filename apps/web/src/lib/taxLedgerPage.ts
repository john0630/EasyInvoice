import {
  isExpenseHead,
  lineNeedsUsageProfile,
  splitLine,
  type UsageProfile,
} from "@yisuan/tax";
import { NON_DEDUCTIBLE_REASONS } from "./taxAssetRecords";
import {
  canImportDocument,
  issueDateYear,
  type ImportLedgerRef,
} from "./taxImport";
import type {
  TaxLedgerKind,
  TaxLedgerLine,
  TaxTreatment,
  TaxVaultFile,
} from "./taxStorage";

export const LEDGER_YA = 2026;

export const LEDGER_PAGE_SIZES = [10, 20, 50, 100] as const;
export type LedgerPageSize = (typeof LEDGER_PAGE_SIZES)[number];
export const DEFAULT_LEDGER_PAGE_SIZE: LedgerPageSize = 10;

export function isLedgerPageSize(value: number): value is LedgerPageSize {
  return (LEDGER_PAGE_SIZES as readonly number[]).includes(value);
}

export function paginateLedgerLines<T>(
  lines: T[],
  page: number,
  pageSize: number,
): {
  items: T[];
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
} {
  const size = pageSize > 0 ? pageSize : DEFAULT_LEDGER_PAGE_SIZE;
  const total = lines.length;
  const pageCount = Math.max(1, Math.ceil(total / size) || 1);
  const safePage = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const start = (safePage - 1) * size;
  return {
    items: lines.slice(start, start + size),
    page: safePage,
    pageCount,
    total,
    pageSize: size,
  };
}

export function ledgerPageForLineId(
  lines: { id: string }[],
  lineId: string,
  pageSize: number,
): number | null {
  const index = lines.findIndex((line) => line.id === lineId);
  if (index < 0) return null;
  const size = pageSize > 0 ? pageSize : DEFAULT_LEDGER_PAGE_SIZE;
  return Math.floor(index / size) + 1;
}

export const LEDGER_KINDS: TaxLedgerKind[] = [
  "employment",
  "business_income",
  "business_expense",
  "other_income",
  "relief",
  "personal",
  "donation",
  "zakat",
  "pcb",
  "capital_purchase",
  "drawing",
  "hp_instalment",
  "capital_introduced",
  "investment",
];

export const LEDGER_KIND_LABELS: Record<TaxLedgerKind, string> = {
  employment: "Employment",
  business_income: "Business income",
  business_expense: "Business expense",
  other_income: "Other income",
  relief: "Relief",
  personal: "Personal",
  donation: "Donation",
  zakat: "Zakat",
  pcb: "PCB",
  capital_purchase: "Capital purchase",
  drawing: "Drawing",
  hp_instalment: "Financing instalment",
  capital_introduced: "Capital introduced",
  investment: "Investment",
};

export const MANUAL_LEDGER_KINDS: TaxLedgerKind[] = [
  "business_income",
  "business_expense",
  "relief",
  "personal",
  "capital_purchase",
  "drawing",
  "hp_instalment",
  "capital_introduced",
  "investment",
];

export const WIZARD_LEDGER_KINDS: TaxLedgerKind[] = [
  "employment",
  "other_income",
  "donation",
  "zakat",
  "pcb",
];

export const WIZARD_LEDGER_KIND_COPY =
  "Employment, other income, donations, zakat, and PCB belong on the tax wizard.";

export type ImportListDocument = {
  id: string;
  kind: string;
  number: string;
  issue_date: string;
  grand_total: number;
  amount_paid: number | null;
  business_id?: string | null;
};

export type IncomeImportItem = {
  doc: ImportListDocument;
  canImport: boolean;
  reason?: string;
  existingLineId?: string;
};

export type SelfBilledExpenseImportInvoice = {
  id: string;
  number: string;
  issue_date: string;
  status: "draft" | "ready";
  total_payable_amount: number;
  business_id?: string | null;
};

export type SelfBilledExpenseImportItem = {
  invoice: SelfBilledExpenseImportInvoice;
  canImport: boolean;
};

export type ManualLedgerInput = {
  date: string;
  description: string;
  amount: string;
  kind: string;
  relief_type?: string;
  expense_head?: string;
  statement_description?: string;
  /** Profile id; "" means none. */
  usage_profile_id?: string;
  /** Percentage text; "" means use the profile. */
  business_pct_override?: string;
  asset_id?: string;
  non_deductible_reason?: string;
};

export type ManualLedgerResult =
  | { ok: true; line: TaxLedgerLine }
  | { ok: false; error: string };

const INCOME_IMPORT_KINDS = new Set(["invoice", "receipt"]);
const SELF_BILLED_KINDS = new Set(["self_billed", "self-billed", "selfbilled"]);

export function taxTreatmentForKind(kind: TaxLedgerKind): TaxTreatment {
  if (kind === "relief") return "relief";
  if (kind === "personal" || kind === "investment") return "non_claimable";
  if (kind === "capital_introduced") return "exempt";
  return "taxable";
}

export function isLedgerKind(value: string): value is TaxLedgerKind {
  return (LEDGER_KINDS as readonly string[]).includes(value);
}

export function isManualLedgerKind(value: string): value is TaxLedgerKind {
  return (MANUAL_LEDGER_KINDS as readonly string[]).includes(value);
}

export function isWizardLedgerKind(value: string): boolean {
  return (WIZARD_LEDGER_KINDS as readonly string[]).includes(value);
}

export function ledgerAttachmentForLine(
  line: Pick<TaxLedgerLine, "vault_file_id">,
  vault: TaxVaultFile[],
): TaxVaultFile | null {
  if (!line.vault_file_id) return null;
  return vault.find((file) => file.id === line.vault_file_id) ?? null;
}

export function ledgerDocumentPreviewPath(
  line: Pick<
    TaxLedgerLine,
    "source" | "kind" | "source_document_id" | "vault_file_id"
  >,
): string | null {
  if (line.vault_file_id) return null;
  if (line.source !== "invoice_import" || !line.source_document_id) return null;
  if (line.kind !== "business_income") return null;
  return `/documents/${line.source_document_id}`;
}

export function ledgerLinesForYa(
  ledger: TaxLedgerLine[],
  ya: number,
): TaxLedgerLine[] {
  return ledger
    .filter((line) => line.ya === ya)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description));
}

export const LEDGER_KIND_FILTER_ALL = "all";
export const LEDGER_CATEGORY_FILTER_ALL = "all";
export const LEDGER_CATEGORY_FILTER_UNCATEGORISED = "uncategorised";

export const LEDGER_CLAIMED_FILTER_ALL = "all";
export const LEDGER_CLAIMED_FILTER_CLAIMED = "claimed";
export const LEDGER_CLAIMED_FILTER_UNCLAIMED = "unclaimed";

export type LedgerLineFilters = {
  kind: string;
  category: string;
  claimed?: string;
};

function isExpenseLikeLedgerKind(kind: string): boolean {
  return (
    kind === "business_expense" ||
    kind === "capital_purchase" ||
    kind === "personal"
  );
}

export function filterLedgerLines<
  T extends Pick<TaxLedgerLine, "kind" | "expense_head" | "claimed">,
>(lines: T[], filters: LedgerLineFilters): T[] {
  const kind = filters.kind.trim() || LEDGER_KIND_FILTER_ALL;
  const category = filters.category.trim() || LEDGER_CATEGORY_FILTER_ALL;
  const claimed = filters.claimed?.trim() || LEDGER_CLAIMED_FILTER_ALL;
  return lines.filter((line) => {
    if (kind !== LEDGER_KIND_FILTER_ALL && line.kind !== kind) return false;
    if (claimed === LEDGER_CLAIMED_FILTER_CLAIMED) {
      if (!isExpenseLikeLedgerKind(line.kind) || !line.claimed) return false;
    } else if (claimed === LEDGER_CLAIMED_FILTER_UNCLAIMED) {
      if (!isExpenseLikeLedgerKind(line.kind) || line.claimed) return false;
    }
    if (category === LEDGER_CATEGORY_FILTER_ALL) return true;
    if (category === LEDGER_CATEGORY_FILTER_UNCATEGORISED) {
      return isExpenseLikeLedgerKind(line.kind) && !isExpenseHead(line.expense_head);
    }
    return line.expense_head === category;
  });
}

export function canMarkLedgerLineClaimed(kind: string): boolean {
  return isExpenseLikeLedgerKind(kind);
}

export function setLedgerLineClaimed(
  line: TaxLedgerLine,
  claimed: boolean,
  claimedAt = new Date().toISOString(),
): TaxLedgerLine {
  if (!canMarkLedgerLineClaimed(line.kind)) {
    throw new Error("Only expenses can be marked as claimed");
  }
  if (!claimed) {
    return { ...line, claimed: false, claimed_at: null };
  }
  return {
    ...line,
    claimed: true,
    claimed_at: line.claimed && line.claimed_at ? line.claimed_at : claimedAt,
  };
}

/** Every word in the query must appear in the description, statement text, relief type, or amount. */
export function searchLedgerLines<
  T extends {
    description: string;
    statement_description?: string | null;
    relief_type?: string | null;
    amount: number;
  },
>(lines: T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return lines;
  return lines.filter((line) => {
    const haystack = [
      line.description,
      line.statement_description ?? "",
      (line.relief_type ?? "").replace(/_/g, " "),
      String(line.amount),
      line.amount.toFixed(2),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => haystack.includes(word.replace(/,/g, "")));
  });
}

export function formatClaimedAt(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-MY");
}

export const LEDGER_MONTH_FILTERS = [
  { id: "all", label: "All YA 2026" },
  { id: "this_month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "last_3_months", label: "Last 3 months" },
  { id: "last_6_months", label: "Last 6 months" },
] as const;

export type LedgerMonthFilter = (typeof LEDGER_MONTH_FILTERS)[number]["id"];
export const DEFAULT_LEDGER_MONTH_FILTER: LedgerMonthFilter = "all";

export type LedgerMonthRange = {
  start: string;
  end: string;
};

export type LedgerSummary = {
  income: number;
  expenses: number;
  capitalPurchases: number;
  reliefs: number;
  personal: number;
  drawings: number;
  other: number;
  unclaimedExpenses: number;
  lineCount: number;
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function shiftMonth(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return {
    year: Math.floor(index / 12),
    month: (index % 12) + 1,
  };
}

function parseIsoDate(
  value: string,
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

export function isLedgerMonthFilter(value: string): value is LedgerMonthFilter {
  return LEDGER_MONTH_FILTERS.some((item) => item.id === value);
}

export function ledgerMonthRange(
  filter: string,
  asOf: string,
): LedgerMonthRange | null {
  if (filter === "all" || !isLedgerMonthFilter(filter)) return null;
  const parsed = parseIsoDate(asOf);
  if (!parsed) return null;

  if (filter === "last_month") {
    const previous = shiftMonth(parsed.year, parsed.month, -1);
    return {
      start: isoDate(previous.year, previous.month, 1),
      end: isoDate(
        previous.year,
        previous.month,
        lastDayOfMonth(previous.year, previous.month),
      ),
    };
  }

  const monthsBack =
    filter === "this_month" ? 0 : filter === "last_3_months" ? 2 : 5;
  const start = shiftMonth(parsed.year, parsed.month, -monthsBack);
  return {
    start: isoDate(start.year, start.month, 1),
    end: isoDate(
      parsed.year,
      parsed.month,
      lastDayOfMonth(parsed.year, parsed.month),
    ),
  };
}

export function filterLedgerLinesByMonth<T extends Pick<TaxLedgerLine, "date">>(
  lines: T[],
  filter: string,
  asOf: string,
): T[] {
  const range = ledgerMonthRange(filter, asOf);
  if (!range) return lines;
  return lines.filter(
    (line) => line.date >= range.start && line.date <= range.end,
  );
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function summariseLedgerLines(
  lines: Pick<TaxLedgerLine, "kind" | "amount" | "claimed">[],
): LedgerSummary {
  const summary: LedgerSummary = {
    income: 0,
    expenses: 0,
    capitalPurchases: 0,
    reliefs: 0,
    personal: 0,
    drawings: 0,
    other: 0,
    unclaimedExpenses: 0,
    lineCount: lines.length,
  };

  for (const line of lines) {
    if (
      line.kind === "business_income" ||
      line.kind === "employment" ||
      line.kind === "other_income"
    ) {
      summary.income += line.amount;
    } else if (line.kind === "business_expense") {
      summary.expenses += line.amount;
    } else if (line.kind === "capital_purchase") {
      summary.capitalPurchases += line.amount;
    } else if (line.kind === "relief") {
      summary.reliefs += line.amount;
    } else if (line.kind === "personal") {
      summary.personal += line.amount;
    } else if (line.kind === "drawing") {
      summary.drawings += line.amount;
    } else {
      summary.other += line.amount;
    }
    if (isExpenseLikeLedgerKind(line.kind) && !line.claimed) {
      summary.unclaimedExpenses += line.amount;
    }
  }

  return {
    income: roundMoney(summary.income),
    expenses: roundMoney(summary.expenses),
    capitalPurchases: roundMoney(summary.capitalPurchases),
    reliefs: roundMoney(summary.reliefs),
    personal: roundMoney(summary.personal),
    drawings: roundMoney(summary.drawings),
    other: roundMoney(summary.other),
    unclaimedExpenses: roundMoney(summary.unclaimedExpenses),
    lineCount: summary.lineCount,
  };
}

export function todayIsoDate(now = new Date()): string {
  return isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

type BusinessOwnedSource = { id: string; business_id?: string | null };

function isOtherPartySource(
  source: Pick<BusinessOwnedSource, "business_id">,
  otherPartyIds: ReadonlySet<string>,
): boolean {
  return Boolean(source.business_id && otherPartyIds.has(source.business_id));
}

export function listIncomeImportDocuments(
  docs: ImportListDocument[],
  ledger: ImportLedgerRef[],
  ya = LEDGER_YA,
  otherPartyIds: ReadonlySet<string> = new Set(),
): IncomeImportItem[] {
  return docs
    .filter(
      (doc) =>
        INCOME_IMPORT_KINDS.has(doc.kind) &&
        !SELF_BILLED_KINDS.has(doc.kind) &&
        issueDateYear(doc.issue_date) === ya &&
        !isOtherPartySource(doc, otherPartyIds) &&
        canImportDocument(doc, ledger).ok,
    )
    .map((doc) => ({ doc, canImport: true }));
}

export function listSelfBilledExpenseImportDocuments(
  invoices: SelfBilledExpenseImportInvoice[],
  ledger: ImportLedgerRef[],
  ya = LEDGER_YA,
  otherPartyIds: ReadonlySet<string> = new Set(),
): SelfBilledExpenseImportItem[] {
  return invoices
    .filter(
      (invoice) =>
        invoice.status === "ready" &&
        issueDateYear(invoice.issue_date) === ya &&
        !isOtherPartySource(invoice, otherPartyIds) &&
        !ledger.some((line) => line.source_document_id === invoice.id),
    )
    .map((invoice) => ({ invoice, canImport: true }));
}

/** Imported lines whose source invoice, receipt, or self-billed invoice was issued for someone else's business. */
export function otherPartyLedgerLines<T extends Pick<TaxLedgerLine, "id" | "source" | "source_document_id">>(
  lines: T[],
  sources: BusinessOwnedSource[],
  otherPartyIds: ReadonlySet<string>,
): T[] {
  if (otherPartyIds.size === 0) return [];
  const otherPartySourceIds = new Set(
    sources.filter((source) => isOtherPartySource(source, otherPartyIds)).map((source) => source.id),
  );
  return lines.filter(
    (line) =>
      line.source === "invoice_import" &&
      Boolean(line.source_document_id) &&
      otherPartySourceIds.has(line.source_document_id!),
  );
}

function parseAmount(value: string): number | null {
  if (value.trim() === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return amount;
}

export type LedgerLineShare = {
  pct: number;
  business: number;
  personal: number;
  profileName: string | null;
  linkedAutomatically: boolean;
  confirmed: boolean;
  needsProfile: boolean;
};

/** Business and private split of an expense line, or null when the line is not an expense or is fully business with nothing to explain. */
export function ledgerLineShare(
  line: TaxLedgerLine,
  profiles: UsageProfile[],
): LedgerLineShare | null {
  if (line.kind !== "business_expense") return null;
  const split = splitLine(line, profiles);
  if (split.source === "default" && split.confirmed) return null;
  const profile = profiles.find((item) => item.id === split.profile_id);
  return {
    pct: split.pct,
    business: split.business_amount,
    personal: split.private_amount,
    profileName: profile?.name ?? null,
    linkedAutomatically:
      Boolean(profile) && split.source !== "override" && !line.usage_profile_id && !line.asset_id,
    confirmed: split.confirmed,
    needsProfile: split.source === "default" && lineNeedsUsageProfile(line),
  };
}

type LinkFields = Pick<
  TaxLedgerLine,
  "usage_profile_id" | "business_pct_override" | "asset_id" | "non_deductible_reason"
>;

function linkFields(
  kind: TaxLedgerKind,
  input: ManualLedgerInput,
  existing: Partial<LinkFields> = {},
): { ok: true; fields: LinkFields } | { ok: false; error: string } {
  const pick = (value: string | undefined, fallback: string | null | undefined) =>
    value === undefined ? fallback ?? null : value.trim() || null;
  if (kind === "hp_instalment") {
    const assetId = pick(input.asset_id, existing.asset_id);
    if (!assetId) return { ok: false, error: "Choose the asset this instalment pays for" };
    return {
      ok: true,
      fields: { usage_profile_id: null, business_pct_override: null, asset_id: assetId, non_deductible_reason: null },
    };
  }
  if (kind === "capital_purchase") {
    return {
      ok: true,
      fields: {
        usage_profile_id: null,
        business_pct_override: null,
        asset_id: existing.asset_id ?? null,
        non_deductible_reason: null,
      },
    };
  }
  if (kind !== "business_expense") {
    return {
      ok: true,
      fields: { usage_profile_id: null, business_pct_override: null, asset_id: null, non_deductible_reason: null },
    };
  }
  const overrideText =
    input.business_pct_override === undefined
      ? existing.business_pct_override == null
        ? ""
        : String(existing.business_pct_override)
      : input.business_pct_override.trim();
  let override: number | null = null;
  if (overrideText !== "") {
    override = Number(overrideText);
    if (!Number.isFinite(override) || override < 0 || override > 100) {
      return { ok: false, error: "Business share must be between 0 and 100" };
    }
  }
  const reason = pick(input.non_deductible_reason, existing.non_deductible_reason);
  if (reason && !(NON_DEDUCTIBLE_REASONS as string[]).includes(reason)) {
    return { ok: false, error: "Unknown reason" };
  }
  return {
    ok: true,
    fields: {
      usage_profile_id: pick(input.usage_profile_id, existing.usage_profile_id),
      business_pct_override: override,
      asset_id: existing.asset_id ?? null,
      non_deductible_reason: (reason as LinkFields["non_deductible_reason"]) ?? null,
    },
  };
}

export function buildManualLedgerLine(
  input: ManualLedgerInput,
  ya = LEDGER_YA,
): ManualLedgerResult {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false, error: "Date is required" };
  }
  if (!input.description.trim()) {
    return { ok: false, error: "Description is required" };
  }
  const amount = parseAmount(input.amount);
  if (amount == null) {
    return { ok: false, error: "Amount is required" };
  }
  if (isWizardLedgerKind(input.kind)) {
    return { ok: false, error: WIZARD_LEDGER_KIND_COPY };
  }
  if (!isManualLedgerKind(input.kind)) {
    return { ok: false, error: "Kind is required" };
  }
  const reliefType = input.relief_type?.trim() ?? "";
  if (input.kind === "relief" && !reliefType) {
    return { ok: false, error: "Relief type is required" };
  }
  const rawHead = input.expense_head?.trim() ?? "";
  if (rawHead && !isExpenseHead(rawHead)) {
    return { ok: false, error: "Unknown expense head" };
  }
  const expenseHead =
    input.kind === "capital_purchase" || rawHead === "capital_purchase"
      ? "capital_purchase"
      : input.kind === "business_expense"
        ? rawHead
        : "";
  const kind =
    expenseHead === "capital_purchase" ? "capital_purchase" : input.kind;
  const links = linkFields(kind, input);
  if (!links.ok) return links;
  return {
    ok: true,
    line: {
      id: crypto.randomUUID(),
      ya,
      date: input.date,
      description: input.description.trim(),
      amount,
      kind,
      tax_treatment: taxTreatmentForKind(kind),
      relief_type: kind === "relief" ? reliefType : null,
      source: "manual",
      expense_head: expenseHead,
      statement_description: "",
      claimed: false,
      claimed_at: null,
      ...links.fields,
    },
  };
}

export function buildUpdatedLedgerLine(
  existing: TaxLedgerLine,
  input: ManualLedgerInput,
): ManualLedgerResult {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false, error: "Date is required" };
  }
  if (!input.description.trim()) {
    return { ok: false, error: "Description is required" };
  }
  const amount = parseAmount(input.amount);
  if (amount == null) {
    return { ok: false, error: "Amount is required" };
  }

  const requestedKind = input.kind.trim() || existing.kind;
  const kindLocked = isWizardLedgerKind(existing.kind);
  if (kindLocked && requestedKind !== existing.kind) {
    return { ok: false, error: WIZARD_LEDGER_KIND_COPY };
  }
  if (!kindLocked && !isManualLedgerKind(requestedKind) && requestedKind !== existing.kind) {
    return { ok: false, error: "Kind is required" };
  }
  if (!isLedgerKind(requestedKind)) {
    return { ok: false, error: "Kind is required" };
  }

  const reliefType = input.relief_type?.trim() ?? existing.relief_type ?? "";
  if (requestedKind === "relief" && !reliefType) {
    return { ok: false, error: "Relief type is required" };
  }
  const rawHead = input.expense_head?.trim() ?? "";
  if (rawHead && !isExpenseHead(rawHead)) {
    return { ok: false, error: "Unknown expense head" };
  }
  const expenseHead =
    requestedKind === "capital_purchase" || rawHead === "capital_purchase"
      ? "capital_purchase"
      : requestedKind === "business_expense"
        ? rawHead
        : "";
  const kind =
    expenseHead === "capital_purchase" ? "capital_purchase" : requestedKind;
  const statementDescription = (input.statement_description ?? existing.statement_description ?? "")
    .trim()
    .slice(0, 200);
  const links = linkFields(kind, input, existing);
  if (!links.ok) return links;

  return {
    ok: true,
    line: {
      ...existing,
      ...links.fields,
      date: input.date,
      description: input.description.trim(),
      amount,
      kind,
      tax_treatment: taxTreatmentForKind(kind),
      relief_type: kind === "relief" ? reliefType : null,
      expense_head: expenseHead,
      statement_description:
        kind === "business_expense" || kind === "capital_purchase"
          ? statementDescription
          : "",
      claimed: canMarkLedgerLineClaimed(kind) ? Boolean(existing.claimed) : false,
      claimed_at:
        canMarkLedgerLineClaimed(kind) && existing.claimed
          ? existing.claimed_at ?? null
          : null,
    },
  };
}
