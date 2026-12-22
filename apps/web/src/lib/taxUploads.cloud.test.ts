import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  uploadCalls: [] as string[],
  removeCalls: [] as string[][],
  moveCalls: [] as Array<{ from: string; to: string }>,
  vaultRows: [] as unknown[],
}));

vi.mock("./supabase", () => ({
  isSupabaseConfigured: true,
  supabase: {
    storage: {
      from: () => ({
        upload: async (path: string) => {
          mock.uploadCalls.push(path);
          return { error: null };
        },
        createSignedUrl: async () => ({
          data: { signedUrl: "https://example.test/signed" },
          error: null,
        }),
        remove: async (paths: string[]) => {
          mock.removeCalls.push(paths);
          return { error: null };
        },
        download: async () => ({ data: new Blob(["pdf"]), error: null }),
        move: async (from: string, to: string) => {
          mock.moveCalls.push({ from, to });
          return { error: null };
        },
      }),
    },
    auth: {
      getUser: async () => ({ data: { user: { id: "user-1" } } }),
    },
    from: () => ({
      upsert: async () => ({ error: { message: "metadata failed" } }),
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
          then: (
            resolve: (value: { data: unknown[]; error: null }) => unknown,
          ) => Promise.resolve({ data: mock.vaultRows, error: null }).then(resolve),
        }),
      }),
    }),
  },
}));

import { hydrateTaxCloudState, setTaxOrganizationId } from "./taxStorage";
import {
  persistClassifiedTaxVaultFile,
  persistUploadedTaxVaultFile,
  taxUploadBackend,
  uploadTaxFile,
} from "./taxUploads";

describe("cloud tax uploads", () => {
  beforeEach(() => {
    mock.uploadCalls = [];
    mock.removeCalls = [];
    mock.moveCalls = [];
    mock.vaultRows = [];
    setTaxOrganizationId(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("uses the Vite upload API when the organisation id is local", async () => {
    expect(taxUploadBackend(true, "local")).toBe("local");
    setTaxOrganizationId("local");
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: "file-1",
          relativePath: "data/tax-uploads/2026/supporting/file-1-ea.pdf",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["%PDF-1.1"], "ea.pdf", { type: "application/pdf" });
    const result = await uploadTaxFile(file, { ya: "2026" });

    expect(result.id).toBe("file-1");
    expect(fetchMock).toHaveBeenCalled();
    expect(mock.uploadCalls).toHaveLength(0);
  });

  it("rolls back the Storage object when vault metadata save fails", async () => {
    setTaxOrganizationId("11111111-1111-4111-8111-111111111111");
    await expect(
      persistUploadedTaxVaultFile({
        id: "file-1",
        ya: 2026,
        original_filename: "ea.pdf",
        mime_type: "application/pdf",
        category: "",
        relief_type: null,
        date: null,
        amount: null,
        description: "",
        storage_path:
          "11111111-1111-4111-8111-111111111111/2026/supporting/file-1-ea.pdf",
      }),
    ).rejects.toThrow(/metadata failed/);
    expect(mock.removeCalls[0]).toEqual([
      "11111111-1111-4111-8111-111111111111/2026/supporting/file-1-ea.pdf",
    ]);
  });

  it("moves the classified file back when metadata save fails", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const previousPath = `${orgId}/2026/supporting/file-1-ea.pdf`;
    mock.vaultRows = [
      {
        organization_id: orgId,
        id: "file-1",
        ya: 2026,
        original_filename: "ea.pdf",
        mime_type: "application/pdf",
        category: "",
        relief_type: null,
        date: null,
        amount: null,
        description: "",
        storage_path: previousPath,
      },
    ];
    await hydrateTaxCloudState(orgId);

    await expect(
      persistClassifiedTaxVaultFile(
        {
          id: "file-1",
          ya: 2026,
          original_filename: "ea.pdf",
          mime_type: "application/pdf",
          category: "tax-relief",
          relief_type: "lifestyle",
          date: "2026-12-22",
          amount: 200,
          description: "Lifestyle books receipt",
          storage_path: previousPath,
        },
        {
          id: "file-1",
          ya: 2026,
          original_filename: "ea.pdf",
          mime_type: "application/pdf",
          category: "",
          relief_type: null,
          date: null,
          amount: null,
          description: "",
          storage_path: previousPath,
        },
      ),
    ).rejects.toThrow(/metadata failed/);

    expect(mock.moveCalls).toEqual([
      {
        from: previousPath,
        to: `${orgId}/2026/tax-relief/file-1-ea.pdf`,
      },
      {
        from: `${orgId}/2026/tax-relief/file-1-ea.pdf`,
        to: previousPath,
      },
    ]);
  });
});
