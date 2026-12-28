import type { TaxLedgerLine } from "../../taxStorage";
import type { BankLineRecord, ParsedBankLine } from "../types";

export function bankLine(overrides: Partial<ParsedBankLine> = {}): ParsedBankLine {
  return {
    seq: 1,
    date: "2026-10-10",
    type_text: "DuitNow QR",
    details: ["QR Payment", "SAMPLE SUPPLIER", "20261010HLBBMYKL040OQR12345678"],
    direction: "out",
    amount: 100,
    balance: null,
    reference: "20261010HLBBMYKL040OQR12345678",
    counterparty: "SAMPLE SUPPLIER",
    ...overrides,
  };
}

export function bankLineRecord(
  id: string,
  overrides: Partial<BankLineRecord> = {},
): BankLineRecord {
  return {
    ...bankLine(),
    id,
    statement_id: "stmt-1",
    status: "pending",
    proposal: null,
    ledger_line_id: null,
    ...overrides,
  };
}

export function ledgerLine(overrides: Partial<TaxLedgerLine> = {}): TaxLedgerLine {
  return {
    id: "ledger-1",
    ya: 2026,
    date: "2026-10-09",
    description: "Printer paper",
    amount: 100,
    kind: "business_expense",
    tax_treatment: "taxable",
    source: "manual",
    vault_file_id: null,
    source_document_id: null,
    expense_head: "office_expenses",
    ...overrides,
  } as TaxLedgerLine;
}
