import type { TaxVaultFile } from "../taxStorage";
import type { TaxUploadResult } from "../taxUploads";
import { extractStatementWithAi } from "./aiAccountant";
import { parseStatementItems } from "./parsers";
import { extractPdfTextItems, itemsToPageText, type PdfjsLike } from "./pdfText";
import { proveStatement, type StatementProof } from "./proof";
import type {
  BankLineRecord,
  BankStatementRecord,
  ParsedStatement,
} from "./types";

export type ReadStatementResult =
  | {
      ok: true;
      statement: ParsedStatement;
      method: "parser" | "ai";
      proof: StatementProof;
    }
  | { ok: false; error: string };

export type ReadStatementDeps = {
  pdfjs: PdfjsLike;
  apiKey: string;
  fetchImpl?: typeof fetch;
};

/**
 * Reads a statement PDF with the bank parser and proves it. When the parser
 * cannot read it or the balances do not prove, the AI transcribes the text and
 * the better result is kept; an unproven result is still returned so the user
 * can see what is wrong.
 */
export async function readStatementPdf(
  data: Uint8Array,
  deps: ReadStatementDeps,
): Promise<ReadStatementResult> {
  const items = await extractPdfTextItems(data, deps.pdfjs);
  const parsed = parseStatementItems(items);
  const parserProof = parsed.ok ? proveStatement(parsed.statement) : null;
  if (parsed.ok && parserProof?.ok) {
    return { ok: true, statement: parsed.statement, method: "parser", proof: parserProof };
  }

  const pageText = itemsToPageText(items)
    .map((text, index) => `--- Page ${index + 1} ---\n${text}`)
    .join("\n\n");
  if (deps.apiKey.trim() && pageText.trim()) {
    const extracted = await extractStatementWithAi({
      apiKey: deps.apiKey,
      pageText,
      fetchImpl: deps.fetchImpl,
    });
    if (extracted.ok) {
      const aiProof = proveStatement(extracted.statement);
      if (aiProof.ok || !parsed.ok) {
        return { ok: true, statement: extracted.statement, method: "ai", proof: aiProof };
      }
    } else if (!parsed.ok) {
      return { ok: false, error: `${parsed.error}. AI reading also failed: ${extracted.error}` };
    }
  }

  if (parsed.ok && parserProof) {
    return { ok: true, statement: parsed.statement, method: "parser", proof: parserProof };
  }
  return {
    ok: false,
    error: deps.apiKey.trim()
      ? parsed.ok
        ? "The statement could not be read"
        : parsed.error
      : `${parsed.ok ? "The statement could not be read" : parsed.error}. Enter an OpenAI API key to let the AI read it.`,
  };
}

/** An already imported statement for the same account and period. */
export function findDuplicateStatement(
  statement: Pick<ParsedStatement, "account_number" | "period_start" | "period_end">,
  existing: BankStatementRecord[],
): BankStatementRecord | null {
  return (
    existing.find(
      (item) =>
        item.account_number === statement.account_number &&
        item.period_start === statement.period_start &&
        item.period_end === statement.period_end,
    ) ?? null
  );
}

export function bankLineId(statementId: string, seq: number): string {
  return `${statementId}-${seq}`;
}

export type BuildRecordsInput = {
  id: string;
  statement: ParsedStatement;
  method: "parser" | "ai";
  proof: StatementProof;
  vaultFileId: string | null;
  filename: string;
  now?: Date;
  /** Lines of the statement being replaced; review decisions carry over when the line is unchanged. */
  previousLines?: BankLineRecord[];
};

export function buildStatementRecords(input: BuildRecordsInput): {
  record: BankStatementRecord;
  lines: BankLineRecord[];
} {
  const { lines: parsedLines, ...header } = input.statement;
  const record: BankStatementRecord = {
    ...header,
    id: input.id,
    vault_file_id: input.vaultFileId,
    original_filename: input.filename,
    parse_method: input.method,
    proof: input.proof,
    created_at: (input.now ?? new Date()).toISOString(),
  };
  const previous = new Map((input.previousLines ?? []).map((line) => [line.id, line]));
  const lines = parsedLines.map((parsed): BankLineRecord => {
    const id = bankLineId(input.id, parsed.seq);
    const old = previous.get(id);
    const unchanged =
      old &&
      old.date === parsed.date &&
      old.direction === parsed.direction &&
      Math.abs(old.amount - parsed.amount) < 0.005;
    return {
      ...parsed,
      id,
      statement_id: input.id,
      status: unchanged ? old.status : "pending",
      proposal: unchanged ? old.proposal : null,
      ledger_line_id: unchanged ? old.ledger_line_id : null,
    };
  });
  return { record, lines };
}

