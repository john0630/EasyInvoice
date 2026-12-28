import {
  EXPENSE_HEADS,
  YA2026_CAPITAL_ALLOWANCE,
  isExpenseHead,
  type AssetClass,
  type ExpenseHead,
  type UsageProfileKind,
} from "@easy-invoice/tax";
import { taxTreatmentForKind } from "./taxLedgerPage";
import type { TaxLedgerKind, TaxLedgerLine } from "./taxStorage";

export const OPENAI_CATEGORISE_MODEL = "gpt-4o-mini";
export const OPENAI_CHAT_COMPLETIONS_URL = "/api/openai/v1/chat/completions";

export type CategoriseKind = "business_expense" | "capital_purchase" | "personal";

export type CapitalCandidate = {
  asset_class: AssetClass;
  confidence: "low" | "medium" | "high";
};

export type CategoriseSuggestion = {
  expense_head: ExpenseHead;
  statement_description: string;
  suggested_kind: CategoriseKind;
  category_valid: boolean;
  reason: string;
  /** Suggestion only; the user confirms before anything changes. */
  capital_candidate: CapitalCandidate | null;
  usage_profile_kind: UsageProfileKind | null;
};

const ASSET_CLASSES = Object.keys(YA2026_CAPITAL_ALLOWANCE.rates) as AssetClass[];
const USAGE_PROFILE_KINDS: UsageProfileKind[] = [
  "vehicle",
  "phone",
  "internet",
  "home_office",
  "laptop",
  "other",
];
const CONFIDENCE = ["low", "medium", "high"] as const;

function parseCapitalCandidate(value: unknown): CapitalCandidate | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const assetClass = ASSET_CLASSES.find((item) => item === row.asset_class);
  const confidence = CONFIDENCE.find((item) => item === row.confidence);
  return assetClass && confidence ? { asset_class: assetClass, confidence } : null;
}

function parseUsageProfileKind(value: unknown): UsageProfileKind | null {
  return USAGE_PROFILE_KINDS.find((item) => item === value) ?? null;
}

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
      capital_candidate: parseCapitalCandidate(row.capital_candidate),
      usage_profile_kind:
        row.suggested_kind === "business_expense"
          ? parseUsageProfileKind(row.usage_profile_kind)
          : null,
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
  const accepted: TaxLedgerLine = {
    ...line,
    kind,
    tax_treatment: taxTreatmentForKind(kind),
    expense_head: kind === "personal" ? "" : suggestion.expense_head,
    statement_description: suggestion.statement_description.trim().slice(0, 200),
  };
  if (kind !== "business_expense") {
    accepted.usage_profile_id = null;
    accepted.business_pct_override = null;
    accepted.non_deductible_reason = null;
  }
  return accepted;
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
      "capital_candidate: when the item is equipment, a device, furniture, or a vehicle that lasts more than a year, give its asset_class and your confidence; otherwise null.",
      "usage_profile_kind: when a business expense is often shared with private use (car running costs, phone bills, internet bills, home office costs), give the kind of usage profile; otherwise null.",
    ],
    asset_classes: ASSET_CLASSES,
    usage_profile_kinds: USAGE_PROFILE_KINDS,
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
      capital_candidate: "{ asset_class, confidence: low | medium | high } or null",
      usage_profile_kind: "one usage profile kind or null",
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
