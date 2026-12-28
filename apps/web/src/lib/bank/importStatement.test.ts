import { describe, expect, it, vi } from "vitest";
import { buildHongLeongItems, OCTOBER_ROWS } from "./__fixtures__/hongLeongFixture";
import {
  buildStatementRecords,
  findDuplicateStatement,
  importStatementFile,
  readStatementPdf,
  type ImportFileDeps,
} from "./importStatement";
import type { PdfjsLike } from "./pdfText";
import type { BankLineRecord, BankStatementRecord, PdfTextItem } from "./types";

function fakePdfjs(items: PdfTextItem[]): PdfjsLike {
  const pages = Math.max(1, ...items.map((item) => item.page));
  return {
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: pages,
        getPage: async (pageNo: number) => ({
          getTextContent: async () => ({
            items: items
              .filter((item) => item.page === pageNo)
              .map((item) => ({ str: item.str, width: item.width, transform: [1, 0, 0, 1, item.x, item.y] })),
          }),
        }),
      }),
    }),
  };
}

const goodItems = buildHongLeongItems({ opening: 11572.13, rows: OCTOBER_ROWS });
const brokenItems = buildHongLeongItems({
  opening: 11572.13,
  rows: OCTOBER_ROWS,
  footerOverride: { closing: 1 },
});

describe("readStatementPdf", () => {
  it("uses the parser when the statement proves", async () => {
    const fetchImpl = vi.fn();
    const result = await readStatementPdf(new Uint8Array([1]), {
      pdfjs: fakePdfjs(goodItems),
      apiKey: "sk-test",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.ok && result.method).toBe("parser");
    expect(result.ok && result.proof.ok).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns the unproven parser result when there is no key", async () => {
    const result = await readStatementPdf(new Uint8Array([1]), { pdfjs: fakePdfjs(brokenItems), apiKey: "" });
    expect(result.ok && result.method).toBe("parser");
    expect(result.ok && result.proof.ok).toBe(false);
  });

  it("asks for a key when the bank is unknown", async () => {
    const result = await readStatementPdf(new Uint8Array([1]), {
      pdfjs: fakePdfjs([{ page: 1, x: 10, y: 10, width: 50, str: "SOME OTHER BANK" }]),
      apiKey: "",
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/OpenAI API key/);
  });

  it("falls back to AI extraction for unknown banks and keeps it even if unproven", async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  bank: "Other Bank",
                  period_start: "2026-10-01",
                  period_end: "2026-10-31",
                  opening_balance: 100,
                  closing_balance: 150,
                  lines: [{ date: "2026-10-02", direction: "in", amount: 50, balance: 150 }],
                }),
              },
            },
          ],
        }),
      )) as unknown as typeof fetch;
    const result = await readStatementPdf(new Uint8Array([1]), {
      pdfjs: fakePdfjs([{ page: 1, x: 10, y: 10, width: 50, str: "SOME OTHER BANK" }]),
      apiKey: "sk-test",
      fetchImpl,
    });
    expect(result.ok && result.method).toBe("ai");
    expect(result.ok && result.proof.ok).toBe(true);
  });
});

function statementRecord(overrides: Partial<BankStatementRecord> = {}): BankStatementRecord {
  return {
    id: "old",
    bank: "hong_leong",
    account_name: "ACME TECH SOLUTIONS",
    account_number: "12345678901",
    currency: "MYR",
    period_start: "2026-09-14",
    period_end: "2026-10-13",
    statement_date: "2026-10-13",
    opening_balance: 0,
    closing_balance: 0,
    footer: null,
    vault_file_id: null,
    original_filename: "",
    parse_method: "parser",
    proof: { ok: true, computed_closing: 0, issues: [] },
    created_at: "",
    ...overrides,
  };
}

describe("records and duplicates", () => {
  it("finds a statement for the same account and period", () => {
    const existing = [statementRecord()];
    expect(findDuplicateStatement(statementRecord({ id: "new" }), existing)?.id).toBe("old");
    expect(findDuplicateStatement(statementRecord({ account_number: "999" }), existing)).toBeNull();
  });

  it("carries review decisions over to unchanged lines", async () => {
    const read = await readStatementPdf(new Uint8Array([1]), { pdfjs: fakePdfjs(goodItems), apiKey: "" });
    if (!read.ok) throw new Error(read.error);
    const input = {
      id: "s",
      statement: read.statement,
      method: read.method,
      proof: read.proof,
      vaultFileId: null,
      filename: "a.pdf",
    };
    const first = buildStatementRecords(input);
    const previous: BankLineRecord[] = first.lines.map((line, index) =>
      index === 0 ? { ...line, status: "accepted", ledger_line_id: "bank-s-1" } : line,
    );
    const second = buildStatementRecords({ ...input, previousLines: previous });
    expect(second.lines[0]).toMatchObject({ id: "s-1", status: "accepted", ledger_line_id: "bank-s-1" });
    expect(second.lines[1].status).toBe("pending");
  });
});

describe("importStatementFile", () => {
  function fileDeps(items: PdfTextItem[]) {
    const calls = { uploads: 0, statements: [] as BankStatementRecord[], lines: [] as BankLineRecord[], deleted: [] as string[] };
    const deps: ImportFileDeps = {
      pdfjs: fakePdfjs(items),
      apiKey: "",
      upload: async () => {
        calls.uploads += 1;
        return { id: "vault-1", relativePath: "2026/supporting/a.pdf" };
      },
      saveVaultFile: async () => {},
      saveStatement: async (record) => {
        calls.statements.push(record);
      },
      saveLines: async (lines) => {
        calls.lines.push(...lines);
      },
      deleteStatement: async (id) => {
        calls.deleted.push(id);
      },
      newId: () => "new-id",
    };
    return { deps, calls };
  }
  const file = new File([new Uint8Array([1])], "oct.pdf", { type: "application/pdf" });

  it("stores the PDF, the statement and its lines", async () => {
    const { deps, calls } = fileDeps(goodItems);
    const result = await importStatementFile(file, { statements: [], lines: [] }, deps);
    expect(result.status).toBe("imported");
    expect(calls.uploads).toBe(1);
    expect(calls.statements[0]).toMatchObject({ id: "new-id", vault_file_id: "vault-1", original_filename: "oct.pdf" });
    expect(calls.lines).toHaveLength(OCTOBER_ROWS.length);
  });

  it("reports duplicates without uploading, and replaces in place when asked", async () => {
    const { deps, calls } = fileDeps(goodItems);
    const first = await importStatementFile(file, { statements: [], lines: [] }, deps);
    if (first.status !== "imported") throw new Error("expected import");
    const posted = first.lines.map((line, index) =>
      index === 0 ? { ...line, status: "accepted" as const, ledger_line_id: "bank-x" } : line,
    );
    const existing = { statements: [first.record], lines: posted };

    const duplicate = await importStatementFile(file, existing, deps);
    expect(duplicate.status).toBe("duplicate");
    expect(calls.uploads).toBe(1);

    const replaced = await importStatementFile(file, existing, deps, { replace: true });
    expect(replaced.status === "imported" && replaced.record.id).toBe("new-id");
    expect(calls.deleted).toEqual(["new-id"]);
    expect(replaced.status === "imported" && replaced.lines[0].ledger_line_id).toBe("bank-x");
  });
});
