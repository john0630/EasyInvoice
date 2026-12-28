import type { BankDirection, ParsedBankLine, PayeeRule, Proposal, RuleDecision } from "./types";

const COMPANY_SUFFIXES = [
  "SENDIRIAN BERHAD",
  "SDN BHD",
  "SDN",
  "BERHAD",
  "BHD",
  "PLT",
  "PTE LTD",
  "LTD",
  "LLC",
  "INC",
];

/** Upper-case payee name without punctuation, `(M)` markers or company suffixes. */
export function normaliseCounterparty(name: string | null | undefined): string {
  let text = (name ?? "")
    .toUpperCase()
    .replace(/\(M\)|\(MALAYSIA\)/g, " ")
    .replace(/[^A-Z0-9& ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const suffix of COMPANY_SUFFIXES) {
    if (text.endsWith(` ${suffix}`)) text = text.slice(0, -suffix.length - 1).trim();
  }
  return text;
}

/** All of the bank's text for a line, upper-cased, for `contains` matching. */
export function bankLineText(line: Pick<ParsedBankLine, "type_text" | "details">): string {
  return [line.type_text, ...line.details].join(" ").toUpperCase().replace(/\s+/g, " ");
}

function ruleMatches(rule: PayeeRule, line: ParsedBankLine, key: string): boolean {
  if (rule.direction !== line.direction) return false;
  const contains = rule.contains.trim().toUpperCase();
  if (!rule.counterparty_key) {
    return contains !== "" && bankLineText(line).includes(contains);
  }
  if (rule.counterparty_key !== key) return false;
  return contains === "" || bankLineText(line).includes(contains);
}

/** The most specific matching rule: one with `contains` text wins over a plain payee rule. */
export function findPayeeRule(line: ParsedBankLine, rules: PayeeRule[]): PayeeRule | null {
  const key = normaliseCounterparty(line.counterparty);
  const matches = rules.filter((rule) => ruleMatches(rule, line, key));
  if (matches.length === 0) return null;
  return (
    matches.find((rule) => rule.contains.trim() !== "") ??
    matches[0]
  );
}

export function proposalFromRule(rule: PayeeRule, line: ParsedBankLine): Proposal {
  return {
    action: "post",
    origin: "rule",
    ...rule.decision,
    statement_description:
      rule.decision.statement_description || line.counterparty || line.type_text,
    confidence: "high",
    explanation: `You told me how to record ${rule.counterparty_key || rule.contains} before.`,
  };
}

export function ruleFromProposal(
  line: ParsedBankLine,
  proposal: Proposal,
  options: { id: string; contains?: string; now?: Date },
): PayeeRule {
  const decision: RuleDecision = {
    kind: proposal.kind,
    tax_treatment: proposal.tax_treatment,
    expense_head: proposal.expense_head,
    usage_profile_id: proposal.usage_profile_id ?? null,
    business_pct_override: proposal.business_pct_override ?? null,
    evidence: proposal.evidence,
    statement_description: proposal.statement_description,
  };
  return {
    id: options.id,
    counterparty_key: normaliseCounterparty(line.counterparty),
    direction: line.direction,
    contains: (options.contains ?? "").trim().toUpperCase(),
    decision,
    created_at: (options.now ?? new Date()).toISOString(),
  };
}

const INTEREST_PATTERN = /\b(INTEREST|PROFIT PAID|HIBAH|DIVIDEND CREDIT)\b/;

/** True when the payee looks like the owner: same name, allowing for the bank cutting it short. */
export function isOwnerName(counterparty: string | null, ownerName: string): boolean {
  const payee = normaliseCounterparty(counterparty);
  const owner = normaliseCounterparty(ownerName);
  if (!payee || !owner) return false;
  if (payee === owner) return true;
  const payeeTokens = payee.split(" ");
  const ownerTokens = owner.split(" ");
  if (payeeTokens.length < 2) return false;
  const last = payeeTokens.length - 1;
  return payeeTokens.every((token, index) =>
    index === last ? ownerTokens[index]?.startsWith(token) : ownerTokens[index] === token,
  );
}

/** Lines whose treatment does not need judgement: bank interest, and money the owner puts in. */
export function builtInProposal(
  line: ParsedBankLine,
  ownerName: string,
): Proposal | null {
  const text = bankLineText(line);
  if (line.direction === "in" && INTEREST_PATTERN.test(text)) {
    return {
      action: "post",
      origin: "builtin",
      kind: "other_income",
      tax_treatment: "exempt",
      statement_description: "Bank interest",
      evidence: "statement",
      confidence: "high",
      explanation:
        "Interest paid by the bank. For an individual, interest from a Malaysian bank is exempt, so it is kept out of business income. The statement is the evidence.",
    };
  }
  if (line.direction === "in" && isOwnerName(line.counterparty, ownerName)) {
    return {
      action: "post",
      origin: "builtin",
      kind: "capital_introduced",
      tax_treatment: "exempt",
      statement_description: "Capital introduced by owner",
      evidence: "statement",
      confidence: "high",
      explanation:
        "Money you moved into the business account from your own account. It is capital, not income. The statement is the evidence.",
    };
  }
  return null;
}

export function directionLabel(direction: BankDirection): string {
  return direction === "in" ? "Money in" : "Money out";
}
