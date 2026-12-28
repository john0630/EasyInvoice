import JSZip from "jszip";
import {
  applySnapshotToBrowserStorage,
  emptySnapshot,
  isValidSnapshot,
  normalizeSnapshot,
  snapshotFromBrowserStorage,
  type LocalDataSnapshot,
} from "./localDataTypes";
import {
  LOCAL_BACKUP_APP,
  LOCAL_BACKUP_JSON_FILES,
  isAllowedVaultBackupPath,
  isSafeBackupZipPath,
  isVaultBackupFilePath,
  normalizeBackupZipPath,
  parseLocalBackupManifest,
  type LocalBackupManifest,
} from "./localBackupManifest";

export type ParsedLocalBackup = {
  manifest: LocalBackupManifest;
  snapshot: LocalDataSnapshot;
  attachments: { path: string; data: Uint8Array }[];
};

const JSON_TO_SNAPSHOT: Record<
  (typeof LOCAL_BACKUP_JSON_FILES)[number],
  keyof LocalDataSnapshot | "meta"
> = {
  "documents.json": "documents",
  "businesses.json": "businesses",
  "buyers.json": "buyers",
  "line-items.json": "lineItems",
  "notes.json": "notes",
  "self-billed.json": "selfBilled",
  "suppliers.json": "suppliers",
  "settings.json": "settings",
  "tax-profile.json": "taxProfile",
  "tax-years.json": "taxYears",
  "tax-ledger.json": "taxLedger",
  "tax-vault.json": "taxVault",
  "tax-books.json": "taxBooks",
  "tax-assets.json": "taxAssets",
  "tax-usage-profiles.json": "taxUsageProfiles",
  "tax-bank-statements.json": "taxBankStatements",
  "tax-bank-lines.json": "taxBankLines",
  "tax-payee-rules.json": "taxPayeeRules",
  "meta.json": "meta",
};

function jsonBytes(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function snapshotToBackupJson(
  snapshot: LocalDataSnapshot,
): Record<string, string> {
  const normalized = normalizeSnapshot(snapshot, snapshot.meta.updatedAt);
  return {
    "documents.json": jsonBytes(normalized.documents),
    "businesses.json": jsonBytes(normalized.businesses),
    "buyers.json": jsonBytes(normalized.buyers),
    "line-items.json": jsonBytes(normalized.lineItems),
    "notes.json": jsonBytes(normalized.notes),
    "self-billed.json": jsonBytes(normalized.selfBilled),
    "suppliers.json": jsonBytes(normalized.suppliers),
    "settings.json": jsonBytes(normalized.settings),
    "tax-profile.json": jsonBytes(normalized.taxProfile),
    "tax-years.json": jsonBytes(normalized.taxYears),
    "tax-ledger.json": jsonBytes(normalized.taxLedger),
    "tax-vault.json": jsonBytes(normalized.taxVault),
    "tax-books.json": jsonBytes(normalized.taxBooks),
    "tax-assets.json": jsonBytes(normalized.taxAssets),
    "tax-usage-profiles.json": jsonBytes(normalized.taxUsageProfiles),
    "tax-bank-statements.json": jsonBytes(normalized.taxBankStatements),
    "tax-bank-lines.json": jsonBytes(normalized.taxBankLines),
    "tax-payee-rules.json": jsonBytes(normalized.taxPayeeRules),
    "meta.json": jsonBytes(normalized.meta),
  };
}

function parseJsonFile(raw: string, fileName: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new Error(`Backup JSON is invalid: ${fileName}`);
  }
}

