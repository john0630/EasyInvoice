import {
  YA2026_CAPITAL_ALLOWANCE,
  YA2026_RELIEF_CAPS,
  type MissedClaimFinding,
  type MissedClaimTarget,
  type PackReadinessResult,
} from "@yisuan/tax";
import { importAmount } from "./taxImport";
import { RELIEF_SPEND_FIELDS } from "./taxProfileDefaults";
import type { TaxLedgerLine, TaxVaultFile } from "./taxStorage";

export type ReviewSeverity = "blocking" | "warning";

export type ReviewLink = { to: string; label: string };

export type ReviewItem = {
  id: string;
  severity: ReviewSeverity;
  message: string;
  fix: string;
  link: ReviewLink | null;
};

export type SubmissionReview = {
  ready: boolean;
  blocking: ReviewItem[];
  warnings: ReviewItem[];
};

export type ReviewDocument = {
  id: string;
  kind: string;
  number: string;
  issue_date: string;
  grand_total: number;
  amount_paid: number | null;
  business_id?: string | null;
};

export type ReviewBusiness = {
  id: string;
  name: string;
  owned_by_me: boolean;
};

const INCOME_KINDS = new Set(["invoice", "receipt"]);
/** The EA form is the evidence for these reliefs. */
const EA_BACKED_RELIEFS = new Set(["epf", "socso_eis"]);
const EQUIPMENT_PATTERN =
  /\b(hard\s?disk|hdd|external\s+(?:drive|ssd)|mouse|monitor|printer|scanner|camera|tablet|ipad|router|projector|laptop|notebook|desktop|computer|smartphone|phone)\b/i;
const PART_PATTERN =
  /\b(casings?|cases?|covers?|lcd|screens?|panels?|batter(?:y|ies)|hinges?|bezels?|cables?|chargers?|adapters?|parts?|replacement|keyboard)\b/i;
