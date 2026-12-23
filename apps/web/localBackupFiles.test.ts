import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, describe, expect, it } from "vitest";
import { parseLocalBackupManifest } from "./src/lib/localBackupManifest";
import {
  countLocalAttachmentFiles,
  packLocalDataBackup,
  restoreLocalDataBackup,
} from "./localBackupFiles";

describe("file backup pack and restore", () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs) {
      rmSync(dir, { recursive: true, force: true });
    }
    dirs.length = 0;
  });

  function makeDataDir(): string {
    const dir = mkdtempSync(path.join(tmpdir(), "easyinvoice-backup-"));
    dirs.push(dir);
    mkdirSync(path.join(dir, "tax-uploads", "2026", "supporting"), {
      recursive: true,
    });
    writeFileSync(
      path.join(dir, "documents.json"),
      `${JSON.stringify([{ id: "doc-file" }], null, 2)}\n`,
    );
    writeFileSync(
      path.join(dir, "meta.json"),
      `${JSON.stringify(
        {
          activeBusinessId: null,
          localStorageImported: true,
          updatedAt: "2026-12-23T02:00:00.000Z",
        },
        null,
        2,
      )}\n`,
    );
    writeFileSync(
      path.join(dir, "tax-uploads", "2026", "supporting", "vault-1-receipt.pdf"),
      "pdf-bytes",
    );
    return dir;
  }

  it("counts vault attachment files on disk", () => {
    const dataDir = makeDataDir();
    expect(countLocalAttachmentFiles(dataDir)).toBe(1);
  });

  it("packs JSON files and vault attachments", async () => {
    const dataDir = makeDataDir();
    const packed = await packLocalDataBackup(
      dataDir,
      new Date("2026-12-23T02:00:00.000Z"),
    );
    const zip = await JSZip.loadAsync(packed.buffer);
    expect(packed.filename).toMatch(/^easyinvoice-backup-/);
    expect(zip.file("data/documents.json")).toBeTruthy();
    expect(
      zip.file("data/tax-uploads/2026/supporting/vault-1-receipt.pdf"),
    ).toBeTruthy();
    const manifest = parseLocalBackupManifest(
      await zip.file("manifest.json")!.async("string"),
    );
    expect(manifest.source).toBe("file");
    expect(manifest.includesAttachments).toBe(true);
  });

  it("restores JSON and attachments over the current data dir", async () => {
    const sourceDir = makeDataDir();
    const packed = await packLocalDataBackup(sourceDir);

    const targetDir = mkdtempSync(path.join(tmpdir(), "easyinvoice-restore-"));
    dirs.push(targetDir);
    mkdirSync(path.join(targetDir, "tax-uploads"), { recursive: true });
    writeFileSync(
      path.join(targetDir, "documents.json"),
      `${JSON.stringify([{ id: "old-doc" }], null, 2)}\n`,
    );
    writeFileSync(path.join(targetDir, "tax-uploads", "stale.txt"), "stale");

    await restoreLocalDataBackup(targetDir, packed.buffer);

    expect(JSON.parse(readFileSync(path.join(targetDir, "documents.json"), "utf8"))).toEqual(
      [{ id: "doc-file" }],
    );
    expect(
      readFileSync(
        path.join(targetDir, "tax-uploads", "2026", "supporting", "vault-1-receipt.pdf"),
        "utf8",
      ),
    ).toBe("pdf-bytes");
  });

  it("leaves the data dir unchanged when the zip is invalid", async () => {
    const dataDir = makeDataDir();
    const zip = new JSZip();
    zip.file("readme.txt", "not a backup");
    const bytes = Buffer.from(await zip.generateAsync({ type: "uint8array" }));

    await expect(restoreLocalDataBackup(dataDir, bytes)).rejects.toThrow(
      /EasyInvoice backup/i,
    );
    expect(JSON.parse(readFileSync(path.join(dataDir, "documents.json"), "utf8"))).toEqual(
      [{ id: "doc-file" }],
    );
    expect(
      readFileSync(
        path.join(dataDir, "tax-uploads", "2026", "supporting", "vault-1-receipt.pdf"),
        "utf8",
      ),
    ).toBe("pdf-bytes");
  });
});
