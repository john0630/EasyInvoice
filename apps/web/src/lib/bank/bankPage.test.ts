import { describe, expect, it } from "vitest";
import { bankLineRecord } from "./__fixtures__/bankLines";
import {
  chunkLines,
  groupReviewLines,
  openDocumentsFrom,
  samePayeeLines,
  statementBalanceAt,
  withProposals,
} from "./bankPage";
import type { BankStatementRecord, Proposal } from "./types";

const base: Proposal = {
  action: "post",
  origin: "ai",
  statement_description: "",
  evidence: "required",
  confidence: "high",
  explanation: "",
};

describe("openDocumentsFrom", () => {
  it("keeps own invoices and receipts only", () => {
    const docs = openDocumentsFrom(
      [
        { id: "a", kind: "invoice", number: "1", buyer_name: "X", issue_date: "2026-01-01", grand_total: "10.50" },
        { id: "b", kind: "proforma", number: "2", issue_date: "2026-01-01", grand_total: 5 },
        { id: "c", kind: "receipt", number: "3", issue_date: "2026-01-01", grand_total: 5, business_id: "other" },
      ],
      new Set(["other"]),
    );
    expect(docs).toEqual([
      { id: "a", kind: "invoice", number: "1", buyer_name: "X", issue_date: "2026-01-01", grand_total: 10.5, currency: "MYR" },
    ]);
  });
});

describe("groupReviewLines", () => {
  it("sorts pending lines into the review groups", () => {
    const groups = groupReviewLines([
      bankLineRecord("none"),
      bankLineRecord("ask", { proposal: { ...base, action: "needs_input" } }),
      bankLineRecord("question", { proposal: { ...base, question: "What was it?" } }),
      bankLineRecord("low", { proposal: { ...base, confidence: "low" } }),
      bankLineRecord("rule", { proposal: { ...base, origin: "rule", confidence: "medium" } }),
      bankLineRecord("high", { proposal: base }),
      bankLineRecord("done", { status: "accepted", proposal: base }),
    ]);
    expect(groups.unreviewed.map((line) => line.id)).toEqual(["none"]);
    expect(groups.needsInput.map((line) => line.id)).toEqual(["ask", "question"]);
    expect(groups.lowConfidence.map((line) => line.id)).toEqual(["low"]);
    expect(groups.ready.map((line) => line.id)).toEqual(["rule", "high"]);
  });
});

describe("samePayeeLines", () => {
  it("finds other pending payments to the same payee that the AI is handling", () => {
    const line = bankLineRecord("a", { counterparty: "IFFAH DAYINI BINTI N" });
    const lines = [
      line,
      bankLineRecord("b", { counterparty: "Iffah Dayini Binti N.", proposal: { ...base, action: "needs_input" } }),
      bankLineRecord("c", { counterparty: "IFFAH DAYINI BINTI N", proposal: base }),
      bankLineRecord("rule", { counterparty: "IFFAH DAYINI BINTI N", proposal: { ...base, origin: "rule" } }),
      bankLineRecord("mine", { counterparty: "IFFAH DAYINI BINTI N", proposal: { ...base, origin: "user" } }),
      bankLineRecord("in", { counterparty: "IFFAH DAYINI BINTI N", direction: "in" }),
      bankLineRecord("done", { counterparty: "IFFAH DAYINI BINTI N", status: "accepted" }),
      bankLineRecord("other", { counterparty: "SOMEONE ELSE" }),
    ];
    expect(samePayeeLines(line, lines).map((item) => item.id)).toEqual(["b", "c"]);
    expect(samePayeeLines(bankLineRecord("x", { counterparty: null }), lines)).toEqual([]);
  });
});

describe("chunkLines", () => {
  it("splits lines into batches of the given size", () => {
    const lines = ["a", "b", "c", "d", "e"].map((id) => bankLineRecord(id));
    expect(chunkLines(lines, 2).map((batch) => batch.map((line) => line.id))).toEqual([
      ["a", "b"],
      ["c", "d"],
      ["e"],
    ]);
    expect(chunkLines([], 2)).toEqual([]);
  });
});

describe("withProposals", () => {
  it("applies proposals to the stored lines that are still pending", () => {
    const answer = { ...base, explanation: "new" };
    const stored = [
      bankLineRecord("a", { details: ["edited since"] }),
      bankLineRecord("b", { status: "accepted", proposal: base }),
    ];
    const updated = withProposals(
      [bankLineRecord("a"), bankLineRecord("b"), bankLineRecord("gone")],
      stored,
      new Map([
        ["a", answer],
        ["b", answer],
        ["gone", answer],
      ]),
    );
    expect(updated).toEqual([{ ...stored[0], proposal: answer }]);
  });

  it("lets the caller keep the earlier proposal", () => {
    const earlier = { ...base, explanation: "earlier" };
    const updated = withProposals(
      [bankLineRecord("a", { proposal: earlier })],
      [bankLineRecord("a", { proposal: earlier })],
      new Map([["a", { ...base, action: "needs_input" as const }]]),
      (current, next) => (next.action === "needs_input" ? current.proposal : next),
    );
    expect(updated[0].proposal).toBe(earlier);
  });
});

describe("statementBalanceAt", () => {
  const statement = {
    id: "dec",
    period_start: "2026-12-14",
    period_end: "2027-01-13",
    opening_balance: 1000,
    proof: { ok: true, computed_closing: 0, issues: [] },
  } as unknown as BankStatementRecord;
  const lines = [
    bankLineRecord("a", { statement_id: "dec", date: "2026-12-20", direction: "in", amount: 500 }),
    bankLineRecord("b", { statement_id: "dec", date: "2026-12-31", direction: "out", amount: 200 }),
    bankLineRecord("c", { statement_id: "dec", date: "2027-01-02", direction: "out", amount: 50 }),
  ];

  it("works out the balance at year end from the covering statement", () => {
    expect(statementBalanceAt([statement], lines, "2026-12-31")).toBe(1300);
  });

  it("returns null when no proven statement covers the date", () => {
    expect(statementBalanceAt([statement], lines, "2026-12-01")).toBeNull();
    expect(
      statementBalanceAt([{ ...statement, proof: { ok: false, computed_closing: 0, issues: [] } }], lines, "2026-12-31"),
    ).toBeNull();
  });
});
