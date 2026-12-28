import type { ReceiptReading } from "./aiAccountant";
import type { MissingEvidenceItem } from "./evidence";
import { normaliseCounterparty } from "./payeeRules";

const MYR_TOLERANCE = 1;
const FOREIGN_TOLERANCE_PCT = 0.01;
const DAYS_BEFORE_BANK = 14;
const DAYS_AFTER_BANK = 3;

export type ReceiptCandidate = {
  item: MissingEvidenceItem;
  amountDiff: number;
  vendorScore: number;
};

function dayDiff(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);
}

/** Share of vendor words found in the bank payee (0–1). */
export function vendorSimilarity(vendor: string, counterparty: string | null): number {
  const vendorWords = normaliseCounterparty(vendor).split(" ").filter((word) => word.length > 1);
  const payee = normaliseCounterparty(counterparty).replace(/\s+/g, "");
  if (vendorWords.length === 0 || !payee) return 0;
  const found = vendorWords.filter((word) => payee.includes(word)).length;
  return found / vendorWords.length;
}

function amountFits(receipt: ReceiptReading, amount: number): boolean {
  const diff = Math.abs(receipt.total - amount);
  if (receipt.currency === "MYR") return diff <= MYR_TOLERANCE;
  return diff <= amount * FOREIGN_TOLERANCE_PCT;
}

function dateFits(receipt: ReceiptReading, bankDate: string): boolean {
  if (!receipt.date) return true;
  const days = dayDiff(bankDate, receipt.date);
  return days >= -DAYS_BEFORE_BANK && days <= DAYS_AFTER_BANK;
}

/**
 * Bank lines a receipt could support: amount within RM1 (1% for foreign
 * currency), dated up to 14 days before or 3 days after the payment, ranked
 * by vendor name similarity then amount difference.
 */
export function matchReceipt(
  receipt: ReceiptReading,
  items: MissingEvidenceItem[],
): ReceiptCandidate[] {
  return items
    .filter(
      (item) =>
        item.bankLine.direction === "out" &&
        amountFits(receipt, item.bankLine.amount) &&
        dateFits(receipt, item.bankLine.date),
    )
    .map((item) => ({
      item,
      amountDiff: Math.abs(receipt.total - item.bankLine.amount),
      vendorScore: vendorSimilarity(receipt.vendor, item.bankLine.counterparty),
    }))
    .sort((a, b) => b.vendorScore - a.vendorScore || a.amountDiff - b.amountDiff);
}
