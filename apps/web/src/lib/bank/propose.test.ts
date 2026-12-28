import { describe, expect, it, vi } from "vitest";
import { bankLineRecord, ledgerLine } from "./__fixtures__/bankLines";
import { buildAccountantContext } from "./accountantContext";
import type { OpenDocument } from "./invoiceMatch";
import { proposeForLines } from "./propose";
import type { PayeeRule } from "./types";

const context = buildAccountantContext({
  ya: 2026,
  ownerName: "Alex Tan",
  businessNames: ["Sample Trading"],
  usageProfiles: [],
  openDocuments: [],
});

const invoice: OpenDocument = {
  id: "doc-1",
  kind: "invoice",
  number: "INV-8042",
  buyer_name: "Sample Media Sdn Bhd",
  issue_date: "2026-09-20",
  grand_total: 2800,
  currency: "MYR",
};

const customerRule: PayeeRule = {
  id: "rule-media",
  counterparty_key: "SAMPLE MEDIA",
  direction: "in",
  contains: "",
  decision: {
    kind: "business_income",
    tax_treatment: "taxable",
    evidence: "required",
    statement_description: "Sales",
  },
  created_at: "2026-11-01T00:00:00.000Z",
};

const deposit = bankLineRecord("line-in", {
  direction: "in",
  amount: 2800,
  details: ["Invoice 8042", "SAMPLE MEDIA SDN BHD"],
  counterparty: "SAMPLE MEDIA SDN BHD",
});

function baseInput() {
  return {
    allLines: [],
    rules: [] as PayeeRule[],
    documents: [] as OpenDocument[],
    ledger: [],
    context,
    apiKey: "",
  };
}

describe("proposeForLines", () => {
  it("links an invoice before applying a remembered payee rule", async () => {
    const result = await proposeForLines({
      ...baseInput(),
      lines: [deposit],
      rules: [customerRule],
      documents: [invoice],
    });
    expect(result.get("line-in")).toMatchObject({ action: "link_invoice", document_id: "doc-1" });
  });

  it("uses the payee rule when no invoice fits", async () => {
    const result = await proposeForLines({
      ...baseInput(),
      lines: [{ ...deposit, amount: 999 }],
      rules: [customerRule],
      documents: [invoice],
    });
    expect(result.get("line-in")).toMatchObject({ action: "post", origin: "rule", kind: "business_income" });
  });

  it("links an existing manual entry before a payee rule", async () => {
    const out = bankLineRecord("line-out");
    const result = await proposeForLines({
      ...baseInput(),
      lines: [out],
      rules: [{ ...customerRule, counterparty_key: "SAMPLE SUPPLIER", direction: "out" }],
      ledger: [ledgerLine({})],
    });
    expect(result.get("line-out")).toMatchObject({ action: "link_ledger", ledger_line_id: "ledger-1" });
  });

  it("does not offer the same invoice or ledger entry twice", async () => {
    const result = await proposeForLines({
      ...baseInput(),
      lines: [deposit, { ...deposit, id: "line-in-2" }],
      documents: [invoice],
    });
    expect(result.get("line-in")?.action).toBe("link_invoice");
    expect(result.get("line-in-2")?.action).toBe("needs_input");

    const already = await proposeForLines({
      ...baseInput(),
      lines: [bankLineRecord("line-out")],
      allLines: [
        bankLineRecord("old", {
          status: "accepted",
          proposal: {
            action: "link_ledger",
            origin: "ledger",
            ledger_line_id: "ledger-1",
            statement_description: "",
            evidence: "required",
            confidence: "high",
            explanation: "",
          },
        }),
      ],
      ledger: [ledgerLine({})],
    });
    expect(already.get("line-out")?.action).toBe("needs_input");
  });

  it("asks for a key instead of guessing when there is no API key", async () => {
    const result = await proposeForLines({ ...baseInput(), lines: [bankLineRecord("a")] });
    expect(result.get("a")).toMatchObject({ action: "needs_input" });
    expect(result.get("a")?.explanation).toMatch(/OpenAI API key/);
  });

  it("sends only unmatched lines to the AI, renumbered across statements", async () => {
    const seen: number[] = [];
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
      const prompt = JSON.parse(body.messages[1].content) as {
        lines: Array<{ seq: number; owner_answer?: string }>;
      };
      seen.push(...prompt.lines.map((line) => line.seq));
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  lines: prompt.lines.map((line) => ({
                    seq: line.seq,
                    action: "post",
                    kind: "business_expense",
                    expense_head: "office_expenses",
                    confidence: line.owner_answer ? "high" : "medium",
                  })),
                }),
              },
            },
          ],
        }),
      );
    }) as unknown as typeof fetch;

    const result = await proposeForLines({
      ...baseInput(),
      apiKey: "sk-test",
      fetchImpl,
      lines: [
        deposit,
        bankLineRecord("s1-1", { seq: 1, statement_id: "s1" }),
        bankLineRecord("s2-1", { seq: 1, statement_id: "s2", counterparty: "OTHER SHOP" }),
      ],
      documents: [invoice],
      answers: { "s2-1": "Printer ink" },
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([1, 2]);
    expect(result.get("line-in")?.action).toBe("link_invoice");
    expect(result.get("s1-1")?.confidence).toBe("medium");
    expect(result.get("s2-1")?.confidence).toBe("high");
  });

  it("keeps the owner's answer on the proposal and sends it again on later runs", async () => {
    const sent: Array<string | undefined> = [];
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
      const prompt = JSON.parse(body.messages[1].content) as {
        lines: Array<{ seq: number; owner_answer?: string }>;
      };
      sent.push(...prompt.lines.map((line) => line.owner_answer));
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  lines: prompt.lines.map((line) => ({
                    seq: line.seq,
                    action: "post",
                    kind: "business_expense",
                    expense_head: "office_expenses",
                    confidence: "high",
                  })),
                }),
              },
            },
          ],
        }),
      );
    }) as unknown as typeof fetch;
    const input = { ...baseInput(), apiKey: "sk-test", fetchImpl };

    const first = await proposeForLines({
      ...input,
      lines: [bankLineRecord("a")],
      answers: { a: "Printer ink" },
    });
    expect(first.get("a")?.owner_answer).toBe("Printer ink");

    const again = await proposeForLines({
      ...input,
      lines: [bankLineRecord("a", { proposal: first.get("a")! })],
    });
    expect(sent).toEqual(["Printer ink", "Printer ink"]);
    expect(again.get("a")?.owner_answer).toBe("Printer ink");
  });
});
