import { isSupabaseConfigured, supabase } from "./supabase";
import {
  getTaxOrganizationId,
  loadTaxState,
  saveTaxVaultFile,
  type TaxVaultFile,
} from "./taxStorage";

export const TAX_UPLOAD_CATEGORIES = [
  "business-income",
  "business-expense",
  "tax-relief",
  "personal",
  "supporting",
] as const;

export type TaxUploadCategory = (typeof TAX_UPLOAD_CATEGORIES)[number];

export const TAX_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

export const TAX_UPLOAD_API_MISSING =
  "Uploads need pnpm dev local files or cloud storage";

export const TAX_UPLOAD_BUCKET = "tax-uploads";

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const EXT_TO_MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export type TaxUploadFileInfo = {
  name: string;
  type: string;
  size: number;
};

export type TaxUploadResult = {
  id: string;
  relativePath: string;
};

export type TaxUploadBackend = "local" | "cloud";

export function taxUploadBackend(
  configured: boolean,
  orgId?: string | null,
): TaxUploadBackend {
  if (!configured) return "local";
  if (orgId !== undefined && (!orgId || orgId === "local")) return "local";
  return "cloud";
}

export function taxUploadStoragePath(input: {
  organizationId: string;
  ya: string;
  category: string;
  id: string;
  filename: string;
}): string {
  return `${input.organizationId}/${input.ya}/${input.category}/${input.id}-${input.filename}`;
}

function usingCloudUploads(): boolean {
  return (
    taxUploadBackend(isSupabaseConfigured, getTaxOrganizationId() ?? "local") ===
    "cloud"
  );
}

function extensionOf(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx).toLowerCase() : "";
}

function safeUploadFileName(name: string): string {
  const base = name.replace(/^.*[\\/]/, "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim();
  return base || "upload";
}

function diskCategory(category: string | null | undefined): string {
  const value = category?.trim() ?? "";
  if (!value || value === "unclassified") return "supporting";
  return value;
}

export function resolveUploadMimeType(file: TaxUploadFileInfo): string {
  const type = file.type.trim().toLowerCase();
  if (type && type !== "application/octet-stream") return type;
  return EXT_TO_MIME[extensionOf(file.name)] ?? type;
}

export function assertUploadAllowed(file: TaxUploadFileInfo): void {
  if (file.size <= 0) {
    throw new Error("File is empty");
  }
  const mime = resolveUploadMimeType(file);
  if (!ALLOWED_MIME_TYPES.has(mime)) {
    throw new Error("Only PDF, JPG, PNG, or WEBP files are allowed");
  }
  if (file.size > TAX_UPLOAD_MAX_BYTES) {
    throw new Error("File must be 10 MB or smaller");
  }
}

export function encodeTaxUploadFileNameHeader(name: string): string {
  return encodeURIComponent(name);
}

function isHtmlResponse(res: Response): boolean {
  const contentType = res.headers.get("content-type") ?? "";
  return contentType.includes("text/html");
}

function isJsonResponse(res: Response): boolean {
  const contentType = res.headers.get("content-type") ?? "";
  return contentType.includes("application/json");
}

function isMissingFileApiResponse(res: Response): boolean {
  if (isHtmlResponse(res)) return true;
  return res.status === 404 && !isJsonResponse(res);
}

function isNetworkOrApiUnavailable(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === "AbortError") return false;
  const message = err.message;
  if (/invalid character in header/i.test(message)) return false;
  return /failed to fetch|fetch failed|networkerror|econnrefused|enotfound|load failed/i.test(
    message,
  );
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    if (body.error) return body.error;
  } catch {
    // ignore non-JSON error bodies
  }
  return fallback;
}

async function taxUploadFetch(
  input: string,
  init?: RequestInit,
): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch (err) {
    if (isNetworkOrApiUnavailable(err)) {
      throw new Error(TAX_UPLOAD_API_MISSING);
    }
    throw err;
  }
  if (isMissingFileApiResponse(res)) {
    throw new Error(TAX_UPLOAD_API_MISSING);
  }
  return res;
}

