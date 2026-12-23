import { describe, expect, it } from "vitest";
import type { TaxLedgerLine, TaxVaultFile } from "./taxStorage";
import {
  classifyVaultFile,
  groupVaultFiles,
  persistVaultClassification,
  validateClassification,
  vaultLedgerLineId,
} from "./taxVaultClassify";

function vaultFile(overrides: Partial<TaxVaultFile> = {}): TaxVaultFile {
  return {
    id: "file-1",
    ya: 2026,
    original_filename: "receipt.pdf",
    mime_type: "application/pdf",
    category: "",
    relief_type: null,
    date: null,
    amount: null,
    description: "",
    storage_path: "data/tax-uploads/2026/supporting/file-1-receipt.pdf",
    ...overrides,
  };
}

describe("validateClassification", () => {
  it("requires date, description, and category", () => {
    expect(
      validateClassification({
        date: "",
        amount: "200",
        description: "Books",
        category: "tax-relief",
        relief_type: "lifestyle",
      }),
    ).toEqual({ ok: false, error: "Date is required" });

    expect(
      validateClassification({
        date: "2026-03-01",
        amount: "200",
        description: "",
        category: "tax-relief",
        relief_type: "lifestyle",
      }),
    ).toEqual({ ok: false, error: "Description is required" });

    expect(
      validateClassification({
        date: "2026-03-01",
        amount: "200",
        description: "Books",
        category: "",
        relief_type: "",
      }),
    ).toEqual({ ok: false, error: "Category is required" });
  });

  it("requires amount except for supporting", () => {
    expect(
      validateClassification({
        date: "2026-03-01",
        amount: "",
        description: "Books",
        category: "tax-relief",
        relief_type: "lifestyle",
      }),
    ).toEqual({ ok: false, error: "Amount is required" });

    expect(
      validateClassification({
        date: "2026-03-01",
        amount: "",
        description: "EA form",
        category: "supporting",
        relief_type: "",
      }),
    ).toEqual({ ok: true });
  });

  it("requires relief type when category is tax-relief", () => {
    expect(
      validateClassification({
        date: "2026-03-01",
        amount: "200",
        description: "Books",
        category: "tax-relief",
        relief_type: "",
      }),
    ).toEqual({ ok: false, error: "Relief type is required" });
  });
});

describe("classifyVaultFile", () => {
  it("creates one ledger line with source upload and vault_file_id for lifestyle relief", () => {
    const result = classifyVaultFile({
      file: vaultFile(),
      input: {
        date: "2026-03-01",
        amount: "200",
        description: "Lifestyle books",
        category: "tax-relief",
        relief_type: "lifestyle",
      },
      ledger: [],
    });

    expect(result.file.category).toBe("tax-relief");
    expect(result.file.relief_type).toBe("lifestyle");
    expect(result.file.amount).toBe(200);
    expect(result.ledgerLine).toMatchObject({
      id: vaultLedgerLineId("file-1"),
      ya: 2026,
      date: "2026-03-01",
      description: "Lifestyle books",
      amount: 200,
      kind: "relief",
      tax_treatment: "relief",
      relief_type: "lifestyle",
      source: "upload",
      vault_file_id: "file-1",
    });
    expect(result.deleteLedgerId).toBeNull();
  });

  it("updates the existing ledger line for the same vault file", () => {
    const existing: TaxLedgerLine = {
      id: vaultLedgerLineId("file-1"),
      ya: 2026,
      date: "2026-03-01",
      description: "Lifestyle books",
      amount: 200,
      kind: "relief",
      tax_treatment: "relief",
      relief_type: "lifestyle",
      source: "upload",
      vault_file_id: "file-1",
    };

    const result = classifyVaultFile({
      file: vaultFile({
        category: "tax-relief",
        relief_type: "lifestyle",
        date: "2026-03-01",
        amount: 200,
        description: "Lifestyle books",
      }),
      input: {
        date: "2026-03-02",
        amount: "180",
        description: "Updated books",
        category: "tax-relief",
        relief_type: "lifestyle",
      },
      ledger: [existing],
    });

    expect(result.ledgerLine?.id).toBe(existing.id);
    expect(result.ledgerLine?.amount).toBe(180);
    expect(result.ledgerLine?.description).toBe("Updated books");
    expect(result.ledgerLine?.source).toBe("upload");
    expect(result.ledgerLine?.vault_file_id).toBe("file-1");
  });

  it("keeps a claimed business expense claimed when the vault file is reclassified", () => {
    const existing: TaxLedgerLine = {
      id: vaultLedgerLineId("file-1"),
      ya: 2026,
      date: "2026-03-01",
      description: "Laptop screen",
      amount: 215.22,
      kind: "business_expense",
      tax_treatment: "taxable",
      source: "upload",
      vault_file_id: "file-1",
      claimed: true,
      claimed_at: "2026-12-23T02:15:00.000Z",
    };

    const result = classifyVaultFile({
      file: vaultFile({
        category: "business-expense",
        date: "2026-03-01",
        amount: 215.22,
        description: "Laptop screen",
      }),
      input: {
        date: "2026-03-02",
        amount: "215.22",
        description: "Laptop screen replacement",
        category: "business-expense",
        relief_type: "",
      },
      ledger: [existing],
    });

    expect(result.ledgerLine).toMatchObject({
      id: existing.id,
      kind: "business_expense",
      claimed: true,
      claimed_at: "2026-12-23T02:15:00.000Z",
    });
  });

  it("does not create a ledger line for supporting documents", () => {
    const result = classifyVaultFile({
      file: vaultFile(),
      input: {
        date: "2026-03-01",
        amount: "",
        description: "EA form",
        category: "supporting",
        relief_type: "",
      },
      ledger: [],
    });

    expect(result.file.category).toBe("supporting");
    expect(result.file.amount).toBeNull();
    expect(result.ledgerLine).toBeNull();
  });

  it("removes the ledger line when a file is reclassified as supporting", () => {
    const existing: TaxLedgerLine = {
      id: vaultLedgerLineId("file-1"),
      ya: 2026,
      date: "2026-03-01",
      description: "Lifestyle books",
      amount: 200,
      kind: "relief",
      tax_treatment: "relief",
      relief_type: "lifestyle",
      source: "upload",
      vault_file_id: "file-1",
    };

    const result = classifyVaultFile({
      file: vaultFile({ category: "tax-relief" }),
      input: {
        date: "2026-03-01",
        amount: "",
        description: "EA form",
        category: "supporting",
        relief_type: "",
      },
      ledger: [existing],
    });

    expect(result.ledgerLine).toBeNull();
    expect(result.deleteLedgerId).toBe(existing.id);
  });
});

