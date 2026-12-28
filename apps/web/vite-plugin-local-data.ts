import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Connect, Plugin, ViteDevServer } from "vite";
import {
  emptySnapshot,
  isValidSnapshot,
  normalizeSnapshot,
  type LocalDataSnapshot,
} from "./src/lib/localDataTypes";
import {
  countLocalAttachmentFiles,
  packLocalDataBackup,
  restoreLocalDataBackup,
} from "./localBackupFiles";

const LOCAL_BACKUP_MAX_BYTES = 512 * 1024 * 1024;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../data");

const FILES = {
  documents: "documents.json",
  businesses: "businesses.json",
  buyers: "buyers.json",
  lineItems: "line-items.json",
  notes: "notes.json",
  selfBilled: "self-billed.json",
  suppliers: "suppliers.json",
  settings: "settings.json",
  taxProfile: "tax-profile.json",
  taxYears: "tax-years.json",
  taxLedger: "tax-ledger.json",
  taxVault: "tax-vault.json",
  taxBooks: "tax-books.json",
  taxAssets: "tax-assets.json",
  taxUsageProfiles: "tax-usage-profiles.json",
  taxBankStatements: "tax-bank-statements.json",
  taxBankLines: "tax-bank-lines.json",
  taxPayeeRules: "tax-payee-rules.json",
  meta: "meta.json",
} as const;

