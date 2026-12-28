import type { ParsedBankLine, PdfTextItem } from "../types";

export type TextRow = {
  page: number;
  y: number;
  items: PdfTextItem[];
  text: string;
};

const ROW_TOLERANCE = 1.5;
const MONEY = /^-?(\d{1,3}(,\d{3})*|\d+)?\.\d{2}$/;
const GENERIC_DETAILS = new Set([
  "QR PAYMENT",
  "FUND TRANSFER",
  "OUTWARD ACH",
  "INWARD ACH",
]);

export function isGenericDetail(value: string): boolean {
  return GENERIC_DETAILS.has(value.trim().toUpperCase());
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isMoney(value: string): boolean {
  return MONEY.test(value.trim());
}

export function parseMoney(value: string): number {
  const cleaned = value.trim().replace(/,/g, "");
  const parsed = Number(cleaned.startsWith(".") || cleaned.startsWith("-.") ? cleaned.replace(".", "0.") : cleaned);
  return Number.isFinite(parsed) ? round2(parsed) : 0;
}

/** dd-mm-yyyy or dd/mm/yyyy to yyyy-mm-dd. */
export function isoFromDmy(value: string): string {
  const [d, m, y] = value.split(/[-/]/);
  return `${y}-${m}-${d}`;
}

/** dd/mm/yy to yyyy-mm-dd (20yy). */
export function isoFromDmyShort(value: string): string {
  const [d, m, y] = value.split(/[-/]/);
  return `${y.length === 2 ? `20${y}` : y}-${m}-${d}`;
}

/** Groups items into visual rows: pages in order, top to bottom, left to right. */
export function groupRows(items: PdfTextItem[]): TextRow[] {
  const sorted = [...items].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  const rows: TextRow[] = [];
  for (const item of sorted) {
    const row = rows[rows.length - 1];
    if (row && row.page === item.page && Math.abs(row.y - item.y) <= ROW_TOLERANCE) {
      row.items.push(item);
    } else {
      rows.push({ page: item.page, y: item.y, items: [item], text: "" });
    }
  }
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    row.text = row.items.map((item) => item.str.trim()).join(" ");
  }
  return rows;
}

function counts(value: string): { letters: number; digits: number; lower: number } {
  return {
    letters: (value.match(/[A-Za-z]/g) ?? []).length,
    digits: (value.match(/\d/g) ?? []).length,
    lower: (value.match(/[a-z]/g) ?? []).length,
  };
}

export function isReferenceLike(value: string): boolean {
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9]+$/.test(trimmed) || trimmed.length < 10) return false;
  return counts(trimmed).digits >= 6;
}

export function pickReference(details: string[]): string | null {
  return details.find(isReferenceLike)?.trim() ?? null;
}

/** The payer or payee: the last upper-case name line that is not a reference or a generic label. */
export function pickCounterparty(details: string[]): string | null {
  const candidates = details.filter((detail) => {
    const trimmed = detail.trim();
    if (!trimmed || isReferenceLike(trimmed) || GENERIC_DETAILS.has(trimmed.toUpperCase())) {
      return false;
    }
    const { letters, digits, lower } = counts(trimmed);
    return letters >= 3 && letters > digits && lower === 0;
  });
  return candidates[candidates.length - 1]?.trim() ?? null;
}

const MAX_GROUP_SIZE = 16;

/**
 * Chooses deposit/withdrawal signs so every printed running balance is met.
 * Used when the statement's column positions cannot be read.
 */
export function resolveDirectionsByBalance(
  opening: number,
  lines: ParsedBankLine[],
): { ok: true } | { ok: false; error: string } {
  let previous = opening;
  let group: ParsedBankLine[] = [];
  for (const line of lines) {
    group.push(line);
    if (line.balance == null) continue;
    if (group.length > MAX_GROUP_SIZE) {
      return { ok: false, error: `Too many transactions on ${line.date} to work out deposits and withdrawals` };
    }
    const target = line.balance;
    const fits: number[] = [];
    for (let mask = 0; mask < 1 << group.length; mask += 1) {
      const total = group.reduce(
        (sum, entry, index) => sum + (mask & (1 << index) ? entry.amount : -entry.amount),
        previous,
      );
      if (Math.abs(total - target) < 0.005) fits.push(mask);
    }
    if (fits.length === 0) {
      return { ok: false, error: `Running balance does not add up on ${line.date}` };
    }
    if (fits.length > 1) {
      return { ok: false, error: `Cannot tell deposits from withdrawals on ${line.date}` };
    }
    group.forEach((entry, index) => {
      entry.direction = fits[0] & (1 << index) ? "in" : "out";
    });
    previous = target;
    group = [];
  }
  if (group.length > 0) {
    return { ok: false, error: "The last transactions have no printed balance" };
  }
  return { ok: true };
}
