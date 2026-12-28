import { BROWSER_KEYS } from "../localDataTypes";
import { schedulePersist } from "../localDataSync";
import { supabase } from "../supabase";
import {
  getTaxOrganizationId,
  isCloudTaxStorage,
  notifyTaxStateChanged,
} from "../taxStorage";
import { statementBalanceAt, yearEndDate } from "./bankPage";
import type {
  BankLineRecord,
  BankLineStatus,
  BankState,
  BankStatementRecord,
  PayeeRule,
  Proposal,
} from "./types";

const STATUSES: BankLineStatus[] = ["pending", "accepted", "rejected", "ignored"];

let cloudCache: BankState = { statements: [], lines: [], rules: [] };
let hydrateGeneration = 0;

function asNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asNullableNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = asNumber(value, Number.NaN);
  return Number.isFinite(parsed) ? parsed : null;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asObject<T>(value: unknown): T | null {
  return value && typeof value === "object" ? (value as T) : null;
}

export function mapStatement(row: Record<string, unknown>): BankStatementRecord {
  return {
    id: asString(row.id),
    bank: asString(row.bank),
    account_name: asString(row.account_name),
    account_number: asString(row.account_number),
    currency: asString(row.currency, "MYR"),
    period_start: asString(row.period_start),
    period_end: asString(row.period_end),
    statement_date: asString(row.statement_date),
    opening_balance: asNumber(row.opening_balance),
    closing_balance: asNumber(row.closing_balance),
    footer: asObject(row.footer),
    vault_file_id: asString(row.vault_file_id) || null,
    original_filename: asString(row.original_filename),
    parse_method: row.parse_method === "ai" ? "ai" : "parser",
    proof: asObject(row.proof) ?? { ok: false, computed_closing: 0, issues: [] },
    created_at: asString(row.created_at),
  };
}

export function mapLine(row: Record<string, unknown>): BankLineRecord {
  return {
    id: asString(row.id),
    statement_id: asString(row.statement_id),
    seq: asNumber(row.seq),
    date: asString(row.date),
    type_text: asString(row.type_text),
    details: Array.isArray(row.details) ? row.details.map((item) => String(item)) : [],
    direction: row.direction === "in" ? "in" : "out",
    amount: asNumber(row.amount),
    balance: asNullableNumber(row.balance),
    reference: asString(row.reference) || null,
    counterparty: asString(row.counterparty) || null,
    status: STATUSES.includes(row.status as BankLineStatus)
      ? (row.status as BankLineStatus)
      : "pending",
    proposal: asObject<Proposal>(row.proposal),
    ledger_line_id: asString(row.ledger_line_id) || null,
  };
}

export function mapRule(row: Record<string, unknown>): PayeeRule {
  return {
    id: asString(row.id),
    counterparty_key: asString(row.counterparty_key),
    direction: row.direction === "in" ? "in" : "out",
    contains: asString(row.contains),
    decision: asObject(row.decision) ?? { evidence: "required", statement_description: "" },
    created_at: asString(row.created_at),
  };
}

function readArray(key: string): Record<string, unknown>[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
    return Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
  } catch {
    return [];
  }
}

function writeArray(key: string, value: unknown[]): void {
  localStorage.setItem(key, JSON.stringify(value));
  schedulePersist();
  notifyTaxStateChanged();
}

function upsertAll<T extends { id: string }>(items: T[], updates: T[]): T[] {
  const ids = new Set(updates.map((item) => item.id));
  return [...items.filter((item) => !ids.has(item.id)), ...updates];
}

function requireOrg(): string {
  const orgId = getTaxOrganizationId();
  if (!orgId) throw new Error("Tax organisation is not ready");
  return orgId;
}

function cloudError(error: unknown): Error {
  if (error instanceof Error) return error;
  if (error && typeof error === "object" && "message" in error) {
    return new Error(String((error as { message: unknown }).message));
  }
  return new Error(String(error));
}

async function cloudUpsert(table: string, rows: Record<string, unknown>[]): Promise<void> {
  if (rows.length === 0) return;
  const orgId = requireOrg();
  const { data } = await supabase.auth.getUser();
  const createdBy = data.user?.id ?? null;
  const { error } = await supabase.from(table).upsert(
    rows.map((row) => ({ organization_id: orgId, created_by: createdBy, ...row })),
    { onConflict: "organization_id,id" },
  );
  if (error) throw cloudError(error);
}

async function cloudDelete(table: string, column: string, value: string): Promise<void> {
  const orgId = requireOrg();
  const { error } = await supabase
    .from(table)
    .delete()
    .eq("organization_id", orgId)
    .eq(column, value);
  if (error) throw cloudError(error);
}

