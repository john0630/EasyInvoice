import { afterEach, describe, expect, it, vi } from "vitest";
import {
  TAX_UPLOAD_API_MISSING,
  assertUploadAllowed,
  encodeTaxUploadFileNameHeader,
  fetchTaxUpload,
  moveTaxUpload,
  taxUploadBackend,
  taxUploadStoragePath,
  uploadTaxFile,
} from "./taxUploads";

describe("assertUploadAllowed", () => {
  it("accepts a pdf under 10 MB", () => {
    expect(() =>
      assertUploadAllowed({ name: "ea.pdf", type: "application/pdf", size: 1200 }),
    ).not.toThrow();
  });

  it("rejects empty files", () => {
    expect(() =>
      assertUploadAllowed({ name: "ea.pdf", type: "application/pdf", size: 0 }),
    ).toThrow(/empty/i);
  });

  it("rejects unsupported types", () => {
    expect(() =>
      assertUploadAllowed({ name: "notes.txt", type: "text/plain", size: 12 }),
    ).toThrow(/PDF, JPG, PNG, or WEBP/i);
  });

  it("rejects files over 10 MB", () => {
    expect(() =>
      assertUploadAllowed({
        name: "scan.pdf",
        type: "application/pdf",
        size: 10 * 1024 * 1024 + 1,
      }),
    ).toThrow(/10 MB/i);
  });
});

describe("encodeTaxUploadFileNameHeader", () => {
  it("percent-encodes unicode file names for HTTP headers", () => {
    expect(encodeTaxUploadFileNameHeader("收据 scan.pdf")).toBe(
      encodeURIComponent("收据 scan.pdf"),
    );
    expect(encodeTaxUploadFileNameHeader("收据 scan.pdf")).toMatch(/^[\x20-\x7E]+$/);
  });
});

describe("taxUploadBackend", () => {
  it("uses the Vite upload API when Supabase is not configured", () => {
    expect(taxUploadBackend(false)).toBe("local");
  });

  it("uses Supabase Storage when Supabase is configured", () => {
    expect(taxUploadBackend(true)).toBe("cloud");
  });
});

describe("taxUploadStoragePath", () => {
  it("builds the private bucket path from org, YA, category, id, and filename", () => {
    expect(
      taxUploadStoragePath({
        organizationId: "11111111-1111-4111-8111-111111111111",
        ya: "2026",
        category: "tax-relief",
        id: "file-1",
        filename: "receipt.pdf",
      }),
    ).toBe(
      "11111111-1111-4111-8111-111111111111/2026/tax-relief/file-1-receipt.pdf",
    );
  });
});

describe("tax upload API availability", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends unicode file names as encodeURIComponent in x-file-name", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(
        JSON.stringify({
          id: "file-1",
          relativePath: "data/tax-uploads/2026/supporting/file-1-receipt.pdf",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["%PDF-1.1"], "收据.pdf", { type: "application/pdf" });
    await uploadTaxFile(file, { ya: "2026" });

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("x-file-name")).toBe(encodeURIComponent("收据.pdf"));
  });

  it("maps a non-JSON 404 to the missing file API message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Not Found", { status: 404 })),
    );

    const file = new File(["%PDF-1.1"], "ea.pdf", { type: "application/pdf" });
    await expect(uploadTaxFile(file, { ya: "2026" })).rejects.toThrow(
      TAX_UPLOAD_API_MISSING,
    );
  });

  it("does not map a JSON 404 to the missing file API message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "Upload not found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    await expect(fetchTaxUpload("missing-id")).rejects.toThrow("Upload not found");
  });

  it("does not map a non-network fetch failure to the missing file API message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError('Invalid character in header content ["x-file-name"]');
      }),
    );

    const file = new File(["%PDF-1.1"], "ea.pdf", { type: "application/pdf" });
    await expect(uploadTaxFile(file, { ya: "2026" })).rejects.toThrow(
      /Invalid character in header content/,
    );
  });

  it("does not map a JSON 400 upload rejection to the missing file API message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "File is empty" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    const file = new File(["%PDF-1.1"], "ea.pdf", { type: "application/pdf" });
    await expect(uploadTaxFile(file, { ya: "2026" })).rejects.toThrow("File is empty");
  });

  it("moves an unclassified file into the supporting folder", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(
        JSON.stringify({
          id: "file-1",
          relativePath: "data/tax-uploads/2026/supporting/file-1-receipt.pdf",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await moveTaxUpload("file-1", { ya: "2026", category: "" });

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("x-category")).toBe("supporting");
  });
});
