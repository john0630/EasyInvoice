import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BROWSER_KEYS } from "../localDataTypes";
import type { BankLineRecord, BankStatementRecord, PayeeRule } from "./types";

const ORG_ID = "11111111-1111-4111-8111-111111111111";

const mock = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>,
  upserts: [] as Array<{ table: string; rows: unknown[] }>,
  deletes: [] as Array<{ table: string; filters: Array<[string, string]> }>,
}));

vi.mock("../localDataSync", () => ({ schedulePersist: () => {} }));

vi.mock("../supabase", () => {
  const from = (table: string) => {
    const filters: Array<[string, string]> = [];
    let deleting = false;
    const builder = {
      select: () => builder,
      eq: (column: string, value: string) => {
        filters.push([column, value]);
        return builder;
      },
      maybeSingle: async () => ({ data: null, error: null }),
      upsert: async (rows: unknown[]) => {
        mock.upserts.push({ table, rows });
        return { error: null };
      },
      delete: () => {
        deleting = true;
        return builder;
      },
      then: (resolve: (value: { data: unknown; error: null }) => unknown) => {
        if (deleting) mock.deletes.push({ table, filters: [...filters] });
        return Promise.resolve({ data: mock.tables[table] ?? [], error: null }).then(resolve);
      },
    };
    return builder;
  };
  return {
    isSupabaseConfigured: true,
    supabase: { from, auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) } },
  };
});

import { setTaxOrganizationId } from "../taxStorage";
import {
  deleteBankStatement,
  deletePayeeRule,
  hydrateBankCloudState,
  loadBankState,
  saveBankLines,
  saveBankStatement,
  savePayeeRule,
} from "./bankStorage";

function statement(id: string): BankStatementRecord {
  return {
    id,
    bank: "hong_leong",
    account_name: "SAMPLE TRADING",
    account_number: "12345678901",
    currency: "MYR",
    period_start: "2026-10-01",
    period_end: "2026-10-31",
    statement_date: "2026-10-31",
    opening_balance: 1000,
    closing_balance: 1500,
    footer: null,
    vault_file_id: null,
    original_filename: "oct.pdf",
    parse_method: "parser",
    proof: { ok: true, computed_closing: 1500, issues: [] },
    created_at: "2026-11-01T00:00:00.000Z",
  };
}

function line(id: string, statementId: string): BankLineRecord {
  return {
    id,
    statement_id: statementId,
    seq: 1,
    date: "2026-10-02",
    type_text: "FPX PAYMENT",
    details: ["SAMPLE SUPPLIER"],
    direction: "out",
    amount: 50,
    balance: 950,
    reference: null,
    counterparty: "SAMPLE SUPPLIER",
    status: "pending",
    proposal: null,
    ledger_line_id: null,
  };
}

const rule: PayeeRule = {
  id: "rule-1",
  counterparty_key: "SAMPLE SUPPLIER",
  direction: "out",
  contains: "",
  decision: { kind: "business_expense", evidence: "required", statement_description: "Supplies" },
  created_at: "2026-11-01T00:00:00.000Z",
};

function installMemoryStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, String(value)),
    removeItem: (key: string) => store.delete(key),
    clear: () => store.clear(),
  });
}

describe("bank storage", () => {
  beforeEach(() => {
    installMemoryStorage();
    mock.tables = {};
    mock.upserts = [];
    mock.deletes = [];
    setTaxOrganizationId("local");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves, updates and reloads statements, lines and rules locally", async () => {
    await saveBankStatement(statement("s1"));
    await saveBankLines([line("l1", "s1"), line("l2", "s1")]);
    await saveBankLines([{ ...line("l1", "s1"), status: "accepted" }]);
    await savePayeeRule(rule);

    const state = loadBankState();
    expect(state.statements.map((item) => item.id)).toEqual(["s1"]);
    expect(state.lines).toHaveLength(2);
    expect(state.lines.find((item) => item.id === "l1")?.status).toBe("accepted");
    expect(state.rules[0].decision.statement_description).toBe("Supplies");
    expect(JSON.parse(localStorage.getItem(BROWSER_KEYS.taxBankLines)!)).toHaveLength(2);
  });

  it("deletes a statement together with its lines", async () => {
    await saveBankStatement(statement("s1"));
    await saveBankStatement(statement("s2"));
    await saveBankLines([line("l1", "s1"), line("l2", "s2")]);

    await deleteBankStatement("s1");

    const state = loadBankState();
    expect(state.statements.map((item) => item.id)).toEqual(["s2"]);
    expect(state.lines.map((item) => item.id)).toEqual(["l2"]);
  });

  it("deletes a payee rule", async () => {
    await savePayeeRule(rule);
    await deletePayeeRule("rule-1");
    expect(loadBankState().rules).toEqual([]);
  });

  it("hydrates and writes cloud rows for the organisation", async () => {
    setTaxOrganizationId(ORG_ID);
    mock.tables.tax_bank_statements = [{ ...statement("s1"), opening_balance: "1000" }];
    mock.tables.tax_bank_lines = [{ ...line("l1", "s1"), amount: "50", balance: null }];
    mock.tables.tax_payee_rules = [rule];

    const state = await hydrateBankCloudState(ORG_ID);
    expect(state.statements[0].opening_balance).toBe(1000);
    expect(state.lines[0]).toMatchObject({ amount: 50, balance: null });
    expect(state.rules).toHaveLength(1);

    await saveBankLines([{ ...line("l1", "s1"), status: "ignored" }]);
    expect(mock.upserts[0].table).toBe("tax_bank_lines");
    expect(mock.upserts[0].rows[0]).toMatchObject({ organization_id: ORG_ID, created_by: "user-1" });
    expect(loadBankState().lines[0].status).toBe("ignored");

    await deleteBankStatement("s1");
    expect(mock.deletes.map((item) => item.table)).toEqual([
      "tax_bank_lines",
      "tax_bank_statements",
    ]);
    expect(loadBankState().lines).toEqual([]);
  });
});
