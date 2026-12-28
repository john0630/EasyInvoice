import type { ParseResult, PdfTextItem } from "../types";
import { isHongLeong, parseHongLeong } from "./hongLeong";

type BankParser = {
  bank: string;
  detect: (items: PdfTextItem[]) => boolean;
  parse: (items: PdfTextItem[]) => ParseResult;
};

const PARSERS: BankParser[] = [
  { bank: "hong_leong", detect: isHongLeong, parse: parseHongLeong },
];

export const UNKNOWN_BANK = "This bank's statement layout is not recognised";

export function parseStatementItems(items: PdfTextItem[]): ParseResult {
  if (items.length === 0) {
    return { ok: false, error: "The PDF has no text layer" };
  }
  const parser = PARSERS.find((entry) => entry.detect(items));
  if (!parser) return { ok: false, error: UNKNOWN_BANK };
  return parser.parse(items);
}
