import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  BROWSER_KEYS,
  applySnapshotToBrowserStorage,
  emptySnapshot,
} from "./localDataTypes";
import {
  backupFilename,
  isAllowedVaultBackupPath,
  isLocalBackupManifest,
  isSafeBackupZipPath,
  parseLocalBackupManifest,
} from "./localBackupManifest";
import {
  applyBackupSnapshotToBrowser,
  buildBrowserBackupZip,
  readBackupZip,
} from "./localBackupZip";

const VALID_MANIFEST = {
  app: "YiSuan",
  kind: "local-backup",
  version: 1,
  createdAt: "2026-12-23T02:00:00.000Z",
  source: "browser" as const,
  includesAttachments: false,
};

describe("local backup manifest", () => {
  it("accepts a valid YiSuan backup manifest", () => {
    expect(isLocalBackupManifest(VALID_MANIFEST)).toBe(true);
    expect(parseLocalBackupManifest(JSON.stringify(VALID_MANIFEST))).toEqual(
      VALID_MANIFEST,
    );
  });

  it("accepts a backup made before the rename to YiSuan", () => {
    const legacy = { ...VALID_MANIFEST, app: "EasyInvoice" };
    expect(isLocalBackupManifest(legacy)).toBe(true);
    expect(parseLocalBackupManifest(JSON.stringify(legacy))).toEqual(legacy);
  });

  it("rejects a manifest from another app", () => {
    expect(
      isLocalBackupManifest({ ...VALID_MANIFEST, app: "OtherApp" }),
    ).toBe(false);
  });

  it("rejects a zip that is missing the backup kind", () => {
    expect(() =>
      parseLocalBackupManifest(JSON.stringify({ ...VALID_MANIFEST, kind: "export" })),
    ).toThrow(/YiSuan backup/i);
  });
});

describe("backup zip paths", () => {
  it("accepts known JSON and vault paths", () => {
    expect(isSafeBackupZipPath("manifest.json")).toBe(true);
    expect(isSafeBackupZipPath("data/documents.json")).toBe(true);
    expect(
      isAllowedVaultBackupPath("data/tax-uploads/2026/supporting/file-1-receipt.pdf"),
    ).toBe(true);
  });

  it("rejects path traversal", () => {
    expect(isSafeBackupZipPath("data/../secret.json")).toBe(false);
    expect(isSafeBackupZipPath("../outside.json")).toBe(false);
    expect(isSafeBackupZipPath("/tmp/abs.json")).toBe(false);
  });

  it("rejects unexpected vault file types", () => {
    expect(
      isAllowedVaultBackupPath("data/tax-uploads/2026/supporting/notes.txt"),
    ).toBe(false);
  });
});

describe("backup filenames", () => {
  it("names a regular backup with the local date and time", () => {
    expect(backupFilename("backup", new Date(2026, 11, 23, 10, 5))).toBe(
      "yisuan-backup-2026-12-23-1005.zip",
    );
  });

  it("names a safety backup separately", () => {
    expect(backupFilename("safety", new Date(2026, 11, 23, 10, 5))).toBe(
      "yisuan-safety-backup-2026-12-23-1005.zip",
    );
  });
});

describe("browser backup zip", () => {
  it("packs JSON records and omits tax-uploads", async () => {
    const store: Record<string, string> = {};
    const snapshot = emptySnapshot("2026-12-23T02:00:00.000Z");
    snapshot.documents = [{ id: "doc-1", number: "INV-0001" }];
    snapshot.businesses = [{ id: "biz-1", name: "Acme" }];
    snapshot.activeBusinessId = "biz-1";
    snapshot.meta.activeBusinessId = "biz-1";
    snapshot.taxProfile = { full_name: "Amina" };
    snapshot.taxAssets = [{ id: "car", name: "Honda City" }];
    snapshot.taxUsageProfiles = [{ id: "car-use", asset_id: "car" }];
    applySnapshotToBrowserStorage(
      snapshot,
      (key, value) => {
        store[key] = value;
      },
      (key) => {
        delete store[key];
      },
    );

    const bytes = await buildBrowserBackupZip(
      (key) => store[key] ?? null,
      new Date("2026-12-23T02:00:00.000Z"),
    );
    const zip = await JSZip.loadAsync(bytes);

    expect(zip.file("manifest.json")).toBeTruthy();
    expect(zip.file("data/documents.json")).toBeTruthy();
    expect(zip.file("data/tax-profile.json")).toBeTruthy();
    expect(zip.file("data/tax-uploads/2026/supporting/receipt.pdf")).toBeNull();
    const parsed = await readBackupZip(bytes);
    expect(parsed.snapshot.taxAssets).toEqual([{ id: "car", name: "Honda City" }]);
    expect(parsed.snapshot.taxUsageProfiles).toEqual([{ id: "car-use", asset_id: "car" }]);

    const manifest = parseLocalBackupManifest(
      await zip.file("manifest.json")!.async("string"),
    );
    expect(manifest.source).toBe("browser");
    expect(manifest.includesAttachments).toBe(false);

    const documents = JSON.parse(
      await zip.file("data/documents.json")!.async("string"),
    ) as unknown[];
    expect(documents).toEqual([{ id: "doc-1", number: "INV-0001" }]);
  });
});

