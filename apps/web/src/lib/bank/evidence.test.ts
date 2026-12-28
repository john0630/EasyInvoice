import { describe, expect, it } from "vitest";
import { bankLineRecord, ledgerLine } from "./__fixtures__/bankLines";
import { missingEvidenceItems, summariseMissingEvidence } from "./evidence";
import { matchReceipt, vendorSimilarity } from "./receiptMatch";
import type { Proposal } from "./types";

const required: Proposal = {
  action: "post",
  origin: "ai",
  kind: "business_expense",
  statement_description: "",
  evidence: "required",
  confidence: "high",
  explanation: "",
};

function posted(id: string, amount: number, extra: Partial<Parameters<typeof bankLineRecord>[1]> = {}) {
  return bankLineRecord(id, {
    status: "accepted",
    proposal: required,
    ledger_line_id: `bank-${id}`,
    amount,
    ...extra,
  });
}

describe("missingEvidenceItems", () => {
  it("lists posted lines needing a receipt, largest first", () => {
    const lines = [
      posted("small", 20),
      posted("big", 900),
      posted("statement", 50, { proposal: { ...required, evidence: "statement" } }),
      posted("has-file", 70),
      bankLineRecord("pending"),
    ];
    const ledger = [
      ledgerLine({ id: "bank-small", amount: 20 }),
      ledgerLine({ id: "bank-big", amount: 900 }),
      ledgerLine({ id: "bank-statement", amount: 50 }),
      ledgerLine({ id: "bank-has-file", amount: 70, vault_file_id: "v1" }),
    ];
    const items = missingEvidenceItems(lines, ledger);
    expect(items.map((item) => item.bankLine.id)).toEqual(["big", "small"]);
    expect(summariseMissingEvidence(items)).toEqual({ count: 2, total: 920 });
  });
});

describe("matchReceipt", () => {
  const items = missingEvidenceItems(
    [
      posted("tyres", 135.6, { counterparty: "SAMPLE TYRES & ACCESSO", date: "2026-10-29" }),
      posted("other", 135, { counterparty: "ANOTHER SHOP", date: "2026-10-28" }),
      posted("old", 135.6, { counterparty: "SAMPLE TYRES & ACCESSO", date: "2026-08-01" }),
    ],
    [
      ledgerLine({ id: "bank-tyres" }),
      ledgerLine({ id: "bank-other" }),
      ledgerLine({ id: "bank-old" }),
    ],
  );

  it("ranks by vendor similarity within the amount and date windows", () => {
    const candidates = matchReceipt(
      { vendor: "Sample Tyres & Accessories Sdn Bhd", date: "2026-10-27", total: 135.6, currency: "MYR", reference: "" },
      items,
    );
    expect(candidates.map((candidate) => candidate.item.bankLine.id)).toEqual(["tyres", "other"]);
  });

  it("uses a 1% tolerance for foreign currency and respects the date window", () => {
    const foreign = matchReceipt(
      { vendor: "", date: null, total: 136.9, currency: "USD", reference: "" },
      items,
    );
    expect(foreign.map((candidate) => candidate.item.bankLine.id)).toContain("tyres");
    expect(
      matchReceipt({ vendor: "", date: "2026-11-05", total: 135.6, currency: "MYR", reference: "" }, items),
    ).toEqual([]);
  });

  it("scores vendor words against the payee", () => {
    expect(vendorSimilarity("Sample Telco Sdn Bhd", "SAMPLE TELCO SDN BHD")).toBe(1);
    expect(vendorSimilarity("Other", "SAMPLE TELCO")).toBe(0);
  });
});