const MISSED_TARGET_HREF: Record<MissedClaimTarget, ReviewLink> = {
  assets: { to: "/tax/assets", label: "Open the asset register" },
  usage_profiles: { to: "/tax/assets?tab=profiles", label: "Open usage profiles" },
  ledger: { to: "/tax/ledger", label: "Open the ledger" },
  wizard: { to: "/tax/wizard", label: "Open the tax wizard" },
};
const READINESS_FIX: Record<string, { fix: string; link: ReviewLink }> = {
  "Ledger lines missing receipts": {
    fix: "Attach a receipt, invoice, or statement to each income, expense, and relief line. The MyTax pack evidence index lists the lines without one.",
    link: { to: "/tax/pack", label: "Open the evidence index" },
  },
  "Unclassified vault files": {
    fix: "Give each uploaded file a category so it lands in the right part of the pack.",
    link: { to: "/tax/vault", label: "Open the vault" },
  },
  "Balance sheet does not balance": {
    fix: "Check the opening and closing balances in the business step of the tax wizard.",
    link: { to: "/tax/wizard", label: "Open the tax wizard" },
  },
  "Unused relief room": {
    fix: "Not a problem on its own. Check that no relief you are entitled to has been left out.",
    link: { to: "/tax/wizard", label: "Open the tax wizard" },
  },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function rm(amount: number): string {
  return `RM${amount.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function inYa(date: string, ya: number): boolean {
  return Number(date.slice(0, 4)) === ya;
}

function ownedIds(businesses: ReviewBusiness[]): Set<string> {
  return new Set(businesses.filter((b) => b.owned_by_me).map((b) => b.id));
}

function isOwned(doc: ReviewDocument, businesses: ReviewBusiness[]): boolean {
  if (!doc.business_id) return true;
  const business = businesses.find((b) => b.id === doc.business_id);
  return business ? business.owned_by_me : true;
}

function yaIncomeDocs(docs: ReviewDocument[], businesses: ReviewBusiness[], ya: number): ReviewDocument[] {
  return docs.filter(
    (doc) => INCOME_KINDS.has(doc.kind) && inYa(doc.issue_date, ya) && isOwned(doc, businesses),
  );
}

function businessName(businesses: ReviewBusiness[], id: string | null | undefined): string {
  return businesses.find((b) => b.id === id)?.name ?? "Your business";
}

function sumDocs(docs: ReviewDocument[]): number {
  return round2(docs.reduce((sum, doc) => sum + importAmount(doc), 0));
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The business these statements are for: the owned business with the most YA income already in the ledger. */
export function statementBusinessId(input: {
  docs: ReviewDocument[];
  ledger: Pick<TaxLedgerLine, "source_document_id">[];
  businesses: ReviewBusiness[];
  ya: number;
  activeBusinessId: string | null;
}): string | null {
  const imported = new Set(input.ledger.map((line) => line.source_document_id).filter(Boolean));
  const owned = ownedIds(input.businesses);
  const counts = new Map<string, number>();
  for (const doc of yaIncomeDocs(input.docs, input.businesses, input.ya)) {
    if (!doc.business_id || !owned.has(doc.business_id) || !imported.has(doc.id)) continue;
    counts.set(doc.business_id, (counts.get(doc.business_id) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return best?.[0] ?? input.activeBusinessId;
}

export function incomeCompletenessItems(input: {
  docs: ReviewDocument[];
  ledger: Pick<TaxLedgerLine, "source_document_id">[];
  businesses: ReviewBusiness[];
  ya: number;
  statementBusinessId: string | null;
}): ReviewItem[] {
  const imported = new Set(input.ledger.map((line) => line.source_document_id).filter(Boolean));
  const byBusiness = new Map<string, ReviewDocument[]>();
  for (const doc of yaIncomeDocs(input.docs, input.businesses, input.ya)) {
    const key = doc.business_id ?? input.statementBusinessId ?? "";
    byBusiness.set(key, [...(byBusiness.get(key) ?? []), doc]);
  }
  const items: ReviewItem[] = [];
  for (const [businessId, docs] of byBusiness) {
    const isStatementBusiness = !businessId || businessId === input.statementBusinessId;
    const name = businessName(input.businesses, businessId);
    if (isStatementBusiness) {
      const missing = docs.filter((doc) => !imported.has(doc.id));
      if (missing.length === 0) continue;
      items.push({
        id: `unimported_income:${businessId}`,
        severity: "blocking",
        message: `${name} issued ${plural(missing.length, "invoice or receipt", "invoices or receipts")} dated ${input.ya} totalling ${rm(sumDocs(missing))} that ${missing.length === 1 ? "is" : "are"} not in the books: ${missing.map((doc) => doc.number).join(", ")}.`,
        fix: "Import them as business income on the ledger page. If one was cancelled, delete or void it in Documents so it no longer counts.",
        link: { to: "/tax/ledger", label: "Open the ledger" },
      });
      continue;
    }
    const outside = docs.filter((doc) => !imported.has(doc.id));
    if (outside.length === 0) continue;
    items.push({
      id: `other_business_income:${businessId}`,
      severity: "blocking",
      message: `${name} is marked as your business and issued ${plural(outside.length, "invoice or receipt", "invoices or receipts")} dated ${input.ya} totalling ${rm(sumDocs(outside))}. These statements cover one business, so this income is not declared.`,
      fix: `If ${name} belongs to someone else, mark it "For someone else" in Settings → Businesses. If it is yours, Form B needs its own accounts and adjusted income for it as a separate business; unused capital allowance from one business cannot be used against another.`,
      link: { to: "/settings?tab=businesses", label: "Manage businesses" },
    });
  }
  return items;
}

export function bankReconciliationItems(input: {
  bankBalance: number | null | undefined;
  closingCash: number;
}): ReviewItem[] {
  const link = { to: "/tax/wizard", label: "Open the tax wizard" };
  if (input.bankBalance == null) {
    return [
      {
        id: "bank_not_reconciled",
        severity: "warning",
        message: `Cash at bank of ${rm(input.closingCash)} has not been checked against the 31 December bank statement.`,
        fix: "Enter the closing balance from the December bank statement in the business step of the tax wizard.",
        link,
      },
    ];
  }
  const difference = round2(input.bankBalance - input.closingCash);
  if (Math.abs(difference) < 0.005) return [];
  return [
    {
      id: "bank_difference",
      severity: "blocking",
      message: `Cash at bank per the books is ${rm(input.closingCash)}, but the bank statement shows ${rm(input.bankBalance)}. The difference of ${rm(Math.abs(difference))} means income or costs are missing, or were paid from a personal account.`,
      fix: "Tick every bank statement line against the ledger. Costs paid personally go through capital introduced, and money taken out goes to drawings.",
      link,
    },
  ];
}

export function reliefEvidenceItems(input: {
  ledger: TaxLedgerLine[];
  vault: TaxVaultFile[];
  ya: number;
}): ReviewItem[] {
  const lines = input.ledger.filter(
    (line) => line.ya === input.ya && line.kind === "relief" && line.relief_type,
  );
  const linkedFiles = new Set(lines.map((line) => line.vault_file_id).filter(Boolean));
  const types = [...new Set(lines.map((line) => line.relief_type as string))];
  const items: ReviewItem[] = [];
  for (const type of types) {
    if (EA_BACKED_RELIEFS.has(type)) continue;
    const typeLines = lines.filter((line) => line.relief_type === type);
    const spend = round2(typeLines.reduce((sum, line) => sum + line.amount, 0));
    const cap = (YA2026_RELIEF_CAPS as Record<string, number>)[type];
    const claimed = cap == null ? spend : Math.min(spend, cap);
    const fromLines = typeLines
      .filter((line) => line.vault_file_id)
      .reduce((sum, line) => sum + line.amount, 0);
    const fromFiles = input.vault
      .filter(
        (file) =>
          file.ya === input.ya &&
          file.category === "tax-relief" &&
          file.relief_type === type &&
          !linkedFiles.has(file.id),
      )
      .reduce((sum, file) => sum + (file.amount ?? 0), 0);
    const evidence = round2(fromLines + fromFiles);
    if (claimed - evidence < 0.005) continue;
    const label = RELIEF_SPEND_FIELDS.find((field) => field.key === type)?.label ?? type.replaceAll("_", " ");
    items.push({
      id: `relief_evidence:${type}`,
      severity: "warning",
      message: `${label} relief of ${rm(claimed)} is claimed, but receipts on file cover ${rm(evidence)}.`,
      fix: "Upload the receipts to the vault as tax relief evidence, or lower the claim to what you can show. LHDN can ask for them for seven years.",
      link: { to: "/tax/vault", label: "Open the vault" },
    });
  }
  return items;
}

export function equipmentExpenseItems(input: { ledger: TaxLedgerLine[]; ya: number }): ReviewItem[] {
  const limit = YA2026_CAPITAL_ALLOWANCE.small_value_asset_limit;
  return input.ledger
    .filter((line) => {
      if (line.ya !== input.ya || line.kind !== "business_expense" || line.asset_id) return false;
      if (line.amount > limit) return false;
      const description = line.statement_description?.trim() || line.description;
      return EQUIPMENT_PATTERN.test(description) && !PART_PATTERN.test(description);
    })
    .map((line) => {
      const description = line.statement_description?.trim() || line.description;
      return {
        id: `equipment_expensed:${line.id}`,
        severity: "warning" as const,
        message: `"${description}" (${rm(line.amount)}) looks like equipment, but it is claimed as a running expense.`,
        fix: "Equipment is capital expenditure. Change the line to Capital purchase and add it to the asset register; items of RM2,000 or less get a 100% small value asset allowance. Capital allowance cannot create a business loss, so expensing it can overstate a loss against your salary.",
        link: { to: `/tax/ledger#ledger-line-${line.id}`, label: "Open the ledger line" },
      };
    });
}

