import { triggerBlobDownload } from "./downloadPdf";
import { isFileBackendActive, persistLocalSnapshotNow } from "./localDataSync";
import {
  countLocalBackupModules,
  type LocalBackupCounts,
} from "./localBackupCounts";
import { backupFilename } from "./localBackupManifest";
import {
  applyBackupSnapshotToBrowser,
  buildBrowserBackupZip,
  readBackupZip,
} from "./localBackupZip";
import { snapshotFromBrowserStorage } from "./localDataTypes";

export const LOCAL_BACKUP_MAX_BYTES = 512 * 1024 * 1024;

export type LocalBackupDownload = {
  filename: string;
  jsonOnly: boolean;
};

async function downloadBlob(blob: Blob, filename: string) {
  triggerBlobDownload(blob, filename);
}

export async function downloadLocalBackup(
  kind: "backup" | "safety" = "backup",
): Promise<LocalBackupDownload> {
  const now = new Date();
  if (isFileBackendActive()) {
    await persistLocalSnapshotNow();
    const res = await fetch("/api/local-backup");
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error ?? `Backup failed (${res.status})`);
    }
    const blob = await res.blob();
    const filename = backupFilename(kind, now);
    await downloadBlob(blob, filename);
    return { filename, jsonOnly: false };
  }

  const bytes = await buildBrowserBackupZip((key) => localStorage.getItem(key), now);
  const filename = backupFilename(kind, now);
  const blobBytes = new Uint8Array(bytes.byteLength);
  blobBytes.set(bytes);
  await downloadBlob(new Blob([blobBytes], { type: "application/zip" }), filename);
  return { filename, jsonOnly: true };
}

export async function loadCurrentBackupCounts(): Promise<LocalBackupCounts> {
  const snapshot = snapshotFromBrowserStorage((key) => localStorage.getItem(key));
  let attachmentCount = 0;
  if (isFileBackendActive()) {
    const res = await fetch("/api/local-backup-summary");
    if (res.ok) {
      const body = (await res.json()) as { attachmentCount?: unknown };
      if (typeof body.attachmentCount === "number") {
        attachmentCount = body.attachmentCount;
      }
    }
  }
  return countLocalBackupModules(snapshot, attachmentCount);
}

export async function inspectBackupZipCounts(file: File): Promise<LocalBackupCounts> {
  const parsed = await readBackupZip(await file.arrayBuffer());
  return countLocalBackupModules(parsed.snapshot, parsed.attachments.length);
}

export async function restoreLocalBackup(file: File): Promise<{
  attachmentsSkipped: boolean;
}> {
  if (file.size > LOCAL_BACKUP_MAX_BYTES) {
    throw new Error("Backup zip must be 512 MB or smaller");
  }

  await downloadLocalBackup("safety");

  if (isFileBackendActive()) {
    const res = await fetch("/api/local-restore", {
      method: "POST",
      headers: { "Content-Type": "application/zip" },
      body: file,
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error ?? `Restore failed (${res.status})`);
    }
    return { attachmentsSkipped: false };
  }

  const parsed = await readBackupZip(await file.arrayBuffer());
  applyBackupSnapshotToBrowser(parsed.snapshot, {
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: (key) => localStorage.removeItem(key),
  });
  return {
    attachmentsSkipped:
      parsed.manifest.includesAttachments || parsed.attachments.length > 0,
  };
}