function requireCloudOrgId(): string {
  const orgId = getTaxOrganizationId();
  if (!orgId) {
    throw new Error(TAX_UPLOAD_API_MISSING);
  }
  return orgId;
}

function vaultStoragePath(id: string): string | null {
  return loadTaxState().vault.find((file) => file.id === id)?.storage_path ?? null;
}

const signedUrlCache = new Map<string, string>();

export async function refreshTaxUploadUrls(): Promise<void> {
  if (!usingCloudUploads()) return;
  signedUrlCache.clear();
  const files = loadTaxState().vault;
  await Promise.all(
    files.map(async (file) => {
      if (!file.storage_path) return;
      const { data, error } = await supabase.storage
        .from(TAX_UPLOAD_BUCKET)
        .createSignedUrl(file.storage_path, 60 * 60);
      if (!error && data?.signedUrl) {
        signedUrlCache.set(file.id, data.signedUrl);
      }
    }),
  );
}

async function uploadCloudTaxFile(
  file: File,
  options: { ya: string; category?: string | null },
): Promise<TaxUploadResult> {
  const organizationId = requireCloudOrgId();
  const id = crypto.randomUUID();
  const filename = safeUploadFileName(file.name);
  const category = diskCategory(options.category);
  const relativePath = taxUploadStoragePath({
    organizationId,
    ya: options.ya,
    category,
    id,
    filename,
  });
  const { error } = await supabase.storage.from(TAX_UPLOAD_BUCKET).upload(relativePath, file, {
    contentType: resolveUploadMimeType(file) || "application/octet-stream",
    upsert: false,
  });
  if (error) throw new Error(error.message);
  const { data } = await supabase.storage
    .from(TAX_UPLOAD_BUCKET)
    .createSignedUrl(relativePath, 60 * 60);
  if (data?.signedUrl) signedUrlCache.set(id, data.signedUrl);
  return { id, relativePath };
}

async function fetchCloudTaxUpload(id: string): Promise<Blob> {
  const path = vaultStoragePath(id);
  if (!path) throw new Error("Upload not found");
  const { data, error } = await supabase.storage.from(TAX_UPLOAD_BUCKET).download(path);
  if (error || !data) throw new Error("Upload not found");
  return data;
}

async function deleteCloudTaxUpload(id: string): Promise<void> {
  const path = vaultStoragePath(id);
  if (!path) throw new Error("Upload not found");
  const { error } = await supabase.storage.from(TAX_UPLOAD_BUCKET).remove([path]);
  if (error) throw new Error(error.message);
  signedUrlCache.delete(id);
}

async function moveCloudTaxUpload(
  id: string,
  options: { ya: string; category: string },
): Promise<TaxUploadResult> {
  const organizationId = requireCloudOrgId();
  const currentPath = vaultStoragePath(id);
  if (!currentPath) throw new Error("Upload not found");
  const file = loadTaxState().vault.find((item) => item.id === id);
  const filename = safeUploadFileName(file?.original_filename ?? "upload");
  const relativePath = taxUploadStoragePath({
    organizationId,
    ya: options.ya,
    category: diskCategory(options.category),
    id,
    filename,
  });
  if (relativePath !== currentPath) {
    const { error } = await supabase.storage
      .from(TAX_UPLOAD_BUCKET)
      .move(currentPath, relativePath);
    if (error) throw new Error(error.message);
  }
  const { data } = await supabase.storage
    .from(TAX_UPLOAD_BUCKET)
    .createSignedUrl(relativePath, 60 * 60);
  if (data?.signedUrl) signedUrlCache.set(id, data.signedUrl);
  return { id, relativePath };
}

