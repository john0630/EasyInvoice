export const LOCAL_BACKUP_APP = "YiSuan";
/** Backups written before the rename carry the old app name and must still restore. */
const LEGACY_BACKUP_APPS = new Set(["EasyInvoice"]);

export type LocalBackupManifest = {
  app: typeof LOCAL_BACKUP_APP | "EasyInvoice";
  kind: "local-backup";
  version: 1;
  createdAt: string;
  source: "file" | "browser";
  includesAttachments: boolean;
};

export const LOCAL_BACKUP_JSON_FILES = [
  "documents.json",
  "businesses.json",
  "buyers.json",
  "line-items.json",
  "notes.json",
  "self-billed.json",
  "suppliers.json",
  "settings.json",
  "tax-profile.json",
  "tax-years.json",
  "tax-ledger.json",
  "tax-vault.json",
  "tax-books.json",
  "tax-assets.json",
  "tax-usage-profiles.json",
  "tax-bank-statements.json",
  "tax-bank-lines.json",
  "tax-payee-rules.json",
  "meta.json",
] as const;

export const LOCAL_BACKUP_VAULT_CATEGORIES = new Set([
  "business-income",
  "business-expense",
  "tax-relief",
  "personal",
  "supporting",
]);

const VAULT_EXTENSIONS = new Set([".pdf", ".jpg", ".jpeg", ".png", ".webp"]);
const JSON_FILE_SET = new Set<string>(LOCAL_BACKUP_JSON_FILES);

export function isLocalBackupManifest(
  value: unknown,
): value is LocalBackupManifest {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    (v.app === LOCAL_BACKUP_APP || LEGACY_BACKUP_APPS.has(v.app as string)) &&
    v.kind === "local-backup" &&
    v.version === 1 &&
    typeof v.createdAt === "string" &&
    (v.source === "file" || v.source === "browser") &&
    typeof v.includesAttachments === "boolean"
  );
}

export function parseLocalBackupManifest(raw: string): LocalBackupManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error("Not a YiSuan backup");
  }
  if (!isLocalBackupManifest(parsed)) {
    throw new Error("Not a YiSuan backup");
  }
  return parsed;
}

export function backupFilename(
  kind: "backup" | "safety",
  now = new Date(),
): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const stamp = `${year}-${month}-${day}-${hours}${minutes}`;
  return kind === "safety"
    ? `yisuan-safety-backup-${stamp}.zip`
    : `yisuan-backup-${stamp}.zip`;
}

export function normalizeBackupZipPath(entryPath: string): string {
  return entryPath.replace(/\\/g, "/").replace(/\/+$/, "");
}

export function isSafeBackupZipPath(entryPath: string): boolean {
  if (!entryPath || entryPath.includes("\0")) return false;
  const normalized = entryPath.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) return false;
  const parts = normalized.split("/").filter((part) => part.length > 0);
  if (parts.length === 0) return false;
  if (parts.some((part) => part === "." || part === "..")) return false;
  if (parts.length === 1 && parts[0] === "manifest.json") return true;
  if (parts[0] !== "data") return false;
  if (parts.length === 1) return true;
  if (parts.length === 2 && JSON_FILE_SET.has(parts[1] ?? "")) return true;
  if (parts[1] === "tax-uploads") return true;
  return false;
}

function extensionOf(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx).toLowerCase() : "";
}

export function isAllowedVaultBackupPath(entryPath: string): boolean {
  if (!isSafeBackupZipPath(entryPath)) return false;
  const parts = normalizeBackupZipPath(entryPath).split("/").filter(Boolean);
  if (parts[0] !== "data" || parts[1] !== "tax-uploads") return false;
  if (parts.length === 2) return true;
  if (parts.length === 3) return /^\d{4}$/.test(parts[2] ?? "");
  if (parts.length === 4) {
    return (
      /^\d{4}$/.test(parts[2] ?? "") &&
      LOCAL_BACKUP_VAULT_CATEGORIES.has(parts[3] ?? "")
    );
  }
  if (parts.length !== 5) return false;
  const fileName = parts[4] ?? "";
  return (
    /^\d{4}$/.test(parts[2] ?? "") &&
    LOCAL_BACKUP_VAULT_CATEGORIES.has(parts[3] ?? "") &&
    VAULT_EXTENSIONS.has(extensionOf(fileName))
  );
}

export function isVaultBackupFilePath(entryPath: string): boolean {
  const parts = normalizeBackupZipPath(entryPath).split("/").filter(Boolean);
  return parts[0] === "data" && parts[1] === "tax-uploads" && parts.length === 5;
}