const BANK_SNAPSHOT_KEYS = ["taxBankStatements", "taxBankLines", "taxPayeeRules"] as const;

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJsonFile(fileName: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const filePath = path.join(DATA_DIR, fileName);
  if (!fs.existsSync(filePath)) {
    return { ok: true, value: undefined };
  }
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    if (raw.trim() === "") return { ok: true, value: undefined };
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Failed to read ${fileName}: ${message}` };
  }
}

function atomicWriteJson(fileName: string, value: unknown) {
  ensureDataDir();
  const filePath = path.join(DATA_DIR, fileName);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  fs.renameSync(tmpPath, filePath);
}

function loadSnapshot():
  | { ok: true; snapshot: LocalDataSnapshot }
  | { ok: false; error: string } {
  const documents = readJsonFile(FILES.documents);
  if (!documents.ok) return documents;
  const businesses = readJsonFile(FILES.businesses);
  if (!businesses.ok) return businesses;
  const buyers = readJsonFile(FILES.buyers);
  if (!buyers.ok) return buyers;
  const lineItems = readJsonFile(FILES.lineItems);
  if (!lineItems.ok) return lineItems;
  const notes = readJsonFile(FILES.notes);
  if (!notes.ok) return notes;
  const selfBilled = readJsonFile(FILES.selfBilled);
  if (!selfBilled.ok) return selfBilled;
  const suppliers = readJsonFile(FILES.suppliers);
  if (!suppliers.ok) return suppliers;
  const settings = readJsonFile(FILES.settings);
  if (!settings.ok) return settings;
  const taxProfile = readJsonFile(FILES.taxProfile);
  if (!taxProfile.ok) return taxProfile;
  const taxYears = readJsonFile(FILES.taxYears);
  if (!taxYears.ok) return taxYears;
  const taxLedger = readJsonFile(FILES.taxLedger);
  if (!taxLedger.ok) return taxLedger;
  const taxVault = readJsonFile(FILES.taxVault);
  if (!taxVault.ok) return taxVault;
  const taxBooks = readJsonFile(FILES.taxBooks);
  if (!taxBooks.ok) return taxBooks;
  const taxAssets = readJsonFile(FILES.taxAssets);
  if (!taxAssets.ok) return taxAssets;
  const taxUsageProfiles = readJsonFile(FILES.taxUsageProfiles);
  if (!taxUsageProfiles.ok) return taxUsageProfiles;
  const bankArrays: Partial<Record<(typeof BANK_SNAPSHOT_KEYS)[number], unknown[]>> = {};
  for (const key of BANK_SNAPSHOT_KEYS) {
    const loaded = readJsonFile(FILES[key]);
    if (!loaded.ok) return loaded;
    bankArrays[key] = Array.isArray(loaded.value) ? loaded.value : [];
  }
  const meta = readJsonFile(FILES.meta);
  if (!meta.ok) return meta;

  const base = emptySnapshot();
  const metaValue =
    meta.value && typeof meta.value === "object"
      ? (meta.value as LocalDataSnapshot["meta"])
      : base.meta;

  const snapshot: LocalDataSnapshot = {
    documents: Array.isArray(documents.value) ? documents.value : [],
    businesses: Array.isArray(businesses.value) ? businesses.value : [],
    buyers: Array.isArray(buyers.value) ? buyers.value : [],
    lineItems: Array.isArray(lineItems.value) ? lineItems.value : [],
    notes: Array.isArray(notes.value) ? notes.value : [],
    selfBilled: Array.isArray(selfBilled.value) ? selfBilled.value : [],
    suppliers: Array.isArray(suppliers.value) ? suppliers.value : [],
    settings:
      settings.value && typeof settings.value === "object"
        ? settings.value
        : null,
    taxProfile:
      taxProfile.value && typeof taxProfile.value === "object"
        ? taxProfile.value
        : null,
    taxYears: Array.isArray(taxYears.value) ? taxYears.value : [],
    taxLedger: Array.isArray(taxLedger.value) ? taxLedger.value : [],
    taxVault: Array.isArray(taxVault.value) ? taxVault.value : [],
    taxBooks: Array.isArray(taxBooks.value) ? taxBooks.value : [],
    taxAssets: Array.isArray(taxAssets.value) ? taxAssets.value : [],
    taxUsageProfiles: Array.isArray(taxUsageProfiles.value)
      ? taxUsageProfiles.value
      : [],
    taxBankStatements: bankArrays.taxBankStatements ?? [],
    taxBankLines: bankArrays.taxBankLines ?? [],
    taxPayeeRules: bankArrays.taxPayeeRules ?? [],
    activeBusinessId:
      typeof metaValue.activeBusinessId === "string"
        ? metaValue.activeBusinessId
        : null,
    meta: {
      activeBusinessId:
        typeof metaValue.activeBusinessId === "string"
          ? metaValue.activeBusinessId
          : null,
      localStorageImported: Boolean(metaValue.localStorageImported),
      updatedAt:
        typeof metaValue.updatedAt === "string"
          ? metaValue.updatedAt
          : base.meta.updatedAt,
    },
  };

  return { ok: true, snapshot };
}

function saveSnapshot(snapshot: LocalDataSnapshot) {
  const normalized = normalizeSnapshot(snapshot);
  atomicWriteJson(FILES.documents, normalized.documents);
  atomicWriteJson(FILES.businesses, normalized.businesses);
  atomicWriteJson(FILES.buyers, normalized.buyers);
  atomicWriteJson(FILES.lineItems, normalized.lineItems);
  atomicWriteJson(FILES.notes, normalized.notes);
  atomicWriteJson(FILES.selfBilled, normalized.selfBilled);
  atomicWriteJson(FILES.suppliers, normalized.suppliers);
  atomicWriteJson(FILES.settings, normalized.settings);
  atomicWriteJson(FILES.taxProfile, normalized.taxProfile);
  atomicWriteJson(FILES.taxYears, normalized.taxYears);
  atomicWriteJson(FILES.taxLedger, normalized.taxLedger);
  atomicWriteJson(FILES.taxVault, normalized.taxVault);
  atomicWriteJson(FILES.taxBooks, normalized.taxBooks);
  atomicWriteJson(FILES.taxAssets, normalized.taxAssets);
  atomicWriteJson(FILES.taxUsageProfiles, normalized.taxUsageProfiles);
  for (const key of BANK_SNAPSHOT_KEYS) atomicWriteJson(FILES[key], normalized[key]);
  atomicWriteJson(FILES.meta, normalized.meta);
  return normalized;
}

function readRequestBody(req: Connect.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function readRequestBuffer(req: Connect.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function readRequestBufferLimited(
  req: Connect.IncomingMessage,
  maxBytes: number,
): Promise<Buffer | { tooLarge: true }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let tooLarge = false;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) {
        resolve({ tooLarge: true });
        return;
      }
      resolve(Buffer.concat(chunks));
    });
    req.on("error", reject);
  });
}

const TAX_UPLOAD_ROOT = path.join(DATA_DIR, "tax-uploads");
const TAX_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
const TAX_UPLOAD_CATEGORIES = new Set([
  "business-income",
  "business-expense",
  "tax-relief",
  "personal",
  "supporting",
]);
const TAX_UPLOAD_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const TAX_UPLOAD_EXT_MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};
const TAX_UPLOAD_MIME_EXT: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

function headerValue(
  req: Connect.IncomingMessage,
  name: string,
): string {
  const raw = req.headers[name];
  if (Array.isArray(raw)) return raw[0]?.trim() ?? "";
  return typeof raw === "string" ? raw.trim() : "";
}

function decodeFileNameHeader(value: string): string {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function contentDisposition(fileName: string): string {
  const asciiFallback =
    fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") || "download";
  return `inline; filename="${asciiFallback}"; filename*=UTF-8''${encodeRfc5987(fileName)}`;
}

function safeYa(ya: string): string | null {
  return /^\d{4}$/.test(ya) ? ya : null;
}

function diskCategory(category: string): string | null {
  const value = category.trim();
  if (!value || value === "unclassified") return "supporting";
  return TAX_UPLOAD_CATEGORIES.has(value) ? value : null;
}

function safeFilename(name: string): string {
  const base = path.basename(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim();
  return base || "upload";
}

function safeUploadId(id: string): string | null {
  return /^[A-Za-z0-9_-]+$/.test(id) ? id : null;
}

function extensionOf(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx).toLowerCase() : "";
}

function resolveMimeType(fileName: string, mimeType: string): string {
  const type = mimeType.trim().toLowerCase().split(";")[0]?.trim() ?? "";
  if (type && type !== "application/octet-stream") return type;
  return TAX_UPLOAD_EXT_MIME[extensionOf(fileName)] ?? type;
}

function assertServerUploadAllowed(file: {
  name: string;
  type: string;
  size: number;
}): string | null {
  if (file.size <= 0) return "File is empty";
  const mime = resolveMimeType(file.name, file.type);
  if (!TAX_UPLOAD_MIME_TYPES.has(mime)) {
    return "Only PDF, JPG, PNG, or WEBP files are allowed";
  }
  if (file.size > TAX_UPLOAD_MAX_BYTES) {
    return "File must be 10 MB or smaller";
  }
  return null;
}

function relativeUploadPath(ya: string, category: string, id: string, fileName: string) {
  return path.posix.join("data", "tax-uploads", ya, category, `${id}-${fileName}`);
}

function absoluteUploadPath(ya: string, category: string, id: string, fileName: string) {
  return path.join(TAX_UPLOAD_ROOT, ya, category, `${id}-${fileName}`);
}

function findUploadById(
  id: string,
): { absPath: string; relativePath: string; ya: string; category: string; fileName: string } | null {
  if (!fs.existsSync(TAX_UPLOAD_ROOT)) return null;
  const prefix = `${id}-`;

  function walk(
    dir: string,
  ): { absPath: string; relativePath: string; ya: string; category: string; fileName: string } | null {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const found = walk(full);
        if (found) return found;
        continue;
      }
      if (!entry.isFile() || !entry.name.startsWith(prefix)) continue;
      const relFromRoot = path.relative(TAX_UPLOAD_ROOT, full);
      const parts = relFromRoot.split(path.sep);
      if (parts.length !== 3) continue;
      const [ya, category, storedName] = parts;
      return {
        absPath: full,
        relativePath: relativeUploadPath(ya, category, id, storedName.slice(prefix.length)),
        ya,
        category,
        fileName: storedName.slice(prefix.length),
      };
    }
    return null;
  }

  return walk(TAX_UPLOAD_ROOT);
}

function mimeFromStoredFile(fileName: string): string {
  return TAX_UPLOAD_EXT_MIME[extensionOf(fileName)] ?? "application/octet-stream";
}

type ParsedUpload = {
  fileName: string;
  mimeType: string;
  data: Buffer;
  ya: string;
  category: string;
};

function parseMultipartUpload(
  buffer: Buffer,
  contentType: string,
): ParsedUpload | { error: string } {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  const boundary = (boundaryMatch?.[1] ?? boundaryMatch?.[2] ?? "").trim();
  if (!boundary) return { error: "Missing multipart boundary" };

  const delimiter = Buffer.from(`--${boundary}`);
  const parts: Buffer[] = [];
  let start = buffer.indexOf(delimiter);
  if (start < 0) return { error: "Invalid multipart body" };

  while (start >= 0) {
    const next = buffer.indexOf(delimiter, start + delimiter.length);
    if (next < 0) break;
    let part = buffer.subarray(start + delimiter.length, next);
    if (part.subarray(0, 2).toString("utf8") === "\r\n") part = part.subarray(2);
    if (part.subarray(part.length - 2).toString("utf8") === "\r\n") {
      part = part.subarray(0, part.length - 2);
    }
    if (part.length > 0 && part.toString("utf8") !== "--") parts.push(part);
    start = next;
  }

  let fileName = "";
  let mimeType = "";
  let data: Buffer | null = null;
  let ya = "";
  let category = "";

  for (const part of parts) {
    const headerEnd = part.indexOf("\r\n\r\n");
    if (headerEnd < 0) continue;
    const headers = part.subarray(0, headerEnd).toString("utf8");
    const body = part.subarray(headerEnd + 4);
    const disposition = /content-disposition:\s*form-data;([^\r\n]+)/i.exec(headers)?.[1] ?? "";
    const name = /name="([^"]+)"/i.exec(disposition)?.[1] ?? "";
    const filename = /filename="([^"]*)"/i.exec(disposition)?.[1] ?? "";
    const partType = /content-type:\s*([^\r\n]+)/i.exec(headers)?.[1]?.trim() ?? "";

    if (filename || name === "file") {
      fileName = filename || fileName;
      mimeType = partType || mimeType;
      data = body;
      continue;
    }
    const value = body.toString("utf8");
    if (name === "ya") ya = value.trim();
    if (name === "category") category = value.trim();
    if (name === "fileName" || name === "filename") fileName = value.trim() || fileName;
  }

  if (!data) return { error: "Missing file in multipart body" };
  return { fileName, mimeType, data, ya, category };
}

async function parseUploadRequest(
  req: Connect.IncomingMessage,
): Promise<ParsedUpload | { error: string }> {
  const contentType = headerValue(req, "content-type");
  const buffer = await readRequestBuffer(req);
  if (buffer.length > TAX_UPLOAD_MAX_BYTES + 64 * 1024) {
    return { error: "File must be 10 MB or smaller" };
  }

  if (contentType.toLowerCase().includes("multipart/form-data")) {
    const parsed = parseMultipartUpload(buffer, contentType);
    if ("error" in parsed) return parsed;
    return {
      fileName:
        decodeFileNameHeader(headerValue(req, "x-file-name")) || parsed.fileName,
      mimeType: parsed.mimeType || "application/octet-stream",
      data: parsed.data,
      ya: headerValue(req, "x-ya") || parsed.ya,
      category: headerValue(req, "x-category") || parsed.category,
    };
  }

  return {
    fileName: decodeFileNameHeader(headerValue(req, "x-file-name")),
    mimeType: contentType,
    data: buffer,
    ya: headerValue(req, "x-ya"),
    category: headerValue(req, "x-category"),
  };
}

function taxUploadsMiddleware(): Connect.NextHandleFunction {
  return async (req, res, next) => {
    const url = req.url?.split("?")[0] ?? "";
    const itemMatch = /^\/api\/tax-uploads\/([^/]+)$/.exec(url);
    const isCollection = url === "/api/tax-uploads";
    if (!isCollection && !itemMatch) {
      next();
      return;
    }

    try {
      if (isCollection && req.method === "POST") {
        const parsed = await parseUploadRequest(req);
        if ("error" in parsed) {
          sendJson(res, 400, { error: parsed.error });
          return;
        }
        const fileName = safeFilename(parsed.fileName);
        if (!parsed.fileName) {
          sendJson(res, 400, { error: "Missing file name" });
          return;
        }
        const ya = safeYa(parsed.ya);
        if (!ya) {
          sendJson(res, 400, { error: "Invalid YA" });
          return;
        }
        const category = diskCategory(parsed.category);
        if (!category) {
          sendJson(res, 400, { error: "Invalid category" });
          return;
        }
        const mimeType = resolveMimeType(fileName, parsed.mimeType);
        const rejection = assertServerUploadAllowed({
          name: fileName,
          type: mimeType,
          size: parsed.data.length,
        });
        if (rejection) {
          sendJson(res, 400, { error: rejection });
          return;
        }

        const id = crypto.randomUUID();
        const storedName = extensionOf(fileName)
          ? fileName
          : `${fileName}${TAX_UPLOAD_MIME_EXT[mimeType] ?? ""}`;
        const absPath = absoluteUploadPath(ya, category, id, storedName);
        fs.mkdirSync(path.dirname(absPath), { recursive: true });
        fs.writeFileSync(absPath, parsed.data);
        sendJson(res, 200, {
          id,
          relativePath: relativeUploadPath(ya, category, id, storedName),
        });
        return;
      }

      if (itemMatch) {
        const id = safeUploadId(decodeURIComponent(itemMatch[1] ?? ""));
        if (!id) {
          sendJson(res, 400, { error: "Invalid upload id" });
          return;
        }
        const found = findUploadById(id);
        if (!found) {
          sendJson(res, 404, { error: "Upload not found" });
          return;
        }

        if (req.method === "GET") {
          const mime = mimeFromStoredFile(found.fileName);
          res.statusCode = 200;
          res.setHeader("Content-Type", mime);
          res.setHeader("Content-Disposition", contentDisposition(found.fileName));
          fs.createReadStream(found.absPath).pipe(res);
          return;
        }

        if (req.method === "DELETE") {
          fs.unlinkSync(found.absPath);
          sendJson(res, 200, { ok: true });
          return;
        }

        if (req.method === "PATCH") {
          const ya = safeYa(headerValue(req, "x-ya") || found.ya);
          if (!ya) {
            sendJson(res, 400, { error: "Invalid YA" });
            return;
          }
          const category = headerValue(req, "x-category");
          if (!TAX_UPLOAD_CATEGORIES.has(category)) {
            sendJson(res, 400, { error: "Invalid category" });
            return;
          }
          const dest = absoluteUploadPath(ya, category, id, found.fileName);
          if (path.resolve(dest) !== path.resolve(found.absPath)) {
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.renameSync(found.absPath, dest);
          }
          sendJson(res, 200, {
            id,
            relativePath: relativeUploadPath(ya, category, id, found.fileName),
          });
          return;
        }

        res.statusCode = 405;
        res.setHeader("Allow", "GET, PATCH, DELETE");
        res.end("Method Not Allowed");
        return;
      }

      res.statusCode = 405;
      res.setHeader("Allow", "POST");
      res.end("Method Not Allowed");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sendJson(res, 500, { error: `Failed to handle tax upload: ${message}` });
    }
  };
}

function sendJson(
  res: Connect.ServerResponse,
  status: number,
  body: unknown,
) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

function localBackupMiddleware(): Connect.NextHandleFunction {
  return async (req, res, next) => {
    const url = req.url?.split("?")[0] ?? "";
    if (
      url !== "/api/local-backup" &&
      url !== "/api/local-restore" &&
      url !== "/api/local-backup-summary"
    ) {
      next();
      return;
    }

    try {
      if (url === "/api/local-backup-summary") {
        if (req.method !== "GET") {
          res.statusCode = 405;
          res.setHeader("Allow", "GET");
          res.end("Method Not Allowed");
          return;
        }
        sendJson(res, 200, {
          attachmentCount: countLocalAttachmentFiles(DATA_DIR),
        });
        return;
      }

      if (url === "/api/local-backup") {
        if (req.method !== "GET") {
          res.statusCode = 405;
          res.setHeader("Allow", "GET");
          res.end("Method Not Allowed");
          return;
        }
        const packed = await packLocalDataBackup(DATA_DIR);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/zip");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${packed.filename}"`,
        );
        res.end(packed.buffer);
        return;
      }

      if (req.method !== "POST") {
        res.statusCode = 405;
        res.setHeader("Allow", "POST");
        res.end("Method Not Allowed");
        return;
      }

      const body = await readRequestBufferLimited(req, LOCAL_BACKUP_MAX_BYTES);
      if ("tooLarge" in body) {
        sendJson(res, 413, { error: "Backup zip must be 512 MB or smaller" });
        return;
      }
      if (body.length === 0) {
        sendJson(res, 400, { error: "Not a YiSuan backup" });
        return;
      }
      await restoreLocalDataBackup(DATA_DIR, body);
      sendJson(res, 200, { ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = /YiSuan backup|unsafe path|PDF, JPG, PNG, or WEBP|invalid|valid local snapshot/i.test(
        message,
      )
        ? 400
        : 500;
      sendJson(res, status, { error: message });
    }
  };
}

