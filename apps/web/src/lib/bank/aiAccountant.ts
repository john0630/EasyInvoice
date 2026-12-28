import { isExpenseHead, type UsageProfileKind } from "@yisuan/tax";
import { taxTreatmentForKind } from "../taxLedgerPage";
import { OPENAI_CATEGORISE_MODEL, OPENAI_CHAT_COMPLETIONS_URL } from "../taxOpenAiCategorise";
import type { TaxLedgerKind, TaxTreatment } from "../taxStorage";
import { ALLOWED_EXPENSE_HEADS, type AccountantContext } from "./accountantContext";
import { round2 } from "./parsers/common";
import type {
  BankDirection,
  Confidence,
  ParsedBankLine,
  ParsedStatement,
  ParseResult,
  Proposal,
} from "./types";

export const CATEGORISE_BATCH_SIZE = 50;

const OUT_KINDS: TaxLedgerKind[] = [
  "business_expense",
  "capital_purchase",
  "drawing",
  "investment",
  "hp_instalment",
];
const IN_KINDS: TaxLedgerKind[] = ["business_income", "other_income", "capital_introduced"];
const USAGE_KINDS: UsageProfileKind[] = ["vehicle", "phone", "internet", "home_office", "laptop", "other"];
const CONFIDENCE: Confidence[] = ["high", "medium", "low"];
const STATEMENT_EVIDENCE_KINDS = new Set<TaxLedgerKind>(["capital_introduced", "drawing"]);

type Message =
  | { role: "system" | "user"; content: string }
  | {
      role: "user";
      content: Array<
        | { type: "text"; text: string }
        | { type: "image_url"; image_url: { url: string } }
      >;
    };

type ChatResult = { ok: true; content: string } | { ok: false; error: string };

async function chatJson(
  apiKey: string,
  messages: Message[],
  fetchImpl: typeof fetch = fetch,
): Promise<ChatResult> {
  if (!apiKey.trim()) return { ok: false, error: "Enter an OpenAI API key" };
  let response: Response;
  try {
    response = await fetchImpl(OPENAI_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: OPENAI_CATEGORISE_MODEL,
        response_format: { type: "json_object" },
        messages,
      }),
    });
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message === "Failed to fetch"
          ? "The AI accountant needs pnpm dev so the local proxy can reach OpenAI"
          : error instanceof Error
            ? error.message
            : "OpenAI request failed",
    };
  }
  if (!response.ok) {
    let detail = `OpenAI request failed (${response.status})`;
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (body.error?.message) detail = body.error.message;
    } catch {
      // Keep the status fallback.
    }
    return { ok: false, error: detail };
  }
  const body = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return { ok: true, content: body.choices?.[0]?.message?.content ?? "" };
}

function parseObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function text(value: unknown, max = 300): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Keeps the last 4 digits of long references so account numbers never leave the browser in full. */
export function maskReference(value: string): string {
  return value.replace(/\d{8,}/g, (digits) => `****${digits.slice(-4)}`);
}

export function needsInput(explanation: string, question?: string): Proposal {
  return {
    action: "needs_input",
    origin: "ai",
    statement_description: "",
    evidence: "required",
    confidence: "low",
    explanation,
    question,
  };
}

const SYSTEM_PROMPT = [
  "You are a Malaysian chartered accountant preparing Form B accounts (income statement, balance sheet, capital account) for a sole proprietor, working from their business bank account.",
  "Reply with a JSON object only. This is working-paper help that the owner reviews; it is not tax advice.",
  "Rules:",
  "- Never invent amounts, dates or lines. Answer only for the seq values you are given, one answer per seq.",
  "- The account is used only for the business. Money from the owner is capital_introduced. Money to the owner is drawing unless the bank text names a business cost it reimburses, then business_expense with that cost.",
  "- Customer receipts are business_income. Payments to an investment or unit trust manager are investment, not an expense.",
  "- Equipment, devices, furniture or vehicles above RM1,000 that last more than a year are capital_purchase with expense_head capital_purchase.",
  "- Motor running costs, phone, internet and home costs (condo management or JMB fees, rent, electricity at home) are shared with private use: give usage_profile_kind, and usage_profile_id when a matching profile exists in the context.",
  "- Payments to an individual with no stated purpose: confidence low with a question asking what it was for.",
  "- When you are not reasonably sure, use action needs_input with a short question instead of guessing.",
  "- owner_answer is the owner's own explanation of that line. Treat it as fact and propose from it. Ask again only if it still leaves the treatment unclear, and then ask something different.",
  "- ignore is only for movements that are not records at all, such as a transfer reversed the same day.",
].join("\n");

