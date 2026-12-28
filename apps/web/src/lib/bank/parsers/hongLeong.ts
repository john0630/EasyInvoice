import type {
  BankDirection,
  ParseResult,
  ParsedBankLine,
  PdfTextItem,
  StatementFooter,
} from "../types";
import {
  groupRows,
  isoFromDmy,
  isoFromDmyShort,
  parseMoney,
  isMoney,
  pickCounterparty,
  pickReference,
  resolveDirectionsByBalance,
  round2,
  type TextRow,
} from "./common";

const DATE = /^\d{2}-\d{2}-\d{4}$/;
const MAILING_MARKER = /^\d+_\d+ \d+$/;
const DATE_COLUMN_MAX_X = 100;
const DESCRIPTION_MAX_X = 330;

export function isHongLeong(items: PdfTextItem[]): boolean {
  return items.some((item) => /HONG LEONG/i.test(item.str));
}

type Columns = { deposit: number; withdrawal: number; balance: number };

function findColumns(items: PdfTextItem[]): Columns | null {
  const edge = (label: string) => {
    const item = items.find((entry) => entry.str.trim() === label);
    return item ? item.x + item.width : null;
  };
  const deposit = edge("Deposit");
  const withdrawal = edge("Withdrawal");
  const balance = edge("Balance");
  if (deposit == null || withdrawal == null || balance == null) return null;
  return { deposit, withdrawal, balance };
}

function columnOf(item: PdfTextItem, columns: Columns): keyof Columns {
  const right = item.x + item.width;
  const distances = (Object.keys(columns) as (keyof Columns)[]).map((key) => ({
    key,
    distance: Math.abs(columns[key] - right),
  }));
  distances.sort((a, b) => a.distance - b.distance);
  return distances[0].key;
}

function match(rows: TextRow[], pattern: RegExp): RegExpExecArray | null {
  for (const row of rows) {
    const found = pattern.exec(row.text);
    if (found) return found;
  }
  return null;
}

function accountName(items: PdfTextItem[]): string {
  const pageNo = items.find((item) => item.page === 1 && /^Page No/.test(item.str.trim()));
  if (!pageNo) return "";
  const candidates = items
    .filter(
      (item) =>
        item.page === 1 &&
        item.x < 300 &&
        item.y < pageNo.y + 1 &&
        item.y > pageNo.y - 20 &&
        item.str.trim() !== "DSC",
    )
    .sort((a, b) => b.y - a.y);
  return candidates[0]?.str.trim() ?? "";
}

type Draft = {
  date: string;
  type: string[];
  details: string[];
  amounts: PdfTextItem[];
};

function isColumnHeaderRow(row: TextRow): boolean {
  return row.items.some((item) => item.str.trim() === "Baki" || item.str.trim() === "Balance") &&
    row.items.some((item) => /Tarikh|Date/.test(item.str));
}

/** Rows between the page header (and column header, if repeated) and the footer. */
function transactionRows(rows: TextRow[]): { rows: TextRow[]; footerRows: TextRow[] } {
  const body: TextRow[] = [];
  const footerRows: TextRow[] = [];
  const pages = [...new Set(rows.map((row) => row.page))];
  let finished = false;
  for (const page of pages) {
    const pageRows = rows.filter((row) => row.page === page);
    let start = 0;
    const headerIndex = pageRows.map(isColumnHeaderRow).lastIndexOf(true);
    const telIndex = pageRows.findIndex((row) => /Tel No/.test(row.text));
    if (headerIndex >= 0) start = headerIndex + 1;
    else if (telIndex >= 0) start = telIndex + 1;
    for (const row of pageRows.slice(start)) {
      if (/Total Withdrawals|Total Deposits|Closing Balance/.test(row.text)) {
        footerRows.push(row);
        finished = true;
        continue;
      }
      if (/Important Notices/.test(row.text)) break;
      if (!finished) body.push(row);
    }
  }
  return { rows: body, footerRows };
}

function footerFrom(rows: TextRow[]): { footer: StatementFooter | null; closing: number | null } {
  const withdrawals = match(rows, /Total Withdrawals.*?:\s*(\d+)\s+(-?[\d,]*\.\d{2})/);
  const deposits = match(rows, /Total Deposits.*?:\s*(\d+)\s+(-?[\d,]*\.\d{2})/);
  const closing = match(rows, /Closing Balance.*?:\s*(-?[\d,]*\.\d{2})/);
  const footer =
    withdrawals && deposits
      ? {
          withdrawal_count: Number(withdrawals[1]),
          withdrawal_total: parseMoney(withdrawals[2]),
          deposit_count: Number(deposits[1]),
          deposit_total: parseMoney(deposits[2]),
        }
      : null;
  return { footer, closing: closing ? parseMoney(closing[1]) : null };
}

