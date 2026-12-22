import {
  EXPENSE_HEADS,
  isExpenseHead,
  type ExpenseHead,
} from "@easy-invoice/tax";
import { taxTreatmentForKind } from "./taxLedgerPage";
import type { TaxLedgerKind, TaxLedgerLine } from "./taxStorage";

export const OPENAI_CATEGORISE_MODEL = "gpt-4o-mini";
export const OPENAI_CHAT_COMPLETIONS_URL = "/api/openai/v1/chat/completions";

export type CategoriseKind = "business_expense" | "capital_purchase" | "personal";

export type CategoriseSuggestion = {
  expense_head: ExpenseHead;
  statement_description: string;
  suggested_kind: CategoriseKind;
  category_valid: boolean;
  reason: string;
};

export type ParseCategoriseResult =
  | { ok: true; suggestion: CategoriseSuggestion }
  | { ok: false; error: string };

export type RequestCategoriseInput = {
  apiKey: string;
  line: TaxLedgerLine;
  selfBilled?: {
    number: string;
    supplier_name: string;
    descriptions: string[];
  };
  fetchImpl?: typeof fetch;
};

const SUGGESTED_KINDS = new Set<CategoriseKind>([
  "business_expense",
  "capital_purchase",
  "personal",
]);

export function canAnalyseWithOpenAi(apiKey: string): boolean {
  return apiKey.trim().length > 0;
}

export function isExpenseLikeKind(kind: TaxLedgerKind): boolean {
  return (
    kind === "business_expense" ||
    kind === "capital_purchase" ||
    kind === "personal"
  );
}

function isCategoriseKind(value: unknown): value is CategoriseKind {
  return typeof value === "string" && SUGGESTED_KINDS.has(value as CategoriseKind);
}

export function parseCategoriseResponse(raw: string): ParseCategoriseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, error: "OpenAI returned invalid JSON" };
  }
  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "OpenAI returned invalid JSON" };
  }
  const row = parsed as Record<string, unknown>;
  const expenseHead = typeof row.expense_head === "string" ? row.expense_head : "";
  if (!isExpenseHead(expenseHead)) {
    return { ok: false, error: "Unknown expense head" };
  }
  if (!isCategoriseKind(row.suggested_kind)) {
    return { ok: false, error: "Unknown suggested kind" };
  }
  if (
    row.suggested_kind === "capital_purchase" &&
    expenseHead !== "capital_purchase"
  ) {
    return { ok: false, error: "Capital purchase suggestions must use the Capital purchase head" };
  }
  const statementDescription =
    typeof row.statement_description === "string"
      ? row.statement_description.trim().slice(0, 200)
      : "";
  const reason = typeof row.reason === "string" ? row.reason.trim() : "";
  return {
    ok: true,
    suggestion: {
      expense_head: expenseHead,
      statement_description: statementDescription,
      suggested_kind: row.suggested_kind,
      category_valid: Boolean(row.category_valid),
      reason,
    },
  };
}

export function applyCategoriseAccept(
  line: TaxLedgerLine,
  suggestion: Pick<
    CategoriseSuggestion,
    "expense_head" | "statement_description" | "suggested_kind"
  >,
): TaxLedgerLine {
  const kind = suggestion.suggested_kind;
  return {
    ...line,
    kind,
    tax_treatment: taxTreatmentForKind(kind),
    expense_head: kind === "personal" ? "" : suggestion.expense_head,
    statement_description: suggestion.statement_description.trim().slice(0, 200),
  };
}

function categorisePrompt(input: RequestCategoriseInput): string {
  return JSON.stringify({
    task: "Malaysia sole-proprietor Form B working-paper categorisation. This is not tax advice.",
    allowed_heads: EXPENSE_HEADS,
    allowed_kinds: ["business_expense", "capital_purchase", "personal"],
    guidance: [
      "Capital purchase: an asset kept for the business, such as a motorcycle, vehicle, or equipment that should be capitalised.",
      "Motor vehicle expenses: running costs such as fuel, toll, parking, or servicing.",
      "Purchases: goods bought for resale or for use as trading stock.",
      "Other expenses: only when no other head fits.",
    ],
    line: {
      ya: input.line.ya,
      date: input.line.date,
      amount: input.line.amount,
      kind: input.line.kind,
      expense_head: input.line.expense_head ?? "",
      description: input.line.description,
      statement_description: input.line.statement_description ?? "",
    },
    self_billed: input.selfBilled ?? null,
    reply_json: {
      expense_head: "one allowed head id",
      statement_description: "short nature of the cost",
      suggested_kind: "business_expense | capital_purchase | personal",
      category_valid: "false when the current head is blank or should be amended",
      reason: "one or two sentences",
    },
  });
}

export async function requestLedgerCategorisation(
  input: RequestCategoriseInput,
): Promise<ParseCategoriseResult> {
  if (!canAnalyseWithOpenAi(input.apiKey)) {
    return { ok: false, error: "Enter an OpenAI API key" };
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(OPENAI_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: OPENAI_CATEGORISE_MODEL,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You categorise Malaysia sole-proprietor Form B ledger lines. Reply with a JSON object only. This is working-paper help, not tax advice.",
          },
          { role: "user", content: categorisePrompt(input) },
        ],
      }),
    });
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message === "Failed to fetch"
          ? "OpenAI categorisation needs pnpm dev so the local proxy can reach OpenAI"
          : error instanceof Error
            ? error.message
            : "OpenAI request failed",
    };
  }

  if (!response.ok) {
    let detail = `OpenAI request failed (${response.status})`;
    try {
      const body = (await response.json()) as {
        error?: { message?: string };
      };
      if (body.error?.message) detail = body.error.message;
    } catch {
      // Keep the status fallback.
    }
    return { ok: false, error: detail };
  }

  const body = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = body.choices?.[0]?.message?.content ?? "";
  return parseCategoriseResponse(content);
}
