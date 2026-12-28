import { describe, expect, it, vi } from "vitest";
import {
  buildManualLedgerVaultFile,
  saveLedgerLineAttachmentChange,
  saveManualLedgerLineWithAttachment,
  vaultCategoryForLedgerKind,
} from "./taxManualLedgerSave";
import type { TaxLedgerLine } from "./taxStorage";

const expenseLine: TaxLedgerLine = {
  id: "manual-1",
  ya: 2026,
  date: "2026-06-10",
  description: "Office supplies",
  amount: 45.5,
  kind: "business_expense",
  tax_treatment: "taxable",
  source: "manual",
  vault_file_id: null,
  source_document_id: null,
  expense_head: "office_expenses",
  statement_description: "",
};

describe("vaultCategoryForLedgerKind", () => {
  it("maps manual ledger kinds onto vault categories", () => {
    expect(vaultCategoryForLedgerKind("business_income")).toBe("business-income");
    expect(vaultCategoryForLedgerKind("business_expense")).toBe(
      "business-expense",
    );
    expect(vaultCategoryForLedgerKind("capital_purchase")).toBe(
      "business-expense",
    );
    expect(vaultCategoryForLedgerKind("relief")).toBe("tax-relief");
    expect(vaultCategoryForLedgerKind("personal")).toBe("personal");
    expect(vaultCategoryForLedgerKind("drawing")).toBe("supporting");
  });
});

describe("buildManualLedgerVaultFile", () => {
  it("copies the ledger line onto a classified vault file", () => {
    expect(
      buildManualLedgerVaultFile({
        line: expenseLine,
        file: {
          id: "vault-1",
          name: "supplies.pdf",
          mimeType: "application/pdf",
          storagePath: "2026/business-expense/vault-1-supplies.pdf",
        },
      }),
    ).toEqual({
      id: "vault-1",
      ya: 2026,
      original_filename: "supplies.pdf",
      mime_type: "application/pdf",
      category: "business-expense",
      relief_type: null,
      date: "2026-06-10",
      amount: 45.5,
      description: "Office supplies",
      storage_path: "2026/business-expense/vault-1-supplies.pdf",
      expense_head: "office_expenses",
    });
  });
});

describe("saveManualLedgerLineWithAttachment", () => {
  it("saves a manual line without uploading when no file is chosen", async () => {
    const saveLine = vi.fn().mockResolvedValue(undefined);
    const upload = vi.fn();

    const saved = await saveManualLedgerLineWithAttachment(expenseLine, null, {
      saveLedgerLine: saveLine,
      uploadTaxFile: upload,
    });

    expect(saved).toEqual(expenseLine);
    expect(saveLine).toHaveBeenCalledWith(expenseLine);
    expect(upload).not.toHaveBeenCalled();
  });

  it("uploads the attachment, stores it in the vault, and links it to the line", async () => {
    const file = new File(["receipt"], "supplies.pdf", {
      type: "application/pdf",
    });
    const saveLine = vi.fn().mockResolvedValue(undefined);
    const saveVault = vi.fn().mockResolvedValue(undefined);
    const upload = vi.fn().mockResolvedValue({
      id: "vault-1",
      relativePath: "2026/business-expense/vault-1-supplies.pdf",
    });

    const saved = await saveManualLedgerLineWithAttachment(expenseLine, file, {
      saveLedgerLine: saveLine,
      saveVaultFile: saveVault,
      uploadTaxFile: upload,
    });

    expect(upload).toHaveBeenCalledWith(file, {
      ya: "2026",
      category: "business-expense",
    });
    expect(saveVault).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "vault-1",
        original_filename: "supplies.pdf",
        category: "business-expense",
        description: "Office supplies",
        expense_head: "office_expenses",
      }),
    );
    expect(saved.vault_file_id).toBe("vault-1");
    expect(saveLine).toHaveBeenCalledWith({
      ...expenseLine,
      vault_file_id: "vault-1",
    });
  });

  it("rejects an unsupported attachment before saving the line", async () => {
    const file = new File(["notes"], "notes.txt", { type: "text/plain" });
    const saveLine = vi.fn();

    await expect(
      saveManualLedgerLineWithAttachment(expenseLine, file, {
        saveLedgerLine: saveLine,
      }),
    ).rejects.toThrow("Only PDF, JPG, PNG, or WEBP files are allowed");
    expect(saveLine).not.toHaveBeenCalled();
  });
});

describe("saveLedgerLineAttachmentChange", () => {
  const attached = { ...expenseLine, vault_file_id: "old-file" };

  it("keeps the current attachment", async () => {
    const saveLine = vi.fn().mockResolvedValue(undefined);
    const saved = await saveLedgerLineAttachmentChange(attached, { type: "keep" }, { saveLedgerLine: saveLine });
    expect(saved.vault_file_id).toBe("old-file");
    expect(saveLine).toHaveBeenCalledWith(attached);
  });

  it("unlinks the attachment without deleting the vault file", async () => {
    const saveLine = vi.fn().mockResolvedValue(undefined);
    const deleteVault = vi.fn();
    const saved = await saveLedgerLineAttachmentChange(
      attached,
      { type: "remove" },
      { saveLedgerLine: saveLine, deleteVaultFile: deleteVault },
    );
    expect(saved.vault_file_id).toBeNull();
    expect(saveLine).toHaveBeenCalledWith({ ...attached, vault_file_id: null });
    expect(deleteVault).not.toHaveBeenCalled();
  });

  it("links a new file in place of the old one", async () => {
    const file = new File(["receipt"], "new.pdf", { type: "application/pdf" });
    const saveLine = vi.fn().mockResolvedValue(undefined);
    const deleteVault = vi.fn();
    const saved = await saveLedgerLineAttachmentChange(
      attached,
      { type: "replace", file },
      {
        saveLedgerLine: saveLine,
        saveVaultFile: vi.fn().mockResolvedValue(undefined),
        uploadTaxFile: vi.fn().mockResolvedValue({ id: "new-file", relativePath: "2026/x/new.pdf" }),
        deleteVaultFile: deleteVault,
      },
    );
    expect(saved.vault_file_id).toBe("new-file");
    expect(saveLine).toHaveBeenCalledWith({ ...attached, vault_file_id: "new-file" });
    expect(deleteVault).not.toHaveBeenCalled();
  });
});
