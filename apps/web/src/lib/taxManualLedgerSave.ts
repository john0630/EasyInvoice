import {
  deleteTaxVaultFile,
  saveLedgerLine,
  type TaxLedgerKind,
  type TaxLedgerLine,
  type TaxVaultFile,
} from "./taxStorage";
import {
  assertUploadAllowed,
  deleteTaxUpload,
  persistUploadedTaxVaultFile,
  resolveUploadMimeType,
  uploadTaxFile,
  type TaxUploadCategory,
  type TaxUploadResult,
} from "./taxUploads";

export function vaultCategoryForLedgerKind(
  kind: TaxLedgerKind,
): TaxUploadCategory {
  if (kind === "business_income") return "business-income";
  if (kind === "business_expense" || kind === "capital_purchase") {
    return "business-expense";
  }
  if (kind === "relief") return "tax-relief";
  if (kind === "personal") return "personal";
  return "supporting";
}

export function buildManualLedgerVaultFile(input: {
  line: TaxLedgerLine;
  file: {
    id: string;
    name: string;
    mimeType: string;
    storagePath: string;
  };
}): TaxVaultFile {
  return {
    id: input.file.id,
    ya: input.line.ya,
    original_filename: input.file.name,
    mime_type: input.file.mimeType,
    category: vaultCategoryForLedgerKind(input.line.kind),
    relief_type: input.line.relief_type ?? null,
    date: input.line.date,
    amount: input.line.amount,
    description: input.line.description,
    storage_path: input.file.storagePath,
    expense_head: input.line.expense_head ?? "",
  };
}

export type ManualLedgerSaveDeps = {
  saveLedgerLine?: (line: TaxLedgerLine) => Promise<void>;
  saveVaultFile?: (file: TaxVaultFile) => Promise<void>;
  uploadTaxFile?: (
    file: File,
    options: { ya: string; category?: string | null },
  ) => Promise<TaxUploadResult>;
  deleteVaultFile?: (id: string) => Promise<void>;
  deleteUpload?: (id: string) => Promise<void>;
};

export async function saveManualLedgerLineWithAttachment(
  line: TaxLedgerLine,
  file: File | null,
  deps: ManualLedgerSaveDeps = {},
): Promise<TaxLedgerLine> {
  const persistLine = deps.saveLedgerLine ?? saveLedgerLine;
  if (!file) {
    await persistLine(line);
    return line;
  }

  assertUploadAllowed(file);
  const upload = deps.uploadTaxFile ?? uploadTaxFile;
  const persistVault = deps.saveVaultFile ?? persistUploadedTaxVaultFile;
  const removeVault = deps.deleteVaultFile ?? deleteTaxVaultFile;
  const removeUpload = deps.deleteUpload ?? deleteTaxUpload;
  const category = vaultCategoryForLedgerKind(line.kind);
  const uploaded = await upload(file, {
    ya: String(line.ya),
    category,
  });
  const vaultFile = buildManualLedgerVaultFile({
    line,
    file: {
      id: uploaded.id,
      name: file.name,
      mimeType: resolveUploadMimeType(file),
      storagePath: uploaded.relativePath,
    },
  });

  try {
    if (deps.saveVaultFile) {
      await persistVault(vaultFile);
    } else {
      await persistUploadedTaxVaultFile(vaultFile);
    }
    const linked = { ...line, vault_file_id: uploaded.id };
    await persistLine(linked);
    return linked;
  } catch (error) {
    try {
      await removeUpload(uploaded.id);
    } catch {
      // Keep the original save error.
    }
    try {
      await removeVault(uploaded.id);
    } catch {
      // Keep the original save error.
    }
    throw error instanceof Error ? error : new Error(String(error));
  }
}

export type LedgerAttachmentChange =
  | { type: "keep" }
  | { type: "replace"; file: File }
  | { type: "remove" };

/**
 * Saves an edited line with its attachment kept, replaced or removed. A file
 * that is replaced or removed stays in the vault, unlinked.
 */
export async function saveLedgerLineAttachmentChange(
  line: TaxLedgerLine,
  change: LedgerAttachmentChange,
  deps: ManualLedgerSaveDeps = {},
): Promise<TaxLedgerLine> {
  if (change.type === "replace") return saveManualLedgerLineWithAttachment(line, change.file, deps);
  const next = change.type === "remove" ? { ...line, vault_file_id: null } : line;
  await (deps.saveLedgerLine ?? saveLedgerLine)(next);
  return next;
}