export type ImportFileDeps = ReadStatementDeps & {
  upload: (file: File, options: { ya: string; category: string }) => Promise<TaxUploadResult>;
  saveVaultFile: (file: TaxVaultFile) => Promise<void>;
  saveStatement: (record: BankStatementRecord) => Promise<void>;
  saveLines: (lines: BankLineRecord[]) => Promise<void>;
  deleteStatement: (id: string) => Promise<void>;
  newId: () => string;
  now?: Date;
};

export type ImportFileResult =
  | { status: "imported"; record: BankStatementRecord; lines: BankLineRecord[] }
  | { status: "duplicate"; existing: BankStatementRecord }
  | { status: "error"; error: string };

export const STATEMENT_VAULT_CATEGORY = "supporting";

/**
 * Reads, proves and stores one statement PDF. A statement for an already
 * imported period is reported as a duplicate unless `replace` is set; a
 * replacement keeps the statement id so posted lines keep their links.
 */
export async function importStatementFile(
  file: File,
  existing: { statements: BankStatementRecord[]; lines: BankLineRecord[] },
  deps: ImportFileDeps,
  options: { replace?: boolean } = {},
): Promise<ImportFileResult> {
  const read = await readStatementPdf(new Uint8Array(await file.arrayBuffer()), deps);
  if (!read.ok) return { status: "error", error: read.error };

  const duplicate = findDuplicateStatement(read.statement, existing.statements);
  if (duplicate && !options.replace) return { status: "duplicate", existing: duplicate };

  const id = duplicate?.id ?? deps.newId();
  const previousLines = duplicate
    ? existing.lines.filter((line) => line.statement_id === duplicate.id)
    : [];
  const built = buildStatementRecords({
    id,
    statement: read.statement,
    method: read.method,
    proof: read.proof,
    vaultFileId: null,
    filename: file.name,
    now: deps.now,
    previousLines,
  });
  const orphaned = orphanedPostedLines(previousLines, built.lines);
  if (orphaned.length > 0) {
    return {
      status: "error",
      error: `${orphaned.length} posted line(s) differ in the new file. Undo those postings before replacing the statement.`,
    };
  }
  const record = { ...built.record, vault_file_id: await storeStatementPdf(file, read.statement, deps) };
  const lines = built.lines;
  if (duplicate) await deps.deleteStatement(duplicate.id);
  await deps.saveStatement(record);
  await deps.saveLines(lines);
  return { status: "imported", record, lines };
}

async function storeStatementPdf(
  file: File,
  statement: ParsedStatement,
  deps: ImportFileDeps,
): Promise<string> {
  const ya = statement.period_end.slice(0, 4);
  const uploaded = await deps.upload(file, { ya, category: STATEMENT_VAULT_CATEGORY });
  await deps.saveVaultFile({
    id: uploaded.id,
    ya: Number(ya),
    original_filename: file.name,
    mime_type: "application/pdf",
    category: STATEMENT_VAULT_CATEGORY,
    relief_type: null,
    date: statement.statement_date || statement.period_end,
    amount: null,
    description: `Bank statement ${statement.period_start} to ${statement.period_end}`,
    storage_path: uploaded.relativePath,
  });
  return uploaded.id;
}

/** Old lines that are posted but have no unchanged counterpart in the new reading. */
export function orphanedPostedLines(
  previousLines: BankLineRecord[],
  newLines: BankLineRecord[],
): BankLineRecord[] {
  const kept = new Set(newLines.filter((line) => line.ledger_line_id).map((line) => line.id));
  return previousLines.filter((line) => line.ledger_line_id && !kept.has(line.id));
}
