import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractPdfTextItems, type PdfjsLike } from "./src/lib/bank/pdfText";
import { parseStatementItems } from "./src/lib/bank/parsers";
import { continuityIssues, proveStatement } from "./src/lib/bank/proof";

/**
 * Opt-in check against real statements kept outside the repository:
 * BANK_SAMPLES_DIR=C:\path\to\statements pnpm --filter @yisuan/web exec vitest run bankSamples
 */
const dir = process.env.BANK_SAMPLES_DIR;

describe.skipIf(!dir)("real bank statements", () => {
  it("parses and proves every PDF in BANK_SAMPLES_DIR", async () => {
    const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as PdfjsLike;
    const files = fs.readdirSync(dir!).filter((name) => name.toLowerCase().endsWith(".pdf"));
    expect(files.length).toBeGreaterThan(0);
    const parsed = [];
    for (const file of files) {
      const items = await extractPdfTextItems(
        new Uint8Array(fs.readFileSync(path.join(dir!, file))),
        pdfjs,
      );
      const result = parseStatementItems(items);
      if (!result.ok) throw new Error(`${file}: ${result.error}`);
      const proof = proveStatement(result.statement);
      expect(proof.issues, file).toEqual([]);
      parsed.push({ id: file, ...result.statement });
    }
    expect(continuityIssues(parsed).filter((issue) => issue.kind === "balance")).toEqual([]);
  });
});
