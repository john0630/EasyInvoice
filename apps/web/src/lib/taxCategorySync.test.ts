import { describe, expect, it, vi } from "vitest";
import { syncAcceptedCategoryToSources } from "./taxCategorySync";
import type { TaxLedgerLine, TaxVaultFile } from "./taxStorage";

const acceptedLine: TaxLedgerLine = {
  id: "be-1",
  ya: 2026,
  date: "2026-03-29",
  description: "self-billed SBI-0001",
  amount: 53000,
  kind: "capital_purchase",
  tax_treatment: "taxable",
  source: "invoice_import",
  source_document_id: "sbi-1",
  vault_file_id: "vault-1",
  expense_head: "capital_purchase",
  statement_description: "Yamaha Tracer 9 GT motorcycle",
};

const vaultFile: TaxVaultFile = {
  id: "vault-1",
  ya: 2026,
  original_filename: "SBI-0001.pdf",
  mime_type: "application/pdf",
  category: "business-expense",
  relief_type: null,
  date: "2026-03-29",
  amount: 53000,
  description: "self-billed SBI-0001",
  storage_path: "2026/business-expense/vault-1.pdf",
  expense_head: "",
};

describe("syncAcceptedCategoryToSources", () => {
  it("writes the accepted head back to the self-billed invoice", async () => {
    const updateSelfBilledHead = vi.fn().mockResolvedValue(undefined);
    const saveVault = vi.fn().mockResolvedValue(undefined);

    await syncAcceptedCategoryToSources(acceptedLine, {
      updateSelfBilledHead,
      loadVaultFile: () => vaultFile,
      saveVaultFile: saveVault,
    });

    expect(updateSelfBilledHead).toHaveBeenCalledWith(
      "sbi-1",
      "capital_purchase",
    );
  });

  it("writes the accepted head back to the vault receipt", async () => {
    const updateSelfBilledHead = vi.fn().mockResolvedValue(undefined);
    const saveVault = vi.fn().mockResolvedValue(undefined);

    await syncAcceptedCategoryToSources(acceptedLine, {
      updateSelfBilledHead,
      loadVaultFile: () => vaultFile,
      saveVaultFile: saveVault,
    });

    expect(saveVault).toHaveBeenCalledWith({
      ...vaultFile,
      expense_head: "capital_purchase",
    });
  });

  it("clears the source head when the accepted line is personal", async () => {
    const updateSelfBilledHead = vi.fn().mockResolvedValue(undefined);
    const saveVault = vi.fn().mockResolvedValue(undefined);

    await syncAcceptedCategoryToSources(
      {
        ...acceptedLine,
        kind: "personal",
        tax_treatment: "non_claimable",
        expense_head: "",
      },
      {
        updateSelfBilledHead,
        loadVaultFile: () => vaultFile,
        saveVaultFile: saveVault,
      },
    );

    expect(updateSelfBilledHead).toHaveBeenCalledWith("sbi-1", "");
    expect(saveVault).toHaveBeenCalledWith({
      ...vaultFile,
      expense_head: "",
    });
  });

  it("does nothing when the line has no self-billed invoice or vault receipt", async () => {
    const updateSelfBilledHead = vi.fn();
    const saveVault = vi.fn();

    await syncAcceptedCategoryToSources(
      {
        ...acceptedLine,
        source: "manual",
        source_document_id: null,
        vault_file_id: null,
      },
      {
        updateSelfBilledHead,
        loadVaultFile: () => null,
        saveVaultFile: saveVault,
      },
    );

    expect(updateSelfBilledHead).not.toHaveBeenCalled();
    expect(saveVault).not.toHaveBeenCalled();
  });
});
