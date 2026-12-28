import type { UsageProfileKind } from "@yisuan/tax";
import type { TaxLedgerKind, TaxTreatment } from "../taxStorage";
import type { StatementProof } from "./proof";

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

export type ProposalAction =
  | "post"
  | "link_invoice"
  | "link_ledger"
  | "ignore"
  | "needs_input";

export type ProposalOrigin = "rule" | "builtin" | "invoice" | "ledger" | "ai" | "user";

export type Confidence = "high" | "medium" | "low";

/** Evidence a posted line needs: a receipt/invoice, or the bank statement itself. */
export type EvidenceNeed = "required" | "statement";

export type Proposal = {
  action: ProposalAction;
  origin: ProposalOrigin;
  kind?: TaxLedgerKind;
  tax_treatment?: TaxTreatment;
  expense_head?: string;
  usage_profile_id?: string | null;
  usage_profile_kind?: UsageProfileKind | null;
  business_pct_override?: number | null;
  statement_description: string;
  /** Invoice or receipt the deposit pays (link_invoice). */
  document_id?: string;
  /** Other possible invoices when the match is not unique. */
  candidates?: string[];
  /** Existing ledger line the bank line duplicates (link_ledger). */
  ledger_line_id?: string;
  evidence: EvidenceNeed;
  confidence: Confidence;
  explanation: string;
  question?: string;
  /** What the owner told the AI about this line; sent again whenever the line is re-checked. */
  owner_answer?: string;
};

export type BankLineStatus = "pending" | "accepted" | "rejected" | "ignored";

export type BankStatementRecord = Omit<ParsedStatement, "lines"> & {
  id: string;
  vault_file_id: string | null;
  original_filename: string;
  parse_method: "parser" | "ai";
  proof: StatementProof;
  created_at: string;
};

export type BankLineRecord = ParsedBankLine & {
  id: string;
  statement_id: string;
  status: BankLineStatus;
  proposal: Proposal | null;
  ledger_line_id: string | null;
};

/** The parts of a proposal a remembered payee decision replays. */
export type RuleDecision = Pick<
  Proposal,
  | "kind"
  | "tax_treatment"
  | "expense_head"
  | "usage_profile_id"
  | "business_pct_override"
  | "evidence"
  | "statement_description"
>;

export type PayeeRule = {
  id: string;
  counterparty_key: string;
  direction: BankDirection;
  /** Optional upper-case text the bank details must contain, for payees whose purpose varies. */
  contains: string;
  decision: RuleDecision;
  created_at: string;
};

export type BankState = {
  statements: BankStatementRecord[];
  lines: BankLineRecord[];
  rules: PayeeRule[];
};