export function snapshotFromBackupJson(
  files: Record<string, string>,
  now = new Date().toISOString(),
): LocalDataSnapshot {
  const base = emptySnapshot(now);
  const snapshot: LocalDataSnapshot = { ...base };

  for (const fileName of LOCAL_BACKUP_JSON_FILES) {
    const raw = files[fileName];
    if (raw == null) continue;
    const value = parseJsonFile(raw, fileName);
    const field = JSON_TO_SNAPSHOT[fileName];
    if (field === "meta") {
      if (!value || typeof value !== "object") {
        throw new Error("Backup JSON is invalid: meta.json");
      }
      snapshot.meta = {
        ...base.meta,
        ...(value as LocalDataSnapshot["meta"]),
      };
      continue;
    }
    (snapshot as Record<string, unknown>)[field] = value;
  }

  snapshot.activeBusinessId =
    snapshot.activeBusinessId ?? snapshot.meta.activeBusinessId ?? null;
  const normalized = normalizeSnapshot(snapshot, snapshot.meta.updatedAt || now);
  if (!isValidSnapshot(normalized)) {
    throw new Error("Backup JSON does not form a valid local snapshot");
  }
  return normalized;
}

export async function buildBrowserBackupZip(
  getItem: (key: string) => string | null,
  now = new Date(),
): Promise<Uint8Array> {
  const snapshot = snapshotFromBrowserStorage(getItem, now.toISOString());
  snapshot.meta.localStorageImported = true;
  const manifest: LocalBackupManifest = {
    app: LOCAL_BACKUP_APP,
    kind: "local-backup",
    version: 1,
    createdAt: now.toISOString(),
    source: "browser",
    includesAttachments: false,
  };
  const zip = new JSZip();
  zip.file("manifest.json", jsonBytes(manifest));
  const files = snapshotToBackupJson(snapshot);
  for (const [fileName, contents] of Object.entries(files)) {
    zip.file(`data/${fileName}`, contents);
  }
  return zip.generateAsync({ type: "uint8array" });
}

export async function readBackupZip(
  bytes: ArrayBuffer | Uint8Array,
): Promise<ParsedLocalBackup> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error("Not a YiSuan backup");
  }

  const manifestEntry = zip.file("manifest.json");
  if (!manifestEntry) {
    throw new Error("Not a YiSuan backup");
  }
  const manifest = parseLocalBackupManifest(await manifestEntry.async("string"));

  const jsonFiles: Record<string, string> = {};
  const attachments: { path: string; data: Uint8Array }[] = [];

  const entries = Object.values(zip.files);
  for (const entry of entries) {
    const entryPath = normalizeBackupZipPath(entry.name);
    if (!entryPath) continue;
    if (!isSafeBackupZipPath(entry.name) && !isSafeBackupZipPath(entryPath)) {
      throw new Error("Backup zip contains an unsafe path");
    }
    if (entry.dir) {
      if (
        entryPath.startsWith("data/tax-uploads") &&
        !isAllowedVaultBackupPath(`${entryPath}/placeholder.pdf`) &&
        entryPath !== "data/tax-uploads" &&
        !isAllowedVaultBackupPath(entryPath)
      ) {
        throw new Error("Backup zip contains an unsafe path");
      }
      continue;
    }
    if (entryPath === "manifest.json") {
      continue;
    }
    if (entryPath.startsWith("data/") && entryPath.endsWith(".json") && !entryPath.includes("/tax-uploads/")) {
      const fileName = entryPath.slice("data/".length);
      jsonFiles[fileName] = await entry.async("string");
      continue;
    }
    if (entryPath.startsWith("data/tax-uploads")) {
      if (!isVaultBackupFilePath(entryPath) || !isAllowedVaultBackupPath(entryPath)) {
        throw new Error("Vault files must be PDF, JPG, PNG, or WEBP");
      }
      attachments.push({
        path: entryPath,
        data: await entry.async("uint8array"),
      });
      continue;
    }
    throw new Error("Not a YiSuan backup");
  }

  const snapshot = snapshotFromBackupJson(jsonFiles, manifest.createdAt);
  return { manifest, snapshot, attachments };
}

export function applyBackupSnapshotToBrowser(
  snapshot: LocalDataSnapshot,
  storage: {
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
  },
): void {
  applySnapshotToBrowserStorage(snapshot, storage.setItem, storage.removeItem);
}
