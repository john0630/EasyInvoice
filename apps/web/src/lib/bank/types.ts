/** One positioned text run from a PDF page (PDF user space: y grows upwards). */
export type PdfTextItem = {
  page: number;
  x: number;
  y: number;
  width: number;
  str: string;
};

export type BankDirection = "in" | "out";

export type StatementFooter = {
  deposit_count: number;
  deposit_total: number;
  withdrawal_count: number;
  withdrawal_total: number;
};

export type ParsedBankLine = {
  /** Order within the statement, from 1. */
  seq: number;
  date: string;
  type_text: string;
  details: string[];
  direction: BankDirection;
  amount: number;
  /** Printed only on the last line of a day group. */
  balance: number | null;
  reference: string | null;
  counterparty: string | null;
};

export type ParsedStatement = {
  bank: string;
  account_name: string;
  account_number: string;
  currency: string;
  period_start: string;
  period_end: string;
  statement_date: string;
  opening_balance: number;
  closing_balance: number;
  footer: StatementFooter | null;
  lines: ParsedBankLine[];
};

export type ParseResult =
  | { ok: true; statement: ParsedStatement }
  | { ok: false; error: string };
