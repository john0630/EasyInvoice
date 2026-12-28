import { describe, expect, it } from "vitest";
import type { TaxLedgerLine, TaxVaultFile } from "./taxStorage";
import { TAX_UPLOAD_API_MISSING } from "./taxUploads";
import { deleteVaultRecord, ledgerLinesForVaultFile } from "./taxVaultDelete";

const file: TaxVaultFile = {
  id: "f1",
  ya: 2026,
  original_filename: "receipt.pdf",
  mime_type: "application/pdf",
  category: "business-expense",
  relief_type: null,
  date: "2026-12-01",
  amount: 50,
  description: "Receipt",
  storage_path: "data/tax-uploads/2026/business-expense/f1-receipt.pdf",
};

function line(id: string, patch: Partial<TaxLedgerLine> = {}): TaxLedgerLine {
  return {
    id,
    ya: 2026,
    date: "2026-12-01",
    description: id,
    amount: 50,
    kind: "business_expense",
    tax_treatment: "taxable",
    relief_type: null,
    source: "upload",
    vault_file_id: null,
    source_document_id: null,
    claimed: false,
    claimed_at: null,
    ...patch,
  } as TaxLedgerLine;
}

const ledger = [
  line("upload-f1"),
  line("import-1", { source: "invoice_import", vault_file_id: "f1" }),
  line("other", { vault_file_id: "f2" }),
];

function recorder(uploadError?: Error) {
  const calls: string[] = [];
  return {
    calls,
    deps: {
      ledger,
      deleteUpload: async (id: string) => {
        calls.push(`upload:${id}`);
        if (uploadError) throw uploadError;
      },
      deleteLedgerLine: async (id: string) => {
        calls.push(`line:${id}`);
      },
      deleteVaultFile: async (id: string) => {
        calls.push(`vault:${id}`);
      },
    },
  };
}

describe("ledgerLinesForVaultFile", () => {
  it("finds lines linked by vault id or by the upload line id", () => {
    expect(ledgerLinesForVaultFile(ledger, "f1").map((l) => l.id)).toEqual([
      "upload-f1",
      "import-1",
    ]);
    expect(ledgerLinesForVaultFile(ledger, "f9")).toEqual([]);
  });
});

describe("deleteVaultRecord", () => {
  it("removes the stored file, the linked ledger lines, then the vault record", async () => {
    const { calls, deps } = recorder();
    const result = await deleteVaultRecord(file, deps);
    expect(calls).toEqual(["upload:f1", "line:upload-f1", "line:import-1", "vault:f1"]);
    expect(result).toEqual({ deletedLedgerLineIds: ["upload-f1", "import-1"] });
  });

  it("still removes the records when the stored file is already missing", async () => {
    const { calls, deps } = recorder(new Error("Upload not found"));
    await deleteVaultRecord(file, deps);
    expect(calls).toEqual(["upload:f1", "line:upload-f1", "line:import-1", "vault:f1"]);
  });

  it("keeps everything when file storage cannot be reached", async () => {
    const { calls, deps } = recorder(new Error(TAX_UPLOAD_API_MISSING));
    await expect(deleteVaultRecord(file, deps)).rejects.toThrow(TAX_UPLOAD_API_MISSING);
    expect(calls).toEqual(["upload:f1"]);
  });
});