export async function uploadTaxFile(
  file: File,
  options: { ya: string; category?: string | null },
): Promise<TaxUploadResult> {
  assertUploadAllowed(file);
  if (usingCloudUploads()) {
    return uploadCloudTaxFile(file, options);
  }
  const category = options.category?.trim() || "";
  const res = await taxUploadFetch("/api/tax-uploads", {
    method: "POST",
    headers: {
      "Content-Type": resolveUploadMimeType(file) || "application/octet-stream",
      "x-file-name": encodeTaxUploadFileNameHeader(file.name),
      "x-ya": options.ya,
      "x-category": category,
    },
    body: file,
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Upload failed (${res.status})`));
  }
  const body = (await res.json()) as TaxUploadResult;
  if (!body?.id || !body?.relativePath) {
    throw new Error("Invalid response from tax upload API");
  }
  return body;
}

export async function fetchTaxUpload(id: string): Promise<Blob> {
  if (usingCloudUploads()) {
    return fetchCloudTaxUpload(id);
  }
  const res = await taxUploadFetch(`/api/tax-uploads/${encodeURIComponent(id)}`);
  if (res.status === 404) {
    throw new Error("Upload not found");
  }
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Failed to fetch upload (${res.status})`));
  }
  return res.blob();
}

export async function deleteTaxUpload(id: string): Promise<void> {
  if (usingCloudUploads()) {
    return deleteCloudTaxUpload(id);
  }
  const res = await taxUploadFetch(`/api/tax-uploads/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (res.status === 404) {
    throw new Error("Upload not found");
  }
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Failed to delete upload (${res.status})`));
  }
}

export async function moveTaxUpload(
  id: string,
  options: { ya: string; category: string },
): Promise<TaxUploadResult> {
  if (usingCloudUploads()) {
    return moveCloudTaxUpload(id, options);
  }
  const res = await taxUploadFetch(`/api/tax-uploads/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: {
      "x-ya": options.ya,
      "x-category": diskCategory(options.category),
    },
  });
  if (res.status === 404) {
    throw new Error("Upload not found");
  }
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Failed to move upload (${res.status})`));
  }
  const body = (await res.json()) as TaxUploadResult;
  if (!body?.id || !body?.relativePath) {
    throw new Error("Invalid response from tax upload API");
  }
  return body;
}

export function taxUploadUrl(id: string): string {
  if (usingCloudUploads()) {
    return signedUrlCache.get(id) ?? "";
  }
  return `/api/tax-uploads/${encodeURIComponent(id)}`;
}

async function moveStoredTaxUpload(
  fromPath: string,
  toPath: string,
): Promise<void> {
  if (!fromPath || !toPath || fromPath === toPath) return;
  if (usingCloudUploads()) {
    const { error } = await supabase.storage
      .from(TAX_UPLOAD_BUCKET)
      .move(fromPath, toPath);
    if (error) throw new Error(error.message);
    return;
  }
}

export async function persistClassifiedTaxVaultFile(
  classified: TaxVaultFile,
  previous: TaxVaultFile,
): Promise<TaxUploadResult> {
  const moved = await moveTaxUpload(classified.id, {
    ya: String(classified.ya),
    category: classified.category,
  });
  try {
    await saveTaxVaultFile({
      ...classified,
      storage_path: moved.relativePath,
    });
    return moved;
  } catch (error) {
    try {
      if (usingCloudUploads()) {
        await moveStoredTaxUpload(moved.relativePath, previous.storage_path);
      } else {
        await moveTaxUpload(classified.id, {
          ya: String(previous.ya),
          category: diskCategory(previous.category),
        });
      }
    } catch {
      // Keep the original metadata error even if rollback fails.
    }
    throw error instanceof Error ? error : new Error(String(error));
  }
}

export async function persistUploadedTaxVaultFile(
  file: TaxVaultFile,
): Promise<void> {
  try {
    await saveTaxVaultFile(file);
  } catch (error) {
    try {
      if (usingCloudUploads() && file.storage_path) {
        await supabase.storage.from(TAX_UPLOAD_BUCKET).remove([file.storage_path]);
        signedUrlCache.delete(file.id);
      } else {
        await deleteTaxUpload(file.id);
      }
    } catch {
      // Keep the original metadata error even if rollback fails.
    }
    throw error instanceof Error ? error : new Error(String(error));
  }
}
