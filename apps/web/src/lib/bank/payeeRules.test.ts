import { describe, expect, it } from "vitest";
import { bankLine } from "./__fixtures__/bankLines";
import {
  builtInProposal,
  findPayeeRule,
  isOwnerName,
  normaliseCounterparty,
  proposalFromRule,
  ruleFromProposal,
} from "./payeeRules";
import type { PayeeRule, Proposal } from "./types";

function rule(overrides: Partial<PayeeRule>): PayeeRule {
  return {
    id: "r",
    counterparty_key: "SAMPLE SUPPLIER",
    direction: "out",
    contains: "",
    decision: {
      kind: "business_expense",
      tax_treatment: "taxable",
      expense_head: "office_expenses",
      evidence: "required",
      statement_description: "Office supplies",
    },
    created_at: "2026-11-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("normaliseCounterparty", () => {
  it("drops punctuation, (M) markers and company suffixes", () => {
    expect(normaliseCounterparty("Sample Media (Malaysia) Sdn. Bhd.")).toBe("SAMPLE MEDIA");
    expect(normaliseCounterparty("SAMPLE TELCO BERHAD")).toBe("SAMPLE TELCO");
    expect(normaliseCounterparty("A & B GLOBAL SDN BHD")).toBe("A & B GLOBAL");
    expect(normaliseCounterparty(null)).toBe("");
  });
});

describe("findPayeeRule", () => {
  it("matches by payee and direction", () => {
    const rules = [rule({ id: "in", direction: "in" }), rule({ id: "out" })];
    expect(findPayeeRule(bankLine(), rules)?.id).toBe("out");
    expect(findPayeeRule(bankLine({ counterparty: "OTHER SHOP" }), rules)).toBeNull();
  });

  it("prefers a rule with matching contains text", () => {
    const rules = [
      rule({ id: "plain" }),
      rule({ id: "specific", contains: "LAPTOP REPAIR" }),
    ];
    expect(findPayeeRule(bankLine(), rules)?.id).toBe("plain");
    expect(
      findPayeeRule(bankLine({ details: ["Fund transfer", "laptop repair", "SAMPLE SUPPLIER"] }), rules)?.id,
    ).toBe("specific");
  });

  it("supports payee-less rules keyed only by text", () => {
    const rules = [rule({ id: "fee", counterparty_key: "", contains: "SERVICE CHARGE" })];
    expect(
      findPayeeRule(bankLine({ counterparty: null, type_text: "Service Charge", details: [] }), rules)?.id,
    ).toBe("fee");
  });

  it("round-trips a proposal through a rule", () => {
    const proposal: Proposal = {
      action: "post",
      origin: "user",
      kind: "business_expense",
      tax_treatment: "taxable",
      expense_head: "telephone_and_internet",
      usage_profile_id: "phone-1",
      statement_description: "Mobile bill",
      evidence: "required",
      confidence: "high",
      explanation: "",
    };
    const saved = ruleFromProposal(bankLine({ counterparty: "Sample Telco Sdn Bhd" }), proposal, {
      id: "r1",
      contains: "bill",
      now: new Date("2026-11-01T00:00:00Z"),
    });
    expect(saved).toMatchObject({ counterparty_key: "SAMPLE TELCO", contains: "BILL" });
    const replay = proposalFromRule(saved, bankLine());
    expect(replay).toMatchObject({
      action: "post",
      origin: "rule",
      kind: "business_expense",
      expense_head: "telephone_and_internet",
      usage_profile_id: "phone-1",
      confidence: "high",
    });
  });
});

describe("built-in proposals", () => {
  it("records bank interest as exempt other income with the statement as evidence", () => {
    const proposal = builtInProposal(
      bankLine({ direction: "in", type_text: "Interest", details: [], counterparty: null }),
      "ALEX TAN",
    );
    expect(proposal).toMatchObject({
      origin: "builtin",
      kind: "other_income",
      tax_treatment: "exempt",
      evidence: "statement",
    });
  });

  it("records a deposit from the owner as capital introduced", () => {
    const proposal = builtInProposal(
      bankLine({ direction: "in", counterparty: "ALEX TAN WEI MI" }),
      "Alex Tan Wei Ming",
    );
    expect(proposal?.kind).toBe("capital_introduced");
    expect(builtInProposal(bankLine({ counterparty: "ALEX TAN WEI MI" }), "Alex Tan Wei Ming")).toBeNull();
  });

  it("matches owner names cut short by the bank, but not other people", () => {
    expect(isOwnerName("ALEX TAN WEI MI", "ALEX TAN WEI MING")).toBe(true);
    expect(isOwnerName("ALEX TAN", "ALEX TAN WEI MING")).toBe(true);
    expect(isOwnerName("ALEX", "ALEX TAN WEI MING")).toBe(false);
    expect(isOwnerName("ALEX LIM", "ALEX TAN WEI MING")).toBe(false);
  });
});