export function duplicateNumberItems(input: {
  docs: ReviewDocument[];
  businesses: ReviewBusiness[];
  ya: number;
}): ReviewItem[] {
  const groups = new Map<string, ReviewDocument[]>();
  for (const doc of input.docs) {
    if (!inYa(doc.issue_date, input.ya) || doc.kind === "proforma") continue;
    if (!isOwned(doc, input.businesses)) continue;
    const key = `${doc.business_id ?? ""}:${doc.kind}:${doc.number}`;
    groups.set(key, [...(groups.get(key) ?? []), doc]);
  }
  const items: ReviewItem[] = [];
  for (const [key, docs] of groups) {
    if (docs.length < 2) continue;
    const name = businessName(input.businesses, docs[0].business_id);
    items.push({
      id: `duplicate_number:${key}`,
      severity: "warning",
      message: `${name} used ${docs[0].number} on ${docs.length} documents (${docs.map((doc) => doc.issue_date).join(", ")}).`,
      fix: "Each invoice number should be used once. Renumber or void the duplicate and keep a note of why, so the sequence can be explained if audited.",
      link: { to: "/documents", label: "Open documents" },
    });
  }
  return items;
}

export function readinessItems(input: {
  readiness: PackReadinessResult;
  findings: MissedClaimFinding[];
}): ReviewItem[] {
  const findingMessages = new Set(input.findings.map((finding) => finding.message));
  const fromReadiness = (message: string, severity: ReviewSeverity): ReviewItem => {
    const known = READINESS_FIX[message];
    return {
      id: `readiness:${message}`,
      severity,
      message,
      fix: known?.fix ?? "Complete this in the tax wizard.",
      link: known?.link ?? { to: "/tax/wizard", label: "Open the tax wizard" },
    };
  };
  return [
    ...input.readiness.missing
      .filter((message) => !findingMessages.has(message))
      .map((message) => fromReadiness(message, "blocking")),
    ...input.readiness.warnings
      .filter((message) => !findingMessages.has(message))
      .map((message) => fromReadiness(message, "warning")),
    ...input.findings.map((finding) => ({
      id: finding.id,
      severity: finding.severity,
      message: finding.message,
      fix: finding.fix,
      link: MISSED_TARGET_HREF[finding.target],
    })),
  ];
}