describe("readBackupZip", () => {
  it("rejects a zip with path traversal", async () => {
    const zip = new JSZip();
    zip.file("manifest.json", JSON.stringify(VALID_MANIFEST));
    zip.file("data/../secret.json", "{}");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    await expect(readBackupZip(bytes)).rejects.toThrow(/path/i);
  });

  it("rejects a vault file with a disallowed extension", async () => {
    const zip = new JSZip();
    zip.file(
      "manifest.json",
      JSON.stringify({
        ...VALID_MANIFEST,
        source: "file",
        includesAttachments: true,
      }),
    );
    zip.file("data/tax-uploads/2026/supporting/notes.txt", "nope");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    await expect(readBackupZip(bytes)).rejects.toThrow(/PDF, JPG, PNG, or WEBP/i);
  });

  it("loads JSON from a valid backup zip", async () => {
    const zip = new JSZip();
    zip.file("manifest.json", JSON.stringify(VALID_MANIFEST));
    zip.file("data/documents.json", JSON.stringify([{ id: "doc-9" }]));
    zip.file(
      "data/meta.json",
      JSON.stringify({
        activeBusinessId: null,
        localStorageImported: true,
        updatedAt: "2026-12-23T02:00:00.000Z",
      }),
    );
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const parsed = await readBackupZip(bytes);
    expect(parsed.snapshot.documents).toEqual([{ id: "doc-9" }]);
    expect(parsed.manifest.includesAttachments).toBe(false);
  });
});

describe("JSON-only restore mapping", () => {
  it("writes restored snapshot fields into browser keys", async () => {
    const store: Record<string, string> = {};
    const snapshot = emptySnapshot("2026-12-23T03:00:00.000Z");
    snapshot.documents = [{ id: "restored-doc" }];
    snapshot.buyers = [{ id: "buyer-1" }];
    snapshot.settings = { currency: "MYR" };

    applyBackupSnapshotToBrowser(snapshot, {
      setItem: (key, value) => {
        store[key] = value;
      },
      removeItem: (key) => {
        delete store[key];
      },
    });

    expect(JSON.parse(store[BROWSER_KEYS.documents]!)).toEqual([
      { id: "restored-doc" },
    ]);
    expect(JSON.parse(store[BROWSER_KEYS.buyers]!)).toEqual([{ id: "buyer-1" }]);
    expect(JSON.parse(store[BROWSER_KEYS.settings]!)).toEqual({ currency: "MYR" });
  });
});

describe("backup module counts", () => {
  it("counts each module and the total records", async () => {
    const { countLocalBackupModules } = await import("./localBackupCounts");
    const snapshot = emptySnapshot("2026-12-23T02:00:00.000Z");
    snapshot.documents = [
      { id: "d1", kind: "proforma" },
      { id: "d2", kind: "invoice" },
    ];
    snapshot.businesses = [{ id: "b1" }];
    snapshot.buyers = [{ id: "c1" }];
    snapshot.lineItems = [{ id: "l1" }];
    snapshot.notes = [{ id: "n1" }];
    snapshot.selfBilled = [{ id: "s1" }];
    snapshot.suppliers = [{ id: "p1" }];
    snapshot.taxProfile = { full_name: "Amina" };
    snapshot.taxYears = [{ ya: 2026 }];
    snapshot.taxLedger = [{ id: "led-1" }, { id: "led-2" }];
    snapshot.taxVault = [{ id: "v1" }];
    snapshot.taxBooks = [{ ya: 2026 }];

    const counts = countLocalBackupModules(snapshot, 3);
    expect(counts.modules.find((row) => row.key === "documents")?.count).toBe(2);
    expect(counts.modules.find((row) => row.key === "documentsProforma")?.count).toBe(1);
    expect(counts.modules.find((row) => row.key === "documentsInvoice")?.count).toBe(1);
    expect(counts.modules.find((row) => row.key === "documentsReceipt")?.count).toBe(0);
    expect(counts.modules.find((row) => row.key === "taxLedger")?.count).toBe(2);
    expect(counts.modules.find((row) => row.key === "taxProfile")?.count).toBe(1);
    expect(counts.modules.find((row) => row.key === "attachments")?.count).toBe(3);
    expect(counts.total).toBe(17);
  });

  it("highlights modules whose backup counts differ from current data", async () => {
    const { compareLocalBackupCounts, countLocalBackupModules } = await import(
      "./localBackupCounts"
    );
    const currentSnap = emptySnapshot();
    currentSnap.documents = [
      { id: "d1", kind: "invoice" },
      { id: "d2", kind: "receipt" },
    ];
    currentSnap.taxLedger = [{ id: "led-1" }];
    const backupSnap = emptySnapshot();
    backupSnap.documents = [{ id: "d1", kind: "invoice" }];
    backupSnap.taxLedger = [{ id: "led-1" }, { id: "led-2" }, { id: "led-3" }];

    const comparison = compareLocalBackupCounts(
      countLocalBackupModules(currentSnap, 2),
      countLocalBackupModules(backupSnap, 2),
    );

    const documents = comparison.modules.find((row) => row.key === "documents");
    const ledger = comparison.modules.find((row) => row.key === "taxLedger");
    const businesses = comparison.modules.find((row) => row.key === "businesses");
    expect(documents).toMatchObject({
      current: 2,
      backup: 1,
      delta: -1,
      changed: true,
    });
    expect(ledger).toMatchObject({
      current: 1,
      backup: 3,
      delta: 2,
      changed: true,
    });
    expect(
      comparison.modules.find((row) => row.key === "documentsReceipt"),
    ).toMatchObject({
      current: 1,
      backup: 0,
      delta: -1,
      changed: true,
    });
    expect(businesses?.changed).toBe(false);
    expect(comparison.totalChanged).toBe(true);
    expect(comparison.currentTotal).toBe(5);
    expect(comparison.backupTotal).toBe(6);
  });
});
