import { describe, expect, it } from "vitest";
import {
  VAULT_FILTER_ALL,
  VAULT_FILTER_UNCLASSIFIED,
  filterVaultFiles,
  isVaultSort,
  searchVaultFiles,
  sortVaultFiles,
  summariseVaultFiles,
  vaultFileType,
  vaultReliefLabel,
} from "./taxVaultPage";

const files = [
  {
    id: "a",
    original_filename: "INV-0002.pdf",
    description: "invoice INV-0002",
    category: "business-income",
    amount: 2800,
    date: "2026-07-06",
    relief_type: null,
  },
  {
    id: "b",
    original_filename: "receipt_1.pdf",
    description: "DELL Latitude 3520 LCD",
    category: "business-expense",
    amount: 215.22,
    date: "2026-12-23",
    relief_type: null,
  },
  {
    id: "c",
    original_filename: "lifestyle-receipt.pdf",
    description: "Books",
    category: "tax-relief",
    amount: 200,
    date: "2026-12-22",
    relief_type: "lifestyle",
  },
  {
    id: "d",
    original_filename: "scan.png",
    description: "",
    category: "",
    amount: null,
    date: null,
    relief_type: null,
  },
];

describe("searchVaultFiles", () => {
  it("returns every file for an empty query", () => {
    expect(searchVaultFiles(files, "  ")).toHaveLength(4);
  });

  it("matches filename, description, amount, and relief label", () => {
    expect(searchVaultFiles(files, "dell lcd").map((f) => f.id)).toEqual(["b"]);
    expect(searchVaultFiles(files, "inv-0002").map((f) => f.id)).toEqual(["a"]);
    expect(searchVaultFiles(files, "2,800").map((f) => f.id)).toEqual(["a"]);
    expect(searchVaultFiles(files, "215.22").map((f) => f.id)).toEqual(["b"]);
    expect(searchVaultFiles(files, vaultReliefLabel("lifestyle").split(" ")[0]).map((f) => f.id)).toContain("c");
  });
});

describe("filterVaultFiles", () => {
  it("filters by category and unclassified", () => {
    expect(filterVaultFiles(files, VAULT_FILTER_ALL)).toHaveLength(4);
    expect(filterVaultFiles(files, VAULT_FILTER_UNCLASSIFIED).map((f) => f.id)).toEqual(["d"]);
    expect(filterVaultFiles(files, "tax-relief").map((f) => f.id)).toEqual(["c"]);
  });
});

describe("sortVaultFiles", () => {
  it("sorts by date with undated files last", () => {
    expect(sortVaultFiles(files, "newest").map((f) => f.id)).toEqual(["b", "c", "a", "d"]);
    expect(sortVaultFiles(files, "oldest").map((f) => f.id)).toEqual(["a", "c", "b", "d"]);
  });

  it("sorts by amount with blank amounts last", () => {
    expect(sortVaultFiles(files, "amount").map((f) => f.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("does not mutate the input", () => {
    const before = files.map((f) => f.id);
    sortVaultFiles(files, "amount");
    expect(files.map((f) => f.id)).toEqual(before);
  });

  it("recognises sort ids", () => {
    expect(isVaultSort("newest")).toBe(true);
    expect(isVaultSort("size")).toBe(false);
  });
});

describe("summariseVaultFiles", () => {
  it("counts and totals each category", () => {
    const summary = summariseVaultFiles([
      ...files,
      { category: "business-expense", amount: 0.1 },
      { category: "business-expense", amount: 0.2 },
    ]);
    expect(summary.total).toBe(6);
    expect(summary.unclassified).toBe(1);
    expect(summary.categories["business-income"]).toEqual({ count: 1, amount: 2800 });
    expect(summary.categories["business-expense"]).toEqual({ count: 3, amount: 215.52 });
    expect(summary.categories.supporting).toEqual({ count: 0, amount: 0 });
  });
});

describe("vaultFileType", () => {
  it("detects PDFs and images from the MIME type or extension", () => {
    expect(vaultFileType({ mime_type: "application/pdf", original_filename: "a" })).toBe("pdf");
    expect(vaultFileType({ mime_type: "", original_filename: "a.PDF" })).toBe("pdf");
    expect(vaultFileType({ mime_type: "image/png", original_filename: "a" })).toBe("image");
    expect(vaultFileType({ mime_type: "", original_filename: "a.jpeg" })).toBe("image");
    expect(vaultFileType({ mime_type: "text/plain", original_filename: "a.txt" })).toBe("other");
  });
});