export function noteItems(notes: string[]): ReviewItem[] {
  return notes.map((note) => ({
    id: `note:${note}`,
    severity: "warning",
    message: note,
    fix: "Review before filing.",
    link: null,
  }));
}

/** All pre-submission checks. `closingCash` is null when there are no business statements (Form BE). */
export function reviewStatements(input: {
  ya: number;
  ledger: TaxLedgerLine[];
  vault: TaxVaultFile[];
  /** Null when the saved invoices could not be loaded. */
  docs: ReviewDocument[] | null;
  businesses: ReviewBusiness[];
  statementBusinessId: string | null;
  bankBalance: number | null | undefined;
  closingCash: number | null;
  readiness: PackReadinessResult;
  findings: MissedClaimFinding[];
  complianceNotes: string[];
}): SubmissionReview {
  const hasBusiness = input.closingCash != null;
  const groups: ReviewItem[][] = [];
  if (hasBusiness && input.docs == null) {
    groups.push([
      {
        id: "documents_unavailable",
        severity: "blocking",
        message: "Saved invoices and receipts could not be loaded, so the books could not be checked for missing income.",
        fix: "Reload the page. If it keeps failing, check the connection and try again.",
        link: null,
      },
    ]);
  }
  if (hasBusiness && input.docs) {
    groups.push(
      incomeCompletenessItems({
        docs: input.docs,
        ledger: input.ledger,
        businesses: input.businesses,
        ya: input.ya,
        statementBusinessId: input.statementBusinessId,
      }),
    );
  }
  if (hasBusiness) {
    groups.push(bankReconciliationItems({ bankBalance: input.bankBalance, closingCash: input.closingCash! }));
  }
  groups.push(readinessItems({ readiness: input.readiness, findings: input.findings }));
  groups.push(reliefEvidenceItems({ ledger: input.ledger, vault: input.vault, ya: input.ya }));
  if (hasBusiness) {
    groups.push(equipmentExpenseItems({ ledger: input.ledger, ya: input.ya }));
  }
  if (input.docs) {
    groups.push(duplicateNumberItems({ docs: input.docs, businesses: input.businesses, ya: input.ya }));
  }
  groups.push(noteItems(input.complianceNotes));
  return buildSubmissionReview(groups);
}

export function buildSubmissionReview(groups: ReviewItem[][]): SubmissionReview {
  const seen = new Set<string>();
  const items: ReviewItem[] = [];
  for (const item of groups.flat()) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  const blocking = items.filter((item) => item.severity === "blocking");
  const warnings = items.filter((item) => item.severity === "warning");
  return { ready: blocking.length === 0, blocking, warnings };
}
