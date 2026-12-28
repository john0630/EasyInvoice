import { describe, expect, it, vi } from "vitest";
import { bankLine } from "./__fixtures__/bankLines";
import { buildAccountantContext } from "./accountantContext";
import {
  CATEGORISE_BATCH_SIZE,
  categoriseBankLines,
  maskReference,
  parseExtractedStatement,
  parseReceiptReading,
  readReceiptWithAi,
  validateAiLine,
} from "./aiAccountant";

const context = buildAccountantContext({
  ya: 2026,
  ownerName: "Alex Tan",
  businessNames: ["Sample Trading"],
  usageProfiles: [
    {
      id: "car-1",
      name: "Car",
      kind: "vehicle",
      asset_id: null,
      years: [
        {
          ya: 2026,
          method: "declared",
          business_pct: 80,
          odometer_start: null,
          odometer_end: null,
          business_km: null,
          basis_note: "",
          vault_file_id: null,
        },
      ],
    },
  ],
  openDocuments: [],
});

function reply(content: unknown, status = 200) {
  return new Response(
    JSON.stringify(
      status === 200
        ? { choices: [{ message: { content: JSON.stringify(content) } }] }
        : { error: { message: "rate limited" } },
    ),
    { status },
  );
}

describe("maskReference", () => {
  it("keeps only the last four digits of long digit runs", () => {
    expect(maskReference("20261010HLBBMYKL040OQR12345678")).toBe("****1010HLBBMYKL040OQR****5678");
    expect(maskReference("Invoice 8002")).toBe("Invoice 8002");
  });
});

describe("validateAiLine", () => {
  const out = bankLine();

  it("accepts a valid expense and derives the tax treatment", () => {
    const proposal = validateAiLine(
      {
        seq: 1,
        action: "post",
        kind: "business_expense",
        expense_head: "motor_vehicle_expenses",
        usage_profile_kind: "vehicle",
        statement_description: "Tyres",
        evidence: "required",
        confidence: "high",
        explanation: "Car running cost.",
      },
      out,
      context,
    );
    expect(proposal).toMatchObject({
      action: "post",
      origin: "ai",
      kind: "business_expense",
      tax_treatment: "taxable",
      expense_head: "motor_vehicle_expenses",
      usage_profile_id: "car-1",
      confidence: "high",
    });
  });

  it("asks for a usage profile when none exists for a shared cost", () => {
    const proposal = validateAiLine(
      {
        action: "post",
        kind: "business_expense",
        expense_head: "rent",
        usage_profile_kind: "home_office",
        confidence: "high",
      },
      out,
      context,
    );
    expect(proposal.usage_profile_id).toBeNull();
    expect(proposal.confidence).toBe("low");
    expect(proposal.question).toMatch(/home office usage profile/);
  });

  it("rejects kinds that do not fit the direction and invalid heads", () => {
    expect(validateAiLine({ action: "post", kind: "business_income" }, out, context).action).toBe(
      "needs_input",
    );
    expect(
      validateAiLine({ action: "post", kind: "business_expense", expense_head: "snacks" }, out, context)
        .action,
    ).toBe("needs_input");
  });

  it("keeps drawings and capital on statement evidence and allows exempt other income", () => {
    expect(validateAiLine({ action: "post", kind: "drawing" }, out, context).evidence).toBe("statement");
    const interest = validateAiLine(
      { action: "post", kind: "other_income", tax_treatment: "exempt" },
      bankLine({ direction: "in" }),
      context,
    );
    expect(interest.tax_treatment).toBe("exempt");
  });
});