type CategoriseRequestLine = {
  seq: number;
  date: string;
  direction: BankDirection;
  amount: number;
  type_text: string;
  details: string[];
  counterparty: string | null;
  owner_answer?: string;
};

function requestLine(line: ParsedBankLine, answer?: string): CategoriseRequestLine {
  return {
    seq: line.seq,
    date: line.date,
    direction: line.direction,
    amount: line.amount,
    type_text: line.type_text,
    details: line.details.map(maskReference),
    counterparty: line.counterparty,
    ...(answer ? { owner_answer: answer } : {}),
  };
}

function categorisePrompt(context: AccountantContext, lines: CategoriseRequestLine[]): string {
  return JSON.stringify({
    context,
    allowed_kinds: { out: OUT_KINDS, in: IN_KINDS },
    allowed_expense_heads: ALLOWED_EXPENSE_HEADS,
    usage_profile_kinds: USAGE_KINDS,
    lines,
    reply_json: {
      lines: [
        {
          seq: "number from the request",
          action: "post | ignore | needs_input",
          kind: "one allowed kind for the line's direction (post only)",
          expense_head: "allowed head id for business_expense or capital_purchase, else empty",
          tax_treatment: "for other_income only: taxable or exempt",
          usage_profile_kind: "usage profile kind or null",
          usage_profile_id: "id from context.usage_profiles or null",
          statement_description: "short nature of the record, max 80 characters",
          evidence: "required (receipt or invoice needed) | statement (the bank statement is enough: interest, bank charges, owner transfers)",
          confidence: "high | medium | low",
          explanation: "one or two plain sentences for the owner",
          question: "question for the owner, or empty",
        },
      ],
    },
  });
}

/** Turns one AI answer into a proposal, or explains why it was rejected. */
export function validateAiLine(
  raw: Record<string, unknown>,
  line: ParsedBankLine,
  context: AccountantContext,
): Proposal {
  const explanation = text(raw.explanation, 400);
  const question = text(raw.question, 300) || undefined;
  const confidence = CONFIDENCE.find((item) => item === raw.confidence) ?? "low";
  if (raw.action === "needs_input") {
    return needsInput(explanation || "The AI accountant needs more information.", question);
  }
  if (raw.action === "ignore") {
    return {
      action: "ignore",
      origin: "ai",
      statement_description: text(raw.statement_description, 80),
      evidence: "statement",
      confidence,
      explanation,
      question,
    };
  }
  if (raw.action !== "post") return needsInput("The AI gave an unknown action for this line.");

  const allowed = line.direction === "in" ? IN_KINDS : OUT_KINDS;
  const kind = allowed.find((item) => item === raw.kind);
  if (!kind) return needsInput(`The AI suggested "${String(raw.kind)}", which does not fit this ${line.direction === "in" ? "deposit" : "payment"}.`);

  let expenseHead: string | undefined;
  if (kind === "capital_purchase") expenseHead = "capital_purchase";
  if (kind === "business_expense") {
    const head = text(raw.expense_head);
    if (!isExpenseHead(head) || head === "capital_purchase") {
      return needsInput("The AI did not give a valid expense category.");
    }
    expenseHead = head;
  }

  let treatment: TaxTreatment = taxTreatmentForKind(kind);
  if (kind === "other_income" && raw.tax_treatment === "exempt") treatment = "exempt";

  const usageKind =
    kind === "business_expense" ? (USAGE_KINDS.find((item) => item === raw.usage_profile_kind) ?? null) : null;
  const profile =
    kind === "business_expense"
      ? context.usage_profiles.find((item) => item.id === raw.usage_profile_id) ??
        (usageKind ? context.usage_profiles.find((item) => item.kind === usageKind) : undefined)
      : undefined;
  const evidence =
    raw.evidence === "statement" || STATEMENT_EVIDENCE_KINDS.has(kind) ? "statement" : "required";

  return {
    action: "post",
    origin: "ai",
    kind,
    tax_treatment: treatment,
    expense_head: expenseHead,
    usage_profile_id: profile?.id ?? null,
    usage_profile_kind: usageKind,
    statement_description: text(raw.statement_description, 80) || line.counterparty || line.type_text,
    evidence,
    confidence: usageKind && !profile ? "low" : confidence,
    explanation,
    question:
      question ??
      (usageKind && !profile
        ? `Set up a ${usageKind.replace("_", " ")} usage profile so the business share can be claimed.`
        : undefined),
  };
}