describe("groupVaultFiles", () => {
  it("lists YA 2026 files with unclassified first, then grouped by category", () => {
    const files = [
      vaultFile({ id: "a", category: "tax-relief", original_filename: "relief.pdf" }),
      vaultFile({ id: "b", category: "", original_filename: "new.pdf" }),
      vaultFile({ id: "c", ya: 2025, category: "personal", original_filename: "old.pdf" }),
      vaultFile({
        id: "d",
        category: "business-expense",
        original_filename: "expense.pdf",
      }),
    ];

    expect(groupVaultFiles(files, 2026).map((group) => group.category)).toEqual([
      "",
      "business-expense",
      "tax-relief",
    ]);
    expect(groupVaultFiles(files, 2026)[0]?.files.map((file) => file.id)).toEqual([
      "b",
    ]);
  });
});

describe("persistVaultClassification", () => {
  it("does not classify the vault file when the ledger save fails", async () => {
    const previous = vaultFile();
    const classified = vaultFile({
      category: "tax-relief",
      relief_type: "lifestyle",
      date: "2026-03-01",
      amount: 200,
      description: "Lifestyle books",
    });
    const ledgerLine: TaxLedgerLine = {
      id: vaultLedgerLineId("file-1"),
      ya: 2026,
      date: "2026-03-01",
      description: "Lifestyle books",
      amount: 200,
      kind: "relief",
      tax_treatment: "relief",
      relief_type: "lifestyle",
      source: "upload",
      vault_file_id: "file-1",
    };
    let vaultSaved = false;

    await expect(
      persistVaultClassification({
        previousFile: previous,
        classifiedFile: classified,
        previousLedgerLine: null,
        ledgerLine,
        deleteLedgerId: null,
        deps: {
          saveLedgerLine: async () => {
            throw new Error("ledger failed");
          },
          deleteLedgerLine: async () => undefined,
          persistClassifiedTaxVaultFile: async () => {
            vaultSaved = true;
          },
        },
      }),
    ).rejects.toThrow(/ledger failed/);
    expect(vaultSaved).toBe(false);
  });

  it("rolls the ledger line back when vault metadata save fails", async () => {
    const previous = vaultFile();
    const classified = vaultFile({
      category: "tax-relief",
      relief_type: "lifestyle",
      date: "2026-03-01",
      amount: 200,
      description: "Lifestyle books",
    });
    const ledgerLine: TaxLedgerLine = {
      id: vaultLedgerLineId("file-1"),
      ya: 2026,
      date: "2026-03-01",
      description: "Lifestyle books",
      amount: 200,
      kind: "relief",
      tax_treatment: "relief",
      relief_type: "lifestyle",
      source: "upload",
      vault_file_id: "file-1",
    };
    const saved: string[] = [];
    const deleted: string[] = [];

    await expect(
      persistVaultClassification({
        previousFile: previous,
        classifiedFile: classified,
        previousLedgerLine: null,
        ledgerLine,
        deleteLedgerId: null,
        deps: {
          saveLedgerLine: async (line) => {
            saved.push(line.id);
          },
          deleteLedgerLine: async (id) => {
            deleted.push(id);
          },
          persistClassifiedTaxVaultFile: async () => {
            throw new Error("vault failed");
          },
        },
      }),
    ).rejects.toThrow(/vault failed/);
    expect(saved).toEqual([ledgerLine.id]);
    expect(deleted).toEqual([ledgerLine.id]);
  });
});
