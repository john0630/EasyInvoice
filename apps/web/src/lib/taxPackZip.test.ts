import { describe, expect, it } from "vitest";
import type { EvidenceGroup } from "./taxPack";
import {
  buildPackZip,
  evidenceZipFilename,
  evidenceZipFolder,
  packZipFileCount,
  packZipRoot,
  safeZipSegment,
} from "./taxPackZip";

const evidence: EvidenceGroup[] = [
  {
    key: "income",
    label: "Income",
    files: [
      {
        number: 1,
        id: "a",
        filename: "INV-0001.pdf",
        description: "",
        category: "business-income",
        amount: 100,
      },
    ],
  },
  { key: "expenses", label: "Expenses", files: [] },
  {
    key: "supporting",
    label: "Supporting documents",
    files: [
      {
        number: 2,
        id: "b",
        filename: "bank: statement?.png",
        description: "",
        category: "supporting",
        amount: null,
      },
      {
        number: 3,
        id: "missing",
        filename: "gone.pdf",
        description: "",
        category: "supporting",
        amount: null,
      },
    ],
  },
];

describe("tax pack zip names", () => {
  it("names the root folder by YA", () => {
    expect(packZipRoot(2026)).toBe("yisuan-tax-pack-YA2026");
  });

  it("strips folders and unsafe characters from file names", () => {
    expect(safeZipSegment("../../etc/passwd")).toBe("passwd");
    expect(safeZipSegment("C:\\docs\\receipt  1.pdf")).toBe("receipt 1.pdf");
    expect(safeZipSegment('a<b>:"c|?*.pdf')).toBe("a_b___c___.pdf");
    expect(safeZipSegment("..")).toBe("file");
    expect(safeZipSegment("   ")).toBe("file");
  });

  it("numbers evidence folders and files like the evidence index", () => {
    expect(evidenceZipFolder({ label: "Supporting documents" }, 3)).toBe(
      "04-supporting-documents",
    );
    expect(evidenceZipFilename({ number: 7, filename: "receipt.pdf" })).toBe("007-receipt.pdf");
  });

  it("counts working papers and evidence files", () => {
    expect(packZipFileCount([{ filename: "a.pdf", render: async () => "" }], evidence)).toBe(4);
  });
});

describe("buildPackZip", () => {
  it("files working papers and evidence, and lists anything that failed", async () => {
    const progress: number[] = [];
    const { zip, failed } = await buildPackZip({
      ya: 2026,
      workingPapers: [
        { filename: "tax-computation-2026.pdf", render: async () => "computation" },
        {
          filename: "broken.pdf",
          render: async () => {
            throw new Error("render failed");
          },
        },
      ],
      evidence,
      fetchEvidence: async (id) => {
        if (id === "missing") throw new Error("Upload not found");
        return new Uint8Array([1, 2, 3]);
      },
      onProgress: ({ done }) => progress.push(done),
    });

    const root = "yisuan-tax-pack-YA2026";
    const files = Object.values(zip.files)
      .filter((entry) => !entry.dir)
      .map((entry) => entry.name)
      .sort();
    expect(files).toEqual([
      `${root}/evidence/01-income/001-INV-0001.pdf`,
      `${root}/evidence/03-supporting-documents/002-bank_ statement_.png`,
      `${root}/missing-files.txt`,
      `${root}/working-papers/tax-computation-2026.pdf`,
    ]);
    expect(zip.files[`${root}/evidence/02-expenses/`]).toBeUndefined();
    expect(failed).toEqual([
      "working-papers/broken.pdf: render failed",
      "evidence/03-supporting-documents/003-gone.pdf: Upload not found",
    ]);
    const missing = await zip.file(`${root}/missing-files.txt`)!.async("string");
    expect(missing).toContain("003-gone.pdf: Upload not found");
    expect(progress).toEqual([1, 2, 3, 4, 5]);
  });

  it("leaves out the missing files note when everything is added", async () => {
    const { zip, failed } = await buildPackZip({
      ya: 2026,
      workingPapers: [],
      evidence: [evidence[0]],
      fetchEvidence: async () => "pdf",
    });
    expect(failed).toEqual([]);
    expect(zip.file("yisuan-tax-pack-YA2026/missing-files.txt")).toBeNull();
  });
});
