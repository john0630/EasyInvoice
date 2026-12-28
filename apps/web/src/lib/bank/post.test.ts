import { describe, expect, it, vi } from "vitest";
import type { TaxLedgerLine } from "../taxStorage";
import { bankLineRecord, ledgerLine } from "./__fixtures__/bankLines";
import { acceptBankLine, postedLedgerLineId, rejectBankLine, unpostBankLine, type PostDeps } from "./post";
import type { Proposal } from "./types";

function deps(overrides: Partial<PostDeps> = {}) {
  const saved: TaxLedgerLine[] = [];
  const deleted: string[] = [];
  const base: PostDeps = {
    saveLedgerLine: vi.fn(async (line: TaxLedgerLine) => {
      saved.push(line);
    }),
    deleteLedgerLine: vi.fn(async (id: string) => {
      deleted.push(id);
    }),
    saveBankLines: vi.fn(async () => {}),
    ...overrides,
  };
  return { deps: base, saved, deleted };
}

const expense: Proposal = {
  action: "post",
  origin: "ai",
  kind: "business_expense",
  tax_treatment: "taxable",
  expense_head: "telephone_and_internet",
  usage_profile_id: "phone-1",
  statement_description: "Mobile bill",
  evidence: "required",
  confidence: "high",
  explanation: "",
};

const statement = { vault_file_id: "vault-stmt" };

describe("acceptBankLine", () => {
  it("posts a ledger line from the bank line and the proposal", async () => {
    const { deps: d, saved } = deps();
    const line = bankLineRecord("s1-3", { details: ["Fund transfer", "monthly plan", "SAMPLE TELCO"], counterparty: "SAMPLE TELCO" });
    const accepted = await acceptBankLine(line, expense, { statement, ledger: [] }, d);

    expect(saved[0]).toMatchObject({
      id: postedLedgerLineId("s1-3"),
      ya: 2026,
      date: "2026-10-10",
      amount: 100,
      kind: "business_expense",
      source: "bank_statement",
      bank_line_id: "s1-3",
      vault_file_id: null,
      expense_head: "telephone_and_internet",
      usage_profile_id: "phone-1",
      description: "SAMPLE TELCO – monthly plan",
    });
    expect(accepted).toMatchObject({ status: "accepted", ledger_line_id: "bank-s1-3" });
  });

  it("uses the statement as evidence for statement-backed records", async () => {
    const { deps: d, saved } = deps();
    await acceptBankLine(
      bankLineRecord("s1-4", { direction: "in" }),
      { ...expense, kind: "capital_introduced", tax_treatment: "exempt", evidence: "statement" },
      { statement, ledger: [] },
      d,
    );
    expect(saved[0]).toMatchObject({ vault_file_id: "vault-stmt", usage_profile_id: null, expense_head: "" });
  });

  it("refuses to post the same bank line twice", async () => {
    const { deps: d } = deps();
    await expect(
      acceptBankLine(bankLineRecord("a", { ledger_line_id: "x" }), expense, { statement, ledger: [] }, d),
    ).rejects.toThrow(/already in the ledger/);
    await expect(
      acceptBankLine(bankLineRecord("a"), expense, { statement, ledger: [ledgerLine({ bank_line_id: "a" })] }, d),
    ).rejects.toThrow(/already in the ledger/);
  });

  it("links an imported invoice line and marks the invoice paid", async () => {
    const markDocumentPaid = vi.fn(async () => {});
    const { deps: d, saved } = deps({ markDocumentPaid });
    const invoiceLine = ledgerLine({ id: "inv-line", kind: "business_income", source: "invoice_import", source_document_id: "doc-1" });
    const accepted = await acceptBankLine(
      bankLineRecord("dep", { direction: "in", amount: 2800, date: "2026-10-12" }),
      { ...expense, action: "link_invoice", kind: "business_income", document_id: "doc-1" },
      { statement, ledger: [invoiceLine] },
      d,
    );
    expect(saved[0]).toMatchObject({ id: "inv-line", bank_line_id: "dep" });
    expect(markDocumentPaid).toHaveBeenCalledWith("doc-1", "2026-10-12", 2800);
    expect(accepted.ledger_line_id).toBe("inv-line");
  });

  it("imports the invoice first when it is not in the ledger yet", async () => {
    const importDocument = vi.fn(async () =>
      ledgerLine({ id: "new-inv", kind: "business_income", source: "invoice_import", source_document_id: "doc-2" }),
    );
    const { deps: d, saved } = deps({ importDocument });
    await acceptBankLine(
      bankLineRecord("dep", { direction: "in" }),
      { ...expense, action: "link_invoice", document_id: "doc-2" },
      { statement, ledger: [] },
      d,
    );
    expect(importDocument).toHaveBeenCalledWith("doc-2");
    expect(saved[0]).toMatchObject({ id: "new-inv", bank_line_id: "dep" });
  });

  it("links an existing manual entry instead of creating a new one", async () => {
    const { deps: d, saved } = deps();
    await acceptBankLine(
      bankLineRecord("out"),
      { ...expense, action: "link_ledger", ledger_line_id: "ledger-1" },
      { statement, ledger: [ledgerLine({})] },
      d,
    );
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ id: "ledger-1", source: "manual", bank_line_id: "out" });
  });

  it("ignores without touching the ledger and refuses needs_input", async () => {
    const { deps: d, saved } = deps();
    const ignored = await acceptBankLine(bankLineRecord("i"), { ...expense, action: "ignore" }, { statement, ledger: [] }, d);
    expect(ignored.status).toBe("ignored");
    expect(saved).toHaveLength(0);
    await expect(
      acceptBankLine(bankLineRecord("q"), { ...expense, action: "needs_input" }, { statement, ledger: [] }, d),
    ).rejects.toThrow(/Answer the question/);
  });

  it("removes the posted ledger line when saving the bank line fails", async () => {
    const { deps: d, deleted } = deps({
      saveBankLines: vi.fn(async () => {
        throw new Error("disk full");
      }),
    });
    await expect(acceptBankLine(bankLineRecord("f"), expense, { statement, ledger: [] }, d)).rejects.toThrow(
      "disk full",
    );
    expect(deleted).toEqual(["bank-f"]);
  });
});

describe("unpost and reject", () => {
  it("deletes a statement-posted line but only unlinks an invoice line", async () => {
    const { deps: d, saved, deleted } = deps();
    const posted = ledgerLine({ id: "bank-a", source: "bank_statement", bank_line_id: "a" });
    const pending = await unpostBankLine(
      bankLineRecord("a", { status: "accepted", ledger_line_id: "bank-a" }),
      [posted],
      d,
    );
    expect(deleted).toEqual(["bank-a"]);
    expect(pending).toMatchObject({ status: "pending", ledger_line_id: null });

    const invoiceLine = ledgerLine({ id: "inv", source: "invoice_import", bank_line_id: "b" });
    await unpostBankLine(bankLineRecord("b", { status: "accepted", ledger_line_id: "inv" }), [invoiceLine], d);
    expect(saved[0]).toMatchObject({ id: "inv", bank_line_id: null });
    expect(deleted).toEqual(["bank-a"]);
  });

  it("rejects only lines that are not posted", async () => {
    const { deps: d } = deps();
    expect((await rejectBankLine(bankLineRecord("r"), d)).status).toBe("rejected");
    await expect(rejectBankLine(bankLineRecord("r", { ledger_line_id: "x" }), d)).rejects.toThrow(/Undo/);
  });
});
