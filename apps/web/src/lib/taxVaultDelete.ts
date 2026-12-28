import {
  deleteLedgerLine,
  deleteTaxVaultFile,
  loadTaxState,
  type TaxLedgerLine,
  type TaxVaultFile,
} from "./taxStorage";
import { deleteTaxUpload } from "./taxUploads";
import { vaultLedgerLineId } from "./taxVaultClassify";

const UPLOAD_NOT_FOUND = "Upload not found";

export type DeleteVaultRecordDeps = {
  ledger?: TaxLedgerLine[];
  deleteUpload?: (id: string) => Promise<void>;
  deleteLedgerLine?: (id: string) => Promise<void>;
  deleteVaultFile?: (id: string) => Promise<void>;
};

export function ledgerLinesForVaultFile(
  ledger: TaxLedgerLine[],
  fileId: string,
): TaxLedgerLine[] {
  return ledger.filter(
    (line) => line.vault_file_id === fileId || line.id === vaultLedgerLineId(fileId),
  );
}

export async function deleteVaultRecord(
  file: TaxVaultFile,
  deps: DeleteVaultRecordDeps = {},
): Promise<{ deletedLedgerLineIds: string[] }> {
  const ledger = deps.ledger ?? loadTaxState().ledger;
  const removeUpload = deps.deleteUpload ?? deleteTaxUpload;
  const removeLine = deps.deleteLedgerLine ?? deleteLedgerLine;
  const removeVaultFile = deps.deleteVaultFile ?? deleteTaxVaultFile;

  try {
    await removeUpload(file.id);
  } catch (error) {
    if (!(error instanceof Error && error.message === UPLOAD_NOT_FOUND)) throw error;
  }

  const linked = ledgerLinesForVaultFile(ledger, file.id);
  for (const line of linked) {
    await removeLine(line.id);
  }
  await removeVaultFile(file.id);
  return { deletedLedgerLineIds: linked.map((line) => line.id) };
}
