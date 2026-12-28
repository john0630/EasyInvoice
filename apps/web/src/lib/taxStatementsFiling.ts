import { getActiveBusinessId, listBusinesses } from "./localCatalog";
import { isSupabaseConfigured, type DbDocument } from "./supabase";
import { DEFAULT_YA } from "./taxProfileDefaults";
import {
  reviewStatements,
  statementBusinessId,
  type ReviewBusiness,
  type ReviewDocument,
  type SubmissionReview,
} from "./taxStatementReview";
import {
  buildStatementsPage,
  type StatementSelfBilledSource,
  type StatementsPageModel,
} from "./taxStatements";
import type { TaxState } from "./taxStorage";

export type StatementsFiling = {
  model: StatementsPageModel;
  review: SubmissionReview;
};

export function toReviewDocument(doc: DbDocument & { business_id?: string | null }): ReviewDocument {
  return {
    id: doc.id,
    kind: doc.kind,
    number: doc.number,
    issue_date: doc.issue_date,
    grand_total: Number(doc.grand_total),
    amount_paid: doc.amount_paid == null ? null : Number(doc.amount_paid),
    business_id: doc.business_id ?? null,
  };
}

/** Saved businesses with their ownership flag; cloud mode keeps no ownership flags, so every document counts. */
export function currentReviewBusinesses(): { businesses: ReviewBusiness[]; activeBusinessId: string | null } {
  if (isSupabaseConfigured) return { businesses: [], activeBusinessId: null };
  return {
    businesses: listBusinesses().map((b) => ({ id: b.id, name: b.name, owned_by_me: b.owned_by_me })),
    activeBusinessId: getActiveBusinessId(),
  };
}

export function buildStatementsFiling(input: {
  state: TaxState;
  /** Null when the saved invoices could not be loaded. */
  docs: ReviewDocument[] | null;
  selfBilledInvoices: StatementSelfBilledSource[];
  businesses: ReviewBusiness[];
  activeBusinessId: string | null;
  /** Year-end balance from an imported bank statement, used when none was entered. */
  statementBankBalance?: (ya: number) => number | null;
}): StatementsFiling {
  const state: TaxState = input.statementBankBalance
    ? {
        ...input.state,
        books: input.state.books.map((books) =>
          books.closing_bank_balance == null
            ? { ...books, closing_bank_balance: input.statementBankBalance!(books.ya) }
            : books,
        ),
      }
    : input.state;
  const businessId = statementBusinessId({
    docs: input.docs ?? [],
    ledger: state.ledger,
    businesses: input.businesses,
    ya: DEFAULT_YA,
    activeBusinessId: input.activeBusinessId,
  });
  const business = input.businesses.find((b) => b.id === businessId) ?? null;
  const model = buildStatementsPage(state, {
    selfBilledInvoices: input.selfBilledInvoices,
    business: business ? { name: business.name } : null,
  });
  const books = state.books.find((item) => item.ya === model.ya);
  const review = reviewStatements({
    ya: model.ya,
    ledger: state.ledger,
    vault: state.vault,
    docs: input.docs,
    businesses: input.businesses,
    statementBusinessId: businessId,
    bankBalance: books?.closing_bank_balance,
    closingCash: model.statements?.balance_sheet.cash ?? null,
    readiness: model.readiness,
    findings: model.missedClaimFindings,
    complianceNotes: model.pack?.complianceNotes ?? [],
  });
  return { model, review };
}
