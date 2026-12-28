import { RELIEF_SPEND_FIELDS } from "./taxProfileDefaults";
import type { TaxVaultFile } from "./taxStorage";
import { TAX_UPLOAD_CATEGORIES, type TaxUploadCategory } from "./taxUploads";

export const VAULT_CATEGORY_LABELS: Record<TaxUploadCategory | "", string> = {
  "": "Unclassified",
  "business-income": "Business income",
  "business-expense": "Business expense",
  "tax-relief": "Tax relief",
  personal: "Personal",
  supporting: "Supporting",
};

export const VAULT_FILTER_ALL = "all";
export const VAULT_FILTER_UNCLASSIFIED = "unclassified";
export type VaultFilter = typeof VAULT_FILTER_ALL | typeof VAULT_FILTER_UNCLASSIFIED | TaxUploadCategory;

export const VAULT_SORTS = [
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "amount", label: "Largest amount" },
] as const;
export type VaultSort = (typeof VAULT_SORTS)[number]["id"];

export function isVaultSort(value: string): value is VaultSort {
  return VAULT_SORTS.some((sort) => sort.id === value);
}

export function vaultReliefLabel(key: string): string {
  return RELIEF_SPEND_FIELDS.find((field) => field.key === key)?.label ?? key.replace(/_/g, " ");
}

export type VaultFileType = "pdf" | "image" | "other";

export function vaultFileType(file: Pick<TaxVaultFile, "mime_type" | "original_filename">): VaultFileType {
  const mime = file.mime_type.toLowerCase();
  const name = file.original_filename.toLowerCase();
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (mime.startsWith("image/") || /\.(jpe?g|png|webp)$/.test(name)) return "image";
  return "other";
}

type SearchableVaultFile = Pick<
  TaxVaultFile,
  "original_filename" | "description" | "amount" | "relief_type"
>;

export function searchVaultFiles<T extends SearchableVaultFile>(files: T[], query: string): T[] {
  const words = query.toLowerCase().replace(/,/g, "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return files;
  return files.filter((file) => {
    const haystack = [
      file.original_filename,
      file.description,
      file.relief_type ? vaultReliefLabel(file.relief_type) : "",
      file.amount == null ? "" : `${file.amount} ${file.amount.toFixed(2)}`,
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

export function filterVaultFiles<T extends Pick<TaxVaultFile, "category">>(
  files: T[],
  filter: VaultFilter,
): T[] {
  if (filter === VAULT_FILTER_ALL) return files;
  if (filter === VAULT_FILTER_UNCLASSIFIED) return files.filter((file) => !file.category);
  return files.filter((file) => file.category === filter);
}

export function sortVaultFiles<T extends Pick<TaxVaultFile, "date" | "amount">>(
  files: T[],
  sort: VaultSort,
): T[] {
  const sorted = [...files];
  if (sort === "amount") {
    sorted.sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1));
    return sorted;
  }
  const direction = sort === "newest" ? -1 : 1;
  sorted.sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return a.date.localeCompare(b.date) * direction;
  });
  return sorted;
}

export type VaultSummary = {
  total: number;
  unclassified: number;
  categories: Record<TaxUploadCategory, { count: number; amount: number }>;
};

export function summariseVaultFiles(
  files: Pick<TaxVaultFile, "category" | "amount">[],
): VaultSummary {
  const categories = Object.fromEntries(
    TAX_UPLOAD_CATEGORIES.map((category) => [category, { count: 0, amount: 0 }]),
  ) as VaultSummary["categories"];
  let unclassified = 0;
  for (const file of files) {
    const bucket = categories[file.category as TaxUploadCategory];
    if (!bucket) {
      unclassified += 1;
      continue;
    }
    bucket.count += 1;
    bucket.amount = Math.round((bucket.amount + (file.amount ?? 0)) * 100) / 100;
  }
  return { total: files.length, unclassified, categories };
}