function localDataMiddleware(): Connect.NextHandleFunction {
  return async (req, res, next) => {
    const url = req.url?.split("?")[0];
    if (url !== "/api/local-data") {
      next();
      return;
    }

    if (req.method === "GET") {
      const loaded = loadSnapshot();
      if (!loaded.ok) {
        sendJson(res, 500, { error: loaded.error });
        return;
      }
      sendJson(res, 200, loaded.snapshot);
      return;
    }

    if (req.method === "PUT") {
      try {
        const raw = await readRequestBody(req);
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw) as unknown;
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        if (!isValidSnapshot(parsed)) {
          sendJson(res, 400, { error: "Invalid snapshot shape" });
          return;
        }
        const saved = saveSnapshot(parsed);
        sendJson(res, 200, saved);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        sendJson(res, 500, { error: `Failed to write local data: ${message}` });
      }
      return;
    }

    res.statusCode = 405;
    res.setHeader("Allow", "GET, PUT");
    res.end("Method Not Allowed");
  };
}

export function localDataPlugin(): Plugin {
  return {
    name: "yisuan-local-data",
    configureServer(server: ViteDevServer) {
      ensureDataDir();
      fs.mkdirSync(TAX_UPLOAD_ROOT, { recursive: true });
      server.middlewares.use(localDataMiddleware());
      server.middlewares.use(localBackupMiddleware());
      server.middlewares.use(taxUploadsMiddleware());
    },
  };
}
