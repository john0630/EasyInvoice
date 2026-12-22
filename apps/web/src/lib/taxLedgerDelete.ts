import {
  deleteLedgerLine,
  deleteTaxVaultFile,
  loadTaxState,
  type TaxLedgerLine,
  type TaxVaultFile,
} from "./taxStorage";
import {
  deleteTaxUpload,
  persistClassifiedTaxVaultFile,
} from "./taxUploads";

export type DeleteLedgerRecordDeps = {
  deleteLedgerLine?: (id: string) => Promise<void>;
  deleteVaultFile?: (id: string) => Promise<void>;
  deleteUpload?: (id: string) => Promise<void>;
  unclassifyVaultFile?: (
    file: TaxVaultFile,
    previous: TaxVaultFile,
  ) => Promise<void>;
};

function unclassifiedVaultFile(file: TaxVaultFile): TaxVaultFile {
  return {
    ...file,
    category: "",
    relief_type: null,
    date: null,
    amount: null,
    description: "",
  };
}

async function defaultUnclassifyVaultFile(
  file: TaxVaultFile,
  previous: TaxVaultFile,
): Promise<void> {
  await persistClassifiedTaxVaultFile(file, previous);
}

export async function deleteLedgerRecord(
  line: TaxLedgerLine,
  deps: DeleteLedgerRecordDeps = {},
): Promise<void> {
  const removeLine = deps.deleteLedgerLine ?? deleteLedgerLine;
  const removeVaultFile = deps.deleteVaultFile ?? deleteTaxVaultFile;
  const removeUpload = deps.deleteUpload ?? deleteTaxUpload;
  const unclassify = deps.unclassifyVaultFile ?? defaultUnclassifyVaultFile;
  const vaultFile = line.vault_file_id
    ? loadTaxState().vault.find((file) => file.id === line.vault_file_id)
    : undefined;

  await removeLine(line.id);

  if (!line.vault_file_id || !vaultFile) return;

  if (line.source === "upload" || line.source === "manual") {
    await unclassify(unclassifiedVaultFile(vaultFile), vaultFile);
    return;
  }

  if (line.source === "invoice_import") {
    try {
      await removeUpload(line.vault_file_id);
    } catch {
      // Continue so vault metadata can still be removed.
    }
    await removeVaultFile(line.vault_file_id);
  }
}