export type CategoriseInput = {
  apiKey: string;
  context: AccountantContext;
  lines: ParsedBankLine[];
  /** Owner answers to earlier questions, by seq. */
  answers?: Record<number, string>;
  fetchImpl?: typeof fetch;
};

/** Proposals by seq for every line given; failures become `needs_input` with the reason. */
export async function categoriseBankLines(input: CategoriseInput): Promise<Map<number, Proposal>> {
  const result = new Map<number, Proposal>();
  for (let start = 0; start < input.lines.length; start += CATEGORISE_BATCH_SIZE) {
    const batch = input.lines.slice(start, start + CATEGORISE_BATCH_SIZE);
    const reply = await chatJson(
      input.apiKey,
      [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: categorisePrompt(
            input.context,
            batch.map((line) => requestLine(line, input.answers?.[line.seq])),
          ),
        },
      ],
      input.fetchImpl,
    );
    if (!reply.ok) {
      for (const line of batch) result.set(line.seq, needsInput(reply.error));
      continue;
    }
    const body = parseObject(reply.content);
    const answers = Array.isArray(body?.lines) ? (body.lines as unknown[]) : [];
    const bySeq = new Map<number, Record<string, unknown>>();
    for (const answer of answers) {
      if (answer && typeof answer === "object") {
        const row = answer as Record<string, unknown>;
        const seq = Number(row.seq);
        if (Number.isInteger(seq) && !bySeq.has(seq)) bySeq.set(seq, row);
      }
    }
    for (const line of batch) {
      const row = bySeq.get(line.seq);
      result.set(
        line.seq,
        row
          ? validateAiLine(row, line, input.context)
          : needsInput(body ? "The AI did not answer for this line." : "The AI returned invalid JSON."),
      );
    }
  }
  return result;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function money(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? round2(parsed) : null;
}

/** Shape check for an AI-extracted statement; the caller still runs the balance proof. */
export function parseExtractedStatement(raw: string): ParseResult {
  const body = parseObject(raw);
  if (!body) return { ok: false, error: "The AI returned invalid JSON." };
  const opening = money(body.opening_balance);
  const closing = money(body.closing_balance);
  const periodStart = text(body.period_start);
  const periodEnd = text(body.period_end);
  if (opening == null || closing == null || !ISO_DATE.test(periodStart) || !ISO_DATE.test(periodEnd)) {
    return { ok: false, error: "The AI could not read the statement period and balances." };
  }
  const rawLines = Array.isArray(body.lines) ? (body.lines as Record<string, unknown>[]) : [];
  const lines: ParsedBankLine[] = [];
  for (const [index, row] of rawLines.entries()) {
    const amount = money(row?.amount);
    const date = text(row?.date);
    if (amount == null || amount <= 0 || !ISO_DATE.test(date) || (row.direction !== "in" && row.direction !== "out")) {
      return { ok: false, error: `The AI returned an unreadable line ${index + 1}.` };
    }
    lines.push({
      seq: index + 1,
      date,
      type_text: text(row.type_text, 120),
      details: Array.isArray(row.details) ? row.details.map((item) => text(item, 120)).filter(Boolean) : [],
      direction: row.direction,
      amount,
      balance: money(row.balance),
      reference: text(row.reference, 60) || null,
      counterparty: text(row.counterparty, 120) || null,
    });
  }
  const statement: ParsedStatement = {
    bank: text(body.bank, 60) || "unknown",
    account_name: text(body.account_name, 120),
    account_number: text(body.account_number, 40),
    currency: text(body.currency, 3) || "MYR",
    period_start: periodStart,
    period_end: periodEnd,
    statement_date: ISO_DATE.test(text(body.statement_date)) ? text(body.statement_date) : periodEnd,
    opening_balance: opening,
    closing_balance: closing,
    footer: null,
    lines,
  };
  return { ok: true, statement };
}