export function parseHongLeong(items: PdfTextItem[]): ParseResult {
  const cleaned = items.filter(
    (item) => item.str.trim() !== "" && !MAILING_MARKER.test(item.str.trim()),
  );
  const rows = groupRows(cleaned);
  const account = match(rows, /A\/C No\s*\/\s*No Akaun\s*:\s*([\d-]{6,})(?:\s+([A-Z]{3}))?/);
  const period = match(
    rows,
    /Statement Period\s*\/\s*:\s*(\d{2}\/\d{2}\/\d{2})\s*-\s*(\d{2}\/\d{2}\/\d{2})/,
  );
  if (!account) return { ok: false, error: "Account number not found" };
  if (!period) return { ok: false, error: "Statement period not found" };
  const statementDate = match(rows, /Date\s*\/\s*Tarikh\s*:\s*(\d{2}-\d{2}-\d{4})/);

  const columns = findColumns(cleaned);
  const { rows: body, footerRows } = transactionRows(rows);

  let opening: number | null = null;
  const drafts: Draft[] = [];
  for (const row of body) {
    if (/Balance from previous statement/.test(row.text)) {
      const amount = row.items.find((item) => isMoney(item.str));
      opening = amount ? parseMoney(amount.str) : 0;
      continue;
    }
    const first = row.items[0];
    const amounts = row.items.filter((item) => item.x > DESCRIPTION_MAX_X && isMoney(item.str));
    const words = row.items.filter((item) => !amounts.includes(item));
    if (first && first.x < DATE_COLUMN_MAX_X && DATE.test(first.str.trim())) {
      drafts.push({
        date: first.str.trim(),
        type: words.slice(1).map((item) => item.str.trim()),
        details: [],
        amounts,
      });
      continue;
    }
    const current = drafts[drafts.length - 1];
    if (!current) continue;
    current.amounts.push(...amounts);
    const text = words.map((item) => item.str.trim()).join(" ").trim();
    if (text) current.details.push(text);
  }
  if (opening == null) return { ok: false, error: "Opening balance not found" };

  const lines: ParsedBankLine[] = [];
  const unresolved: number[] = [];
  for (const [index, draft] of drafts.entries()) {
    let amount: number | null = null;
    let balance: number | null = null;
    let direction: BankDirection | null = null;
    if (columns) {
      for (const item of draft.amounts) {
        const column = columnOf(item, columns);
        if (column === "balance") balance = parseMoney(item.str);
        else {
          amount = parseMoney(item.str);
          direction = column === "deposit" ? "in" : "out";
        }
      }
    } else {
      amount = draft.amounts[0] ? parseMoney(draft.amounts[0].str) : null;
      balance = draft.amounts[1] ? parseMoney(draft.amounts[1].str) : null;
    }
    if (amount == null) {
      return { ok: false, error: `No amount found for the ${draft.date} transaction` };
    }
    if (direction == null) unresolved.push(index);
    lines.push({
      seq: index + 1,
      date: isoFromDmy(draft.date),
      type_text: draft.type.join(" "),
      details: draft.details,
      direction: direction ?? "out",
      amount,
      balance,
      reference: pickReference(draft.details),
      counterparty: pickCounterparty(draft.details),
    });
  }
  if (unresolved.length > 0) {
    const resolved = resolveDirectionsByBalance(opening, lines);
    if (!resolved.ok) return { ok: false, error: resolved.error };
  }

  const { footer, closing } = footerFrom(footerRows);
  const computedClosing = round2(
    lines.reduce((sum, line) => sum + (line.direction === "in" ? line.amount : -line.amount), opening),
  );
  return {
    ok: true,
    statement: {
      bank: "hong_leong",
      account_name: accountName(cleaned),
      account_number: account[1],
      currency: account[2] ?? "MYR",
      period_start: isoFromDmyShort(period[1]),
      period_end: isoFromDmyShort(period[2]),
      statement_date: statementDate ? isoFromDmy(statementDate[1]) : isoFromDmyShort(period[2]),
      opening_balance: opening,
      closing_balance: closing ?? computedClosing,
      footer,
      lines,
    },
  };
}
