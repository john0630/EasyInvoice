import { describe, expect, it } from "vitest";
import { bankLine, ledgerLine } from "./__fixtures__/bankLines";
import { matchInvoice, mentionsNumber, type OpenDocument } from "./invoiceMatch";
import { matchLedgerLine } from "./ledgerMatch";

function doc(overrides: Partial<OpenDocument>): OpenDocument {
  return {
    id: "doc-1",
    kind: "invoice",
    number: "INV-0042",
    buyer_name: "Sample Media Sdn Bhd",
    issue_date: "2026-09-20",
    grand_total: 2800,
    currency: "MYR",
    ...overrides,
  };
}

const deposit = bankLine({
  direction: "in",
  type_text: "Cr Adv-Interbank GIRO",
  details: ["COST OF SERVICES", "Invoice 8042", "SAMPLE MEDIA SDN BHD"],
  counterparty: "SAMPLE MEDIA SDN BHD",
  amount: 2800,
  date: "2026-10-10",
});

describe("mentionsNumber", () => {
  it("finds full numbers and digit runs without leading zeros", () => {
    expect(mentionsNumber("BCX 00000068 PAYMENT", "BCX-00000068")).toBe(true);
    expect(mentionsNumber("INVOICE 68", "BCX-00000068")).toBe(false);
    expect(mentionsNumber("INVOICE 8002", "INV-8002")).toBe(true);
    expect(mentionsNumber("INVOICE 18002", "INV-8002")).toBe(false);
  });
});

describe("matchInvoice", () => {
  it("links a deposit that quotes the invoice number with high confidence", () => {
    const proposal = matchInvoice(deposit, [doc({ number: "INV-8042", buyer_name: "Someone Else" })]);
    expect(proposal).toMatchObject({ action: "link_invoice", document_id: "doc-1", confidence: "high" });
  });

  it("links by customer name within 60 days of issue", () => {
    const line = { ...deposit, details: ["SAMPLE MEDIA SDN BHD"] };
    expect(matchInvoice(line, [doc({ number: "INV-9" })])?.confidence).toBe("high");
    expect(matchInvoice(line, [doc({ number: "INV-9", issue_date: "2026-07-01" })])).toBeNull();
    expect(matchInvoice(line, [doc({ number: "INV-9", issue_date: "2026-10-20" })])).toBeNull();
  });

  it("lists candidates with medium confidence when several invoices fit", () => {
    const line = { ...deposit, details: ["SAMPLE MEDIA SDN BHD"] };
    const proposal = matchInvoice(line, [
      doc({ id: "a", number: "INV-1", issue_date: "2026-09-01" }),
      doc({ id: "b", number: "INV-2", issue_date: "2026-10-01" }),
    ]);
    expect(proposal).toMatchObject({ document_id: "b", confidence: "medium" });
    expect(proposal?.candidates).toEqual(["b", "a"]);
  });

  it("falls back to a low-confidence amount match", () => {
    const line = { ...deposit, details: ["UNKNOWN PAYER"], counterparty: "UNKNOWN PAYER" };
    expect(matchInvoice(line, [doc({ number: "INV-9" })])?.confidence).toBe("low");
  });

  it("ignores payments, other amounts and claimed invoices", () => {
    expect(matchInvoice({ ...deposit, direction: "out" }, [doc({})])).toBeNull();
    expect(matchInvoice({ ...deposit, amount: 2799 }, [doc({})])).toBeNull();
    expect(matchInvoice(deposit, [doc({})], new Set(["doc-1"]))).toBeNull();
  });
});

describe("matchLedgerLine", () => {
  it("links to an entry the user already made for the same amount within a week", () => {
    const proposal = matchLedgerLine(bankLine(), [ledgerLine({})]);
    expect(proposal).toMatchObject({
      action: "link_ledger",
      ledger_line_id: "ledger-1",
      kind: "business_expense",
      confidence: "high",
    });
  });

  it("skips entries in the wrong direction, too far apart, linked or claimed", () => {
    const line = bankLine();
    expect(matchLedgerLine(line, [ledgerLine({ kind: "business_income" })])).toBeNull();
    expect(matchLedgerLine(line, [ledgerLine({ date: "2026-10-30" })])).toBeNull();
    expect(matchLedgerLine(line, [ledgerLine({ bank_line_id: "other" })])).toBeNull();
    expect(matchLedgerLine(line, [ledgerLine({})], new Set(["ledger-1"]))).toBeNull();
  });

  it("prefers the closest date and lists the others", () => {
    const proposal = matchLedgerLine(bankLine(), [
      ledgerLine({ id: "far", date: "2026-10-04" }),
      ledgerLine({ id: "near", date: "2026-10-11" }),
    ]);
    expect(proposal).toMatchObject({ ledger_line_id: "near", confidence: "medium" });
  });
});