export async function extractStatementWithAi(input: {
  apiKey: string;
  pageText: string;
  fetchImpl?: typeof fetch;
}): Promise<ParseResult> {
  const reply = await chatJson(
    input.apiKey,
    [
      {
        role: "system",
        content:
          "You transcribe bank statements into JSON exactly as printed. Never invent or correct figures. Reply with a JSON object only.",
      },
      {
        role: "user",
        content: JSON.stringify({
          reply_json: {
            bank: "bank name",
            account_name: "",
            account_number: "",
            currency: "MYR",
            period_start: "YYYY-MM-DD",
            period_end: "YYYY-MM-DD",
            statement_date: "YYYY-MM-DD",
            opening_balance: 0,
            closing_balance: 0,
            lines: [
              {
                date: "YYYY-MM-DD",
                type_text: "transaction type as printed",
                details: ["each further description line"],
                direction: "in (deposit/credit) | out (withdrawal/debit)",
                amount: 0,
                balance: "running balance or null when not printed",
                reference: "reference or null",
                counterparty: "payer or payee name or null",
              },
            ],
          },
          statement_text: input.pageText,
        }),
      },
    ],
    input.fetchImpl,
  );
  if (!reply.ok) return { ok: false, error: reply.error };
  return parseExtractedStatement(reply.content);
}

export type ReceiptReading = {
  vendor: string;
  date: string | null;
  total: number;
  currency: string;
  reference: string;
};

export type ReceiptReadResult = { ok: true; receipt: ReceiptReading } | { ok: false; error: string };

export function parseReceiptReading(raw: string): ReceiptReadResult {
  const body = parseObject(raw);
  if (!body) return { ok: false, error: "The AI returned invalid JSON." };
  const total = money(body.total);
  if (total == null || total <= 0) return { ok: false, error: "No total found on the receipt." };
  const date = text(body.date);
  return {
    ok: true,
    receipt: {
      vendor: text(body.vendor, 120),
      date: ISO_DATE.test(date) ? date : null,
      total,
      currency: (text(body.currency, 3) || "MYR").toUpperCase(),
      reference: text(body.reference, 60),
    },
  };
}

/** Reads a receipt from its text layer or, for scans and photos, from an image data URL. */
export async function readReceiptWithAi(input: {
  apiKey: string;
  text?: string;
  imageDataUrl?: string;
  fetchImpl?: typeof fetch;
}): Promise<ReceiptReadResult> {
  const instructions = JSON.stringify({
    task: "Read this receipt or invoice. Give the amount actually paid, not a subtotal.",
    reply_json: {
      vendor: "seller name",
      date: "YYYY-MM-DD or empty",
      total: 0,
      currency: "ISO code, MYR when not shown",
      reference: "receipt or invoice number, or empty",
    },
    ...(input.text ? { receipt_text: input.text.slice(0, 12_000) } : {}),
  });
  const userMessage: Message = input.imageDataUrl
    ? {
        role: "user",
        content: [
          { type: "text", text: instructions },
          { type: "image_url", image_url: { url: input.imageDataUrl } },
        ],
      }
    : { role: "user", content: instructions };
  const reply = await chatJson(
    input.apiKey,
    [
      { role: "system", content: "You read receipts and invoices. Reply with a JSON object only." },
      userMessage,
    ],
    input.fetchImpl,
  );
  if (!reply.ok) return { ok: false, error: reply.error };
  return parseReceiptReading(reply.content);
}
