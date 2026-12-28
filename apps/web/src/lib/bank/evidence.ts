import type { TaxLedgerLine } from "../taxStorage";
import { round2 } from "./parsers/common";
import type { BankLineRecord } from "./types";

export type MissingEvidenceItem = {
  bankLine: BankLineRecord;
  ledgerLine: TaxLedgerLine;
};

export type MissingEvidenceSummary = {
  count: number;
  total: number;
};

/** Posted bank lines that need a receipt or invoice and have none, largest first. */
export function missingEvidenceItems(
  lines: BankLineRecord[],
  ledger: TaxLedgerLine[],
): MissingEvidenceItem[] {
  const byId = new Map(ledger.map((line) => [line.id, line]));
  const items: MissingEvidenceItem[] = [];
  for (const bankLine of lines) {
    if (bankLine.status !== "accepted" || !bankLine.ledger_line_id) continue;
    if (bankLine.proposal?.evidence === "statement") continue;
    const ledgerLine = byId.get(bankLine.ledger_line_id);
    if (!ledgerLine || ledgerLine.vault_file_id) continue;
    items.push({ bankLine, ledgerLine });
  }
  return items.sort((a, b) => b.bankLine.amount - a.bankLine.amount);
}

export function summariseMissingEvidence(items: MissingEvidenceItem[]): MissingEvidenceSummary {
  return {
    count: items.length,
    total: round2(items.reduce((sum, item) => sum + item.bankLine.amount, 0)),
  };
}
