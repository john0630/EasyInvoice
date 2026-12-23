import {
  deleteLedgerLine,
  saveLedgerLine,
  type TaxLedgerKind,
  type TaxLedgerLine,
  type TaxTreatment,
  type TaxVaultFile,
} from "./taxStorage";
import {
  persistClassifiedTaxVaultFile,
  TAX_UPLOAD_CATEGORIES,
  type TaxUploadCategory,
} from "./taxUploads";

export const VAULT_YA = 2026;

export type ClassificationInput = {
  date: string;
  amount: string;
  description: string;
  category: string;
  relief_type: string;
};

export type ClassificationResult =
  | { ok: true }
  | { ok: false; error: string };

export type VaultFileGroup = {
  category: string;
  files: TaxVaultFile[];
};

const CATEGORY_ORDER: TaxUploadCategory[] = [
  "business-income",
  "business-expense",
  "tax-relief",
  "personal",
  "supporting",
];

const LEDGER_BY_CATEGORY: Record<
  Exclude<TaxUploadCategory, "supporting">,
  { kind: TaxLedgerKind; tax_treatment: TaxTreatment }
> = {
  "business-income": { kind: "business_income", tax_treatment: "taxable" },
  "business-expense": { kind: "business_expense", tax_treatment: "taxable" },
  "tax-relief": { kind: "relief", tax_treatment: "relief" },
  personal: { kind: "personal", tax_treatment: "non_claimable" },
};

export function vaultLedgerLineId(fileId: string): string {
  return `upload-${fileId}`;
}

export function isVaultCategory(value: string): value is TaxUploadCategory {
  return (TAX_UPLOAD_CATEGORIES as readonly string[]).includes(value);
}

export function isUnclassified(file: TaxVaultFile): boolean {
  return !file.category;
}

function parseAmount(value: string): number | null {
  if (value.trim() === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return amount;
}

export function validateClassification(
  input: ClassificationInput,
): ClassificationResult {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false, error: "Date is required" };
  }
  if (!input.description.trim()) {
    return { ok: false, error: "Description is required" };
  }
  if (!isVaultCategory(input.category)) {
    return { ok: false, error: "Category is required" };
  }
  if (input.category !== "supporting") {
    const amount = parseAmount(input.amount);
    if (amount == null) {
      return { ok: false, error: "Amount is required" };
    }
  } else if (input.amount.trim() !== "" && parseAmount(input.amount) == null) {
    return { ok: false, error: "Amount must be 0 or more" };
  }
  if (input.category === "tax-relief" && !input.relief_type.trim()) {
    return { ok: false, error: "Relief type is required" };
  }
  return { ok: true };
}

export function findLedgerLineForVaultFile(
  ledger: TaxLedgerLine[],
  fileId: string,
): TaxLedgerLine | undefined {
  return (
    ledger.find((line) => line.vault_file_id === fileId) ??
    ledger.find((line) => line.id === vaultLedgerLineId(fileId))
  );
}

export function classifyVaultFile(args: {
  file: TaxVaultFile;
  input: ClassificationInput;
  ledger: TaxLedgerLine[];
}): {
  file: TaxVaultFile;
  ledgerLine: TaxLedgerLine | null;
  deleteLedgerId: string | null;
} {
  const validation = validateClassification(args.input);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  if (!isVaultCategory(args.input.category)) {
    throw new Error("Category is required");
  }

  const amount = parseAmount(args.input.amount);
  const file: TaxVaultFile = {
    ...args.file,
    category: args.input.category,
    relief_type:
      args.input.category === "tax-relief" ? args.input.relief_type.trim() : null,
    date: args.input.date,
    amount,
    description: args.input.description.trim(),
  };

  const existing = findLedgerLineForVaultFile(args.ledger, args.file.id);

  if (args.input.category === "supporting") {
    return {
      file,
      ledgerLine: null,
      deleteLedgerId: existing?.id ?? null,
    };
  }

  const mapping = LEDGER_BY_CATEGORY[args.input.category];
  const ledgerLine: TaxLedgerLine = {
    id: existing?.id ?? vaultLedgerLineId(args.file.id),
    ya: args.file.ya,
    date: args.input.date,
    description: file.description,
    amount: amount ?? 0,
    kind: mapping.kind,
    tax_treatment: mapping.tax_treatment,
    relief_type: file.relief_type,
    source: "upload",
    vault_file_id: args.file.id,
    source_document_id: existing?.source_document_id ?? null,
    claimed:
      mapping.kind === "business_expense" || mapping.kind === "personal"
        ? Boolean(existing?.claimed)
        : false,
    claimed_at:
      (mapping.kind === "business_expense" || mapping.kind === "personal") &&
      existing?.claimed
        ? existing.claimed_at ?? null
        : null,
  };

  return { file, ledgerLine, deleteLedgerId: null };
}

export function groupVaultFiles(
  files: TaxVaultFile[],
  ya: number,
): VaultFileGroup[] {
  const yearFiles = files.filter((file) => file.ya === ya);
  const groups: VaultFileGroup[] = [];
  const unclassified = yearFiles.filter(isUnclassified);
  if (unclassified.length > 0) {
    groups.push({ category: "", files: unclassified });
  }
  for (const category of CATEGORY_ORDER) {
    const grouped = yearFiles.filter((file) => file.category === category);
    if (grouped.length > 0) {
      groups.push({ category, files: grouped });
    }
  }
  return groups;
}

export type PersistClassificationDeps = {
  saveLedgerLine: (line: TaxLedgerLine) => Promise<void>;
  deleteLedgerLine: (id: string) => Promise<void>;
  persistClassifiedTaxVaultFile: (
    classified: TaxVaultFile,
    previous: TaxVaultFile,
  ) => Promise<unknown>;
};

export async function persistVaultClassification(args: {
  previousFile: TaxVaultFile;
  classifiedFile: TaxVaultFile;
  previousLedgerLine: TaxLedgerLine | null;
  ledgerLine: TaxLedgerLine | null;
  deleteLedgerId: string | null;
  deps?: PersistClassificationDeps;
}): Promise<void> {
  const deps = args.deps ?? {
    saveLedgerLine,
    deleteLedgerLine,
    persistClassifiedTaxVaultFile,
  };

  if (args.ledgerLine) {
    await deps.saveLedgerLine(args.ledgerLine);
  } else if (args.deleteLedgerId) {
    await deps.deleteLedgerLine(args.deleteLedgerId);
  }

  try {
    await deps.persistClassifiedTaxVaultFile(
      args.classifiedFile,
      args.previousFile,
    );
  } catch (error) {
    try {
      if (args.previousLedgerLine) {
        await deps.saveLedgerLine(args.previousLedgerLine);
      } else if (args.ledgerLine) {
        await deps.deleteLedgerLine(args.ledgerLine.id);
      }
    } catch {
      // Keep the original classification error even if ledger rollback fails.
    }
    throw error instanceof Error ? error : new Error(String(error));
  }
}
