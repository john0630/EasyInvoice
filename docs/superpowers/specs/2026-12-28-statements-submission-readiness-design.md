# Form B statements: submission readiness and filing set

## Problem

The statements page (`/tax/statements`) renders correct arithmetic from the tax
ledger, but it has no submission gate. An audit of YA 2026 found:

- RM6,468 of invoices issued by a second owned business (Nyvotic Digital) were
  never imported, and nothing warned about it.
- The existing readiness and missed-claim checks (used by the MyTax pack) are not
  shown on the statements page or in its PDF, and the PDF never says "draft".
- No check for relief claims without evidence, an unreconciled bank balance,
  small equipment expensed instead of capitalised, or duplicate invoice numbers.
- The PDF lacks a cover page, notes to the accounts, and a proprietor's
  declaration. The header shows the taxpayer only, not the trading name.
- The business-use schedule mentions hire purchase interest for cash purchases.

## Decisions

- Multi-business handling: **detect and block**. Statements cover one business.
  Another owned business with YA income documents is a blocking item until its
  invoices are dealt with (marked "For someone else", or accounts prepared
  separately). Full per-business statements are out of scope.
- Compliance notes are moved out of the printed P&L and tax computation into the
  review panel. Printed statements only carry accounting content.

## Design

### 1. Submission review (`apps/web/src/lib/taxStatementReview.ts`, new)

Pure functions, no storage access. Output:

```ts
type ReviewItem = {
  id: string;
  severity: "blocking" | "warning";
  message: string;
  fix: string;
  link: { to: string; label: string } | null;
};
type SubmissionReview = { ready: boolean; blocking: ReviewItem[]; warnings: ReviewItem[] };
```

Checks:

| Check | Severity | Rule |
|---|---|---|
| Unimported income | blocking | Owned-business invoices/receipts dated in the YA, not linked to a ledger line, for the statement business |
| Other owned business | blocking | Another owned business issued invoices/receipts dated in the YA |
| Bank reconciliation | blocking if different, warning if not entered | `books.closing_bank_balance` vs computed closing cash, tolerance RM0.01 |
| Relief evidence | warning | Per ledger relief type (except EPF and SOCSO/EIS, evidenced by the EA form): spend capped at the YA cap, minus evidence (ledger lines with a vault file, plus unlinked vault relief files of that type) |
| Equipment expensed | warning | Business expense at or below the small value asset limit, description looks like equipment (hard disk, mouse, monitor, printer, camera, laptop...) and not a part (casing, LCD, screen, battery...) |
| Duplicate invoice numbers | warning | Same business, same document kind, same number, YA dates |
| Existing readiness | as today | `context.readiness.missing` → blocking, `warnings` → warning; missed-claim findings keep their own severity and link target |
| Statement notes | warning | `pack.complianceNotes` |

The statement business is the owned business with the most YA income documents
linked to the ledger, falling back to the active business.

### 2. Books: bank balance per statement

`TaxBooks.closing_bank_balance: number | null` (null = not entered). Local
storage reads missing values as null; cloud adds a nullable column
(`supabase/migrations/20261228120000_books_bank_balance.sql`). The wizard books
step gets an optional "Bank balance on 31 December (per bank statement)" field
and shows the reconciliation difference under computed results.

### 3. Statement pack additions (`taxStatements.ts`)

- `tradingName` (business name) and `identityNumber` on `StatementPack`, shown
  under the taxpayer name as "TRADING AS …".
- `accountNotes: { title: string; paragraphs: string[] }[]`: basis of
  preparation, fixed assets and depreciation (useful lives per class from the
  register), capital allowance, private use (when usage profiles exist), capital
  introduced (when non-zero), cash at bank (reconciled or not).
- `declaration: string[]`: proprietor's declaration that the accounts are true
  and include all business income.
- Hire purchase wording only for financed assets.

### 4. Page and PDF

- Page: a submission review panel at the top (status, blocking and warning
  items with fix links). Download label is "Download filing set (PDF)" when
  ready and "Download draft PDF" otherwise. New sections: notes to the accounts
  and proprietor's declaration, with nav pills.
- PDF: cover page (taxpayer, trading name, TIN, identity number, YA, basis
  period, contents, outstanding items when draft), existing statements, notes to
  the accounts, declaration with signature and date lines, page numbers, and a
  "DRAFT – NOT FOR SUBMISSION" banner on every page while anything is blocking.

## Testing

- Unit tests for every review check (`taxStatementReview.test.ts`).
- Updated `taxStatements.test.ts` for trading name, notes, declaration, HP
  wording, and compliance notes no longer appended to P&L/tax computation.
- Storage tests for `closing_bank_balance` defaulting to null.
- Type check and full web test run; visual check of the page in the browser.

## Implementation tasks

1. Books field: type, defaults, local/cloud mapping, migration, wizard input.
2. Review module and tests.
3. Statement pack: trading name, notes, declaration, HP wording, notes moved.
4. Page: load documents and businesses, review panel, new sections.
5. PDF: cover, notes, declaration, draft banner, page numbers.
6. Verify: tests, type check, browser check against the live data.
