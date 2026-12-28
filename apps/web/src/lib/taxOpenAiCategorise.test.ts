import { describe, expect, it, vi } from "vitest";
import {
  applyCategoriseAccept,
  canAnalyseWithOpenAi,
  parseCategoriseResponse,
  requestLedgerCategorisation,
} from "./taxOpenAiCategorise";
import type { TaxLedgerLine } from "./taxStorage";

const expenseLine: TaxLedgerLine = {
  id: "be-1",
  ya: 2026,
  date: "2026-03-29",
  description: "self-billed SBI-0001",
  amount: 53000,
  kind: "business_expense",
  tax_treatment: "taxable",
  source: "invoice_import",
  expense_head: "",
  statement_description: "",
};

describe("parseCategoriseResponse", () => {
  it("accepts a valid JSON suggestion", () => {
    const result = parseCategoriseResponse(
      JSON.stringify({
        expense_head: "capital_purchase",
        statement_description: "Yamaha Tracer 9 GT motorcycle",
        suggested_kind: "capital_purchase",
        category_valid: false,
        reason: "A motorcycle kept for the business is capital expenditure.",
      }),
    );
    expect(result).toEqual({
      ok: true,
      suggestion: {
        expense_head: "capital_purchase",
        statement_description: "Yamaha Tracer 9 GT motorcycle",
        suggested_kind: "capital_purchase",
        category_valid: false,
        reason: "A motorcycle kept for the business is capital expenditure.",
        capital_candidate: null,
        usage_profile_kind: null,
      },
    });
  });

  it("reads capital and usage profile suggestions and drops invalid ones", () => {
    const capital = parseCategoriseResponse(
      JSON.stringify({
        expense_head: "capital_purchase",
        suggested_kind: "capital_purchase",
        capital_candidate: { asset_class: "motor_vehicle", confidence: "high" },
        usage_profile_kind: "vehicle",
      }),
    );
    expect(capital.ok && capital.suggestion).toMatchObject({
      capital_candidate: { asset_class: "motor_vehicle", confidence: "high" },
      usage_profile_kind: null,
    });

    const shared = parseCategoriseResponse(
      JSON.stringify({
        expense_head: "telephone_and_internet",
        suggested_kind: "business_expense",
        capital_candidate: { asset_class: "spaceship", confidence: "high" },
        usage_profile_kind: "internet",
      }),
    );
    expect(shared.ok && shared.suggestion).toMatchObject({
      capital_candidate: null,
      usage_profile_kind: "internet",
    });
  });

  it("rejects an unknown expense head", () => {
    expect(
      parseCategoriseResponse(
        JSON.stringify({
          expense_head: "supplies",
          statement_description: "Paper",
          suggested_kind: "business_expense",
          category_valid: false,
          reason: "Office cost.",
        }),
      ),
    ).toEqual({ ok: false, error: "Unknown expense head" });
  });

  it("rejects invalid JSON", () => {
    expect(parseCategoriseResponse("not-json")).toEqual({
      ok: false,
      error: "OpenAI returned invalid JSON",
    });
  });
});

describe("canAnalyseWithOpenAi", () => {
  it("does not allow analyse when the key is blank", () => {
    expect(canAnalyseWithOpenAi("")).toBe(false);
    expect(canAnalyseWithOpenAi("   ")).toBe(false);
    expect(canAnalyseWithOpenAi("sk-test")).toBe(true);
  });
});

describe("requestLedgerCategorisation", () => {
  it("does not call the API when the key is blank", async () => {
    const fetchImpl = vi.fn();
    const result = await requestLedgerCategorisation({
      apiKey: "",
      line: expenseLine,
      fetchImpl,
    });
    expect(result).toEqual({ ok: false, error: "Enter an OpenAI API key" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("posts categorisation through the local OpenAI proxy", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                expense_head: "capital_purchase",
                statement_description: "Yamaha Tracer 9 GT motorcycle",
                suggested_kind: "capital_purchase",
                category_valid: false,
                reason: "Capital asset.",
              }),
            },
          },
        ],
      }),
    });
    const result = await requestLedgerCategorisation({
      apiKey: "sk-test",
      line: expenseLine,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/openai/v1/chat/completions",
      expect.objectContaining({ method: "POST" }),
    );
  });
});

describe("applyCategoriseAccept", () => {
  it("clears usage links when a line stops being a business expense", () => {
    const next = applyCategoriseAccept(
      { ...expenseLine, usage_profile_id: "car", business_pct_override: 60 },
      { expense_head: "capital_purchase", statement_description: "Car", suggested_kind: "capital_purchase" },
    );
    expect(next).toMatchObject({ usage_profile_id: null, business_pct_override: null });
  });

  it("moves an accepted capital purchase off business expenses", () => {
    const next = applyCategoriseAccept(expenseLine, {
      expense_head: "capital_purchase",
      statement_description: "Yamaha Tracer 9 GT motorcycle",
      suggested_kind: "capital_purchase",
    });
    expect(next).toMatchObject({
      kind: "capital_purchase",
      tax_treatment: "taxable",
      expense_head: "capital_purchase",
      statement_description: "Yamaha Tracer 9 GT motorcycle",
    });
  });

  it("marks an accepted personal line as non-claimable", () => {
    const next = applyCategoriseAccept(expenseLine, {
      expense_head: "other_expenses",
      statement_description: "Personal camera",
      suggested_kind: "personal",
    });
    expect(next).toMatchObject({
      kind: "personal",
      tax_treatment: "non_claimable",
      expense_head: "",
      statement_description: "Personal camera",
    });
  });
});
