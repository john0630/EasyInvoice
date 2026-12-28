import { describe, expect, it } from "vitest";
import { OCTOBER_ROWS, buildHongLeongItems } from "./__fixtures__/hongLeongFixture";
import { parseHongLeong } from "./parsers/hongLeong";
import { parseStatementItems, UNKNOWN_BANK } from "./parsers";
import { continuityIssues, proveStatement } from "./proof";
import type { ParsedStatement } from "./types";

function october(options: Partial<Parameters<typeof buildHongLeongItems>[0]> = {}): ParsedStatement {
  const result = parseHongLeong(
    buildHongLeongItems({ opening: 11572.13, rows: OCTOBER_ROWS, ...options }),
  );
  if (!result.ok) throw new Error(result.error);
  return result.statement;
}

describe("proveStatement", () => {
  it("passes a statement that adds up", () => {
    const proof = proveStatement(october());
    expect(proof).toEqual({ ok: true, computed_closing: 14098.06, issues: [] });
  });

  it("flags a wrong running balance with its date", () => {
    const statement = october();
    statement.lines[4] = { ...statement.lines[4], amount: 2700 };
    const proof = proveStatement(statement);
    expect(proof.ok).toBe(false);
    expect(proof.issues[0]).toMatchObject({ code: "running_balance", date: "2026-10-09" });
    expect(proof.issues.some((issue) => issue.code === "closing")).toBe(true);
  });

  it("flags footer totals that disagree", () => {
    const proof = proveStatement(
      october({ footerOverride: { depositCount: 3, depositTotal: 2900 } }),
    );
    expect(proof.ok).toBe(false);
    expect(proof.issues.map((issue) => issue.code)).toEqual(["footer_count", "footer_total"]);
  });

  it("warns but does not block when the footer is missing", () => {
    const proof = proveStatement({ ...october(), footer: null });
    expect(proof.ok).toBe(true);
    expect(proof.issues.map((issue) => issue.code)).toEqual(["no_footer"]);
  });
});

describe("parseStatementItems", () => {
  it("rejects unknown banks and PDFs without text", () => {
    expect(parseStatementItems([])).toEqual({ ok: false, error: "The PDF has no text layer" });
    expect(parseStatementItems([{ page: 1, x: 0, y: 0, width: 1, str: "Other Bank" }])).toEqual({
      ok: false,
      error: UNKNOWN_BANK,
    });
  });
});

describe("continuityIssues", () => {
  const base = { account_number: "1", opening_balance: 0, closing_balance: 50 };
  it("reports gaps, overlaps and balances not carried forward", () => {
    const issues = continuityIssues([
      { ...base, id: "feb", period_start: "2026-01-16", period_end: "2026-02-13" },
      { ...base, id: "mar", period_start: "2026-02-16", period_end: "2026-03-13", opening_balance: 50, closing_balance: 3020 },
      { ...base, id: "apr", period_start: "2026-03-10", period_end: "2026-04-13", opening_balance: 3000 },
    ]);
    expect(issues).toEqual([
      { statement_id: "mar", kind: "gap", message: "No statement covers 14/02/26–15/02/26." },
      { statement_id: "apr", kind: "overlap", message: "This statement overlaps the previous one (16/02/26–13/03/26)." },
      {
        statement_id: "apr",
        kind: "balance",
        message: "Opening balance RM3,000.00 does not match the previous closing balance RM3,020.00.",
      },
    ]);
  });
});
