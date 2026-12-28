import { describe, expect, it } from "vitest";
import type { DocumentPdfSource } from "./bulkDownloadDocuments";
import {
  attachMissingInvoiceEvidence,
  invoiceLinesMissingEvidence,
  type InvoiceEvidenceDeps,
} from "./taxInvoiceEvidence";
import type { TaxLedgerLine, TaxVaultFile } from "./taxStorage";

function invoiceLine(
  id: string,
  overrides: Partial<TaxLedgerLine> = {},
): TaxLedgerLine {
  return {
    id,
    ya: 2026,
    date: "2026-03-01",
    description: `invoice ${id}`,
    amount: 2800,
    kind: "business_income",
    tax_treatment: "taxable",
    source: "invoice_import",
    source_document_id: `doc-${id}`,
    ...overrides,
  };
}

function source(documentId: string): DocumentPdfSource {
  return {
    form: { number: documentId.replace("doc-", ""), issue_date: "2026-03-01" },
    seller: {
      seller_name: "Koay",
      seller_address: "",
      seller_email: "",
      seller_phone: "",
      seller_tax_id: "",
    },
  } as unknown as DocumentPdfSource;
}

function memoryDeps() {
  const vault: TaxVaultFile[] = [];
  const ledger: TaxLedgerLine[] = [];
  const deps: InvoiceEvidenceDeps = {
    renderPdf: async () => new Blob(["pdf"], { type: "application/pdf" }),
    uploadPdf: async (file, options) => ({
      id: `vault-${file.name}`,
      relativePath: `${options.ya}/${options.category}/${file.name}`,
    }),
    saveVaultFile: async (file) => {
      vault.push(file);
    },
    saveLedgerLine: async (line) => {
      ledger.push(line);
    },
  };
  return { vault, ledger, deps };
}

describe("invoiceLinesMissingEvidence", () => {
  it("only picks imported invoice income lines without a vault file", () => {
    const lines = [
      invoiceLine("INV-0002"),
      invoiceLine("INV-0003", { vault_file_id: "vault-3" }),
      invoiceLine("manual", { source: "manual", source_document_id: null }),
      invoiceLine("SBI-0001", { kind: "business_expense" }),
      invoiceLine("INV-2025", { ya: 2025 }),
    ];
    expect(invoiceLinesMissingEvidence(lines, 2026).map((line) => line.id)).toEqual([
      "INV-0002",
    ]);
  });
});

describe("attachMissingInvoiceEvidence", () => {
  it("files each invoice PDF as income evidence and links it to the ledger line", async () => {
    const { vault, ledger, deps } = memoryDeps();
    const result = await attachMissingInvoiceEvidence(
      [invoiceLine("INV-0002"), invoiceLine("INV-0004")],
      2026,
      async (id) => source(id),
      deps,
    );
    expect(result).toEqual({ attached: 2, failed: [] });
    expect(vault[0]).toMatchObject({
      id: "vault-INV-0002-2026-03-01.pdf",
      category: "business-income",
      original_filename: "INV-0002-2026-03-01.pdf",
      amount: 2800,
      description: "invoice INV-0002",
      storage_path: "2026/business-income/INV-0002-2026-03-01.pdf",
    });
    expect(ledger.map((line) => line.vault_file_id)).toEqual([
      "vault-INV-0002-2026-03-01.pdf",
      "vault-INV-0004-2026-03-01.pdf",
    ]);
  });

  it("reports invoices whose source document is gone and keeps going", async () => {
    const { ledger, deps } = memoryDeps();
    const result = await attachMissingInvoiceEvidence(
      [invoiceLine("INV-0002"), invoiceLine("INV-0004")],
      2026,
      async (id) => (id === "doc-INV-0002" ? null : source(id)),
      deps,
    );
    expect(result.attached).toBe(1);
    expect(result.failed).toEqual([
      expect.objectContaining({ reason: "Source document not found" }),
    ]);
    expect(ledger).toHaveLength(1);
  });

  it("removes the uploaded PDF when the ledger line cannot be saved", async () => {
    const { deps } = memoryDeps();
    const deleted: string[] = [];
    const result = await attachMissingInvoiceEvidence(
      [invoiceLine("INV-0002")],
      2026,
      async (id) => source(id),
      {
        ...deps,
        saveLedgerLine: async () => {
          throw new Error("Ledger save failed");
        },
        deleteVaultFile: async (id) => {
          deleted.push(id);
        },
      },
    );
    expect(result.failed[0]?.reason).toBe("Ledger save failed");
    expect(deleted).toEqual(["vault-INV-0002-2026-03-01.pdf"]);
  });
});