export function loadBankState(): BankState {
  if (isCloudTaxStorage()) {
    return {
      statements: [...cloudCache.statements],
      lines: [...cloudCache.lines],
      rules: [...cloudCache.rules],
    };
  }
  return {
    statements: readArray(BROWSER_KEYS.taxBankStatements).map(mapStatement),
    lines: readArray(BROWSER_KEYS.taxBankLines).map(mapLine),
    rules: readArray(BROWSER_KEYS.taxPayeeRules).map(mapRule),
  };
}

/** 31 December balance from imported statements, or null when none covers that day. */
export function statementBankBalanceAtYearEnd(ya: number): number | null {
  const { statements, lines } = loadBankState();
  return statementBalanceAt(statements, lines, yearEndDate(ya));
}

export async function hydrateBankCloudState(orgId: string): Promise<BankState> {
  const generation = ++hydrateGeneration;
  if (!isCloudTaxStorage() || !orgId || orgId === "local") return loadBankState();
  const [statementsRes, linesRes, rulesRes] = await Promise.all([
    supabase.from("tax_bank_statements").select("*").eq("organization_id", orgId),
    supabase.from("tax_bank_lines").select("*").eq("organization_id", orgId),
    supabase.from("tax_payee_rules").select("*").eq("organization_id", orgId),
  ]);
  if (generation !== hydrateGeneration || getTaxOrganizationId() !== orgId) {
    return loadBankState();
  }
  const firstError = statementsRes.error ?? linesRes.error ?? rulesRes.error;
  if (firstError) throw cloudError(firstError);
  cloudCache = {
    statements: ((statementsRes.data ?? []) as Record<string, unknown>[]).map(mapStatement),
    lines: ((linesRes.data ?? []) as Record<string, unknown>[]).map(mapLine),
    rules: ((rulesRes.data ?? []) as Record<string, unknown>[]).map(mapRule),
  };
  notifyTaxStateChanged();
  return loadBankState();
}

export async function saveBankStatement(statement: BankStatementRecord): Promise<void> {
  if (isCloudTaxStorage()) {
    await cloudUpsert("tax_bank_statements", [statement]);
    cloudCache = { ...cloudCache, statements: upsertAll(cloudCache.statements, [statement]) };
    notifyTaxStateChanged();
    return;
  }
  const statements = readArray(BROWSER_KEYS.taxBankStatements).map(mapStatement);
  writeArray(BROWSER_KEYS.taxBankStatements, upsertAll(statements, [statement]));
}

export async function saveBankLines(lines: BankLineRecord[]): Promise<void> {
  if (lines.length === 0) return;
  if (isCloudTaxStorage()) {
    await cloudUpsert("tax_bank_lines", lines);
    cloudCache = { ...cloudCache, lines: upsertAll(cloudCache.lines, lines) };
    notifyTaxStateChanged();
    return;
  }
  const existing = readArray(BROWSER_KEYS.taxBankLines).map(mapLine);
  writeArray(BROWSER_KEYS.taxBankLines, upsertAll(existing, lines));
}

/** Removes a statement and all of its lines. Callers unpost ledger lines first. */
export async function deleteBankStatement(id: string): Promise<void> {
  if (isCloudTaxStorage()) {
    await cloudDelete("tax_bank_lines", "statement_id", id);
    await cloudDelete("tax_bank_statements", "id", id);
    cloudCache = {
      ...cloudCache,
      statements: cloudCache.statements.filter((item) => item.id !== id),
      lines: cloudCache.lines.filter((item) => item.statement_id !== id),
    };
    notifyTaxStateChanged();
    return;
  }
  writeArray(
    BROWSER_KEYS.taxBankLines,
    readArray(BROWSER_KEYS.taxBankLines).map(mapLine).filter((item) => item.statement_id !== id),
  );
  writeArray(
    BROWSER_KEYS.taxBankStatements,
    readArray(BROWSER_KEYS.taxBankStatements).map(mapStatement).filter((item) => item.id !== id),
  );
}

export async function savePayeeRule(rule: PayeeRule): Promise<void> {
  if (isCloudTaxStorage()) {
    await cloudUpsert("tax_payee_rules", [rule]);
    cloudCache = { ...cloudCache, rules: upsertAll(cloudCache.rules, [rule]) };
    notifyTaxStateChanged();
    return;
  }
  const rules = readArray(BROWSER_KEYS.taxPayeeRules).map(mapRule);
  writeArray(BROWSER_KEYS.taxPayeeRules, upsertAll(rules, [rule]));
}

export async function deletePayeeRule(id: string): Promise<void> {
  if (isCloudTaxStorage()) {
    await cloudDelete("tax_payee_rules", "id", id);
    cloudCache = { ...cloudCache, rules: cloudCache.rules.filter((item) => item.id !== id) };
    notifyTaxStateChanged();
    return;
  }
  writeArray(
    BROWSER_KEYS.taxPayeeRules,
    readArray(BROWSER_KEYS.taxPayeeRules).map(mapRule).filter((item) => item.id !== id),
  );
}