describe("categoriseBankLines", () => {
  it("sends masked lines in batches of 50 and maps answers by seq", async () => {
    const lines = Array.from({ length: CATEGORISE_BATCH_SIZE + 2 }, (_, index) =>
      bankLine({ seq: index + 1 }),
    );
    const bodies: Array<{ lines: Array<{ seq: number; details: string[] }> }> = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
      const prompt = JSON.parse(body.messages[1].content) as {
        lines: Array<{ seq: number; details: string[] }>;
      };
      bodies.push(prompt);
      return reply({
        lines: prompt.lines.map((line) => ({
          seq: line.seq,
          action: "post",
          kind: "business_expense",
          expense_head: "office_expenses",
          confidence: "medium",
        })),
      });
    }) as unknown as typeof fetch;

    const result = await categoriseBankLines({ apiKey: "sk-test", context, lines, fetchImpl });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(bodies[0].lines).toHaveLength(CATEGORISE_BATCH_SIZE);
    expect(bodies[1].lines).toHaveLength(2);
    expect(bodies[0].lines[0].details[2]).toBe("****1010HLBBMYKL040OQR****5678");
    expect(result.size).toBe(lines.length);
    expect(result.get(52)?.expense_head).toBe("office_expenses");
  });

  it("turns missing answers, unknown seqs and bad JSON into needs_input", async () => {
    const lines = [bankLine({ seq: 1 }), bankLine({ seq: 2 })];
    const fetchImpl = (async () =>
      reply({ lines: [{ seq: 1, action: "ignore" }, { seq: 99, action: "post" }] })) as unknown as typeof fetch;
    const result = await categoriseBankLines({ apiKey: "sk-test", context, lines, fetchImpl });
    expect(result.get(1)?.action).toBe("ignore");
    expect(result.get(2)).toMatchObject({ action: "needs_input", explanation: "The AI did not answer for this line." });

    const badJson = (async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: "not json" } }] }))) as unknown as typeof fetch;
    const bad = await categoriseBankLines({ apiKey: "sk-test", context, lines, fetchImpl: badJson });
    expect(bad.get(1)?.explanation).toBe("The AI returned invalid JSON.");
  });

  it("reports OpenAI errors on every line of the batch", async () => {
    const fetchImpl = (async () => reply(null, 429)) as unknown as typeof fetch;
    const result = await categoriseBankLines({
      apiKey: "sk-test",
      context,
      lines: [bankLine()],
      fetchImpl,
    });
    expect(result.get(1)).toMatchObject({ action: "needs_input", explanation: "rate limited" });
  });
});

describe("parseExtractedStatement", () => {
  it("accepts a well-formed statement", () => {
    const result = parseExtractedStatement(
      JSON.stringify({
        bank: "Sample Bank",
        period_start: "2026-10-01",
        period_end: "2026-10-31",
        opening_balance: "100.00",
        closing_balance: 150,
        lines: [{ date: "2026-10-02", direction: "in", amount: 50, details: ["X"], balance: 150 }],
      }),
    );
    expect(result.ok && result.statement.lines[0]).toMatchObject({ seq: 1, amount: 50, direction: "in" });
  });

  it("rejects missing balances and bad lines", () => {
    expect(parseExtractedStatement("{}").ok).toBe(false);
    const result = parseExtractedStatement(
      JSON.stringify({
        period_start: "2026-10-01",
        period_end: "2026-10-31",
        opening_balance: 0,
        closing_balance: 0,
        lines: [{ date: "02/10/2026", direction: "in", amount: 5 }],
      }),
    );
    expect(result).toEqual({ ok: false, error: "The AI returned an unreadable line 1." });
  });
});

describe("receipt reading", () => {
  it("parses totals and defaults the currency", () => {
    expect(parseReceiptReading(JSON.stringify({ vendor: "Shop", total: "12.5", date: "2026-10-01" }))).toEqual({
      ok: true,
      receipt: { vendor: "Shop", date: "2026-10-01", total: 12.5, currency: "MYR", reference: "" },
    });
    expect(parseReceiptReading(JSON.stringify({ vendor: "Shop" })).ok).toBe(false);
  });

  it("sends images as image input", async () => {
    let sent: unknown;
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return reply({ vendor: "Shop", total: 10 });
    }) as unknown as typeof fetch;
    const result = await readReceiptWithAi({
      apiKey: "sk-test",
      imageDataUrl: "data:image/png;base64,AAAA",
      fetchImpl,
    });
    expect(result.ok).toBe(true);
    const content = (sent as { messages: Array<{ content: unknown }> }).messages[1].content as Array<{
      type: string;
    }>;
    expect(content.map((part) => part.type)).toEqual(["text", "image_url"]);
  });
});
