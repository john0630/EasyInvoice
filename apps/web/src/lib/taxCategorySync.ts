import { isExpenseHead } from "@easy-invoice/tax";
import { isSupabaseConfigured, supabase } from "./supabase";
import {
  getLocalSelfBilledInvoice,
  saveLocalSelfBilledInvoice,
} from "./selfBilledStorage";
import {
  loadTaxState,
  saveTaxVaultFile,
  type TaxLedgerLine,
  type TaxVaultFile,
} from "./taxStorage";

export type CategorySyncDeps = {
  updateSelfBilledHead?: (id: string, expenseHead: string) => Promise<void>;
  loadVaultFile?: (id: string) => TaxVaultFile | null;
  saveVaultFile?: (file: TaxVaultFile) => Promise<void>;
};

function acceptedHead(line: TaxLedgerLine): string {
  if (line.kind === "personal") return "";
  if (line.kind === "capital_purchase") return "capital_purchase";
  return isExpenseHead(line.expense_head) ? line.expense_head : "";
}

async function defaultUpdateSelfBilledHead(
  id: string,
  expenseHead: string,
): Promise<void> {
  if (!isSupabaseConfigured) {
    const existing = getLocalSelfBilledInvoice(id);
    if (!existing) return;
    saveLocalSelfBilledInvoice(
      { ...existing, expense_head: expenseHead },
      {
        id: existing.id,
        businessId: existing.business_id,
        ready: existing.status === "ready",
      },
    );
    return;
  }
  const { error } = await supabase
    .from("self_billed_invoices")
    .update({ expense_head: expenseHead })
    .eq("id", id);
  if (error) throw error;
}

function defaultLoadVaultFile(id: string): TaxVaultFile | null {
  return loadTaxState().vault.find((file) => file.id === id) ?? null;
}

export async function syncAcceptedCategoryToSources(
  line: TaxLedgerLine,
  deps: CategorySyncDeps = {},
): Promise<void> {
  const expenseHead = acceptedHead(line);
  const updateSelfBilledHead =
    deps.updateSelfBilledHead ?? defaultUpdateSelfBilledHead;
  const loadVaultFile = deps.loadVaultFile ?? defaultLoadVaultFile;
  const saveVault = deps.saveVaultFile ?? saveTaxVaultFile;

  if (line.source_document_id) {
    await updateSelfBilledHead(line.source_document_id, expenseHead);
  }

  if (!line.vault_file_id) return;
  const vaultFile = loadVaultFile(line.vault_file_id);
  if (!vaultFile) return;
  await saveVault({
    ...vaultFile,
    expense_head: expenseHead,
  });
}
