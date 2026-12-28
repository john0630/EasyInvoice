import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { emptySnapshot, normalizeSnapshot } from "./src/lib/localDataTypes";
import {
  LOCAL_BACKUP_APP,
  LOCAL_BACKUP_JSON_FILES,
  backupFilename,
  isAllowedVaultBackupPath,
  type LocalBackupManifest,
} from "./src/lib/localBackupManifest";
import {
  readBackupZip,
  snapshotFromBackupJson,
  snapshotToBackupJson,
} from "./src/lib/localBackupZip";

function jsonBytes(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function readJsonOrDefault(filePath: string, fallback: unknown): unknown {
  if (!fs.existsSync(filePath)) return fallback;
  const stat = fs.lstatSync(filePath);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error(`Cannot back up ${path.basename(filePath)}`);
  }
  const raw = fs.readFileSync(filePath, "utf8");
  if (raw.trim() === "") return fallback;
  return JSON.parse(raw) as unknown;
}

function walkVaultFiles(
  root: string,
  current: string,
  files: { relativePath: string; absPath: string }[],
) {
  if (!fs.existsSync(current)) return;
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    const absPath = path.join(current, entry.name);
    const stat = fs.lstatSync(absPath);
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) {
      walkVaultFiles(root, absPath, files);
      continue;
    }
    if (!stat.isFile()) continue;
    const relativePath = path
      .relative(root, absPath)
      .split(path.sep)
      .join("/");
    const zipPath = `data/tax-uploads/${relativePath}`;
    if (!isAllowedVaultBackupPath(zipPath)) continue;
    files.push({ relativePath, absPath });
  }
}

export function countLocalAttachmentFiles(dataDir: string): number {
  const vaultRoot = path.join(dataDir, "tax-uploads");
  const vaultFiles: { relativePath: string; absPath: string }[] = [];
  walkVaultFiles(vaultRoot, vaultRoot, vaultFiles);
  return vaultFiles.length;
}

export async function packLocalDataBackup(
  dataDir: string,
  now = new Date(),
): Promise<{ buffer: Buffer; filename: string }> {
  const empty = emptySnapshot(now.toISOString());
  const jsonFiles = snapshotToBackupJson(
    normalizeSnapshot(
      snapshotFromBackupJson(
        Object.fromEntries(
          LOCAL_BACKUP_JSON_FILES.map((fileName) => {
            const fallback =
              fileName === "meta.json"
                ? empty.meta
                : fileName === "settings.json" || fileName === "tax-profile.json"
                  ? null
                  : [];
            return [
              fileName,
              jsonBytes(readJsonOrDefault(path.join(dataDir, fileName), fallback)),
            ];
          }),
        ),
        now.toISOString(),
      ),
      now.toISOString(),
    ),
  );

  const manifest: LocalBackupManifest = {
    app: LOCAL_BACKUP_APP,
    kind: "local-backup",
    version: 1,
    createdAt: now.toISOString(),
    source: "file",
    includesAttachments: true,
  };

  const zip = new JSZip();
  zip.file("manifest.json", jsonBytes(manifest));
  for (const [fileName, contents] of Object.entries(jsonFiles)) {
    zip.file(`data/${fileName}`, contents);
  }

  const vaultRoot = path.join(dataDir, "tax-uploads");
  const vaultFiles: { relativePath: string; absPath: string }[] = [];
  walkVaultFiles(vaultRoot, vaultRoot, vaultFiles);
  for (const file of vaultFiles) {
    zip.file(
      `data/tax-uploads/${file.relativePath}`,
      fs.readFileSync(file.absPath),
    );
  }

  const buffer = Buffer.from(await zip.generateAsync({ type: "uint8array" }));
  return { buffer, filename: backupFilename("backup", now) };
}

function writeJsonFiles(targetDir: string, files: Record<string, string>) {
  fs.mkdirSync(targetDir, { recursive: true });
  for (const fileName of LOCAL_BACKUP_JSON_FILES) {
    fs.writeFileSync(path.join(targetDir, fileName), files[fileName] ?? "", "utf8");
  }
}

function copyDir(from: string, to: string) {
  fs.mkdirSync(to, { recursive: true });
  if (!fs.existsSync(from)) return;
  fs.cpSync(from, to, { recursive: true, dereference: false });
}

function removeDir(dir: string) {
  fs.rmSync(dir, { recursive: true, force: true });
}

export async function restoreLocalDataBackup(
  dataDir: string,
  zipBytes: Buffer | Uint8Array,
): Promise<void> {
  const parsed = await readBackupZip(zipBytes);
  const jsonFiles = snapshotToBackupJson(parsed.snapshot);
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), "yisuan-restore-"));
  const rollback = `${dataDir}.rollback-${process.pid}-${Date.now()}`;

  try {
    writeJsonFiles(staging, jsonFiles);
    const stagingUploads = path.join(staging, "tax-uploads");
    fs.mkdirSync(stagingUploads, { recursive: true });
    if (parsed.manifest.includesAttachments) {
      for (const attachment of parsed.attachments) {
        const relative = attachment.path.replace(/^data\/tax-uploads\//, "");
        const dest = path.join(stagingUploads, ...relative.split("/"));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, attachment.data);
      }
    }

    fs.mkdirSync(dataDir, { recursive: true });
    copyDir(dataDir, rollback);

    try {
      for (const fileName of LOCAL_BACKUP_JSON_FILES) {
        fs.copyFileSync(
          path.join(staging, fileName),
          path.join(dataDir, fileName),
        );
      }
      const liveUploads = path.join(dataDir, "tax-uploads");
      removeDir(liveUploads);
      copyDir(stagingUploads, liveUploads);
    } catch (err) {
      removeDir(dataDir);
      copyDir(rollback, dataDir);
      throw err;
    }
  } finally {
    removeDir(staging);
    removeDir(rollback);
  }
}
