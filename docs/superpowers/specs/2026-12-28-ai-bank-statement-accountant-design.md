# AI accountant: bank statement import, categorisation and missing evidence

## Problem

Bank statements can only be stored in the vault as plain files. Nothing reads
them, so every bank movement has to be keyed into the tax ledger by hand, and
the bank reconciliation check (`bankReconciliationItems` in
`apps/web/src/lib/taxStatementReview.ts`) only compares a typed closing balance.

The sample statements (Hong Leong Pay&Save, BC TECH SOLUTIONS, account
39500402549, statements dated Feb–Dec 2026, one or two pages each) contain:

- Business income: KOHA DIGITAL HOLDING (`INV-0002`…`INV-0007`, "Invoice 8002"),
  MEDIA MONITORS (MALAYSIA) SDN BHD, D2 KITCHEN SOLUTION (`BCTI 00000068/69`).
- Business expenses: Digi, TikTok Shop, laptop repair, delivery fees.
- Owner transfers: deposits from and payments to KOAY BOON CHUN, some with a
  purpose ("Cursor subscription", "Repair car, Rim hitting absorber").
- An investment: RM5,000 FPX to AHAM ASSET MANAGEMENT BERHAD.
- A monthly RM140.80 to the condo JMB at the business address.
- Motor items: bike shop, tyres, car repair.
- Interest and e-Xtra interest credits.

The user wants an AI assistant acting as a professional accountant that reads
statements, proposes ledger records, and lets evidence be uploaded later.

## Decisions

- **Interaction:** review queue. The AI proposes a record for every bank line with
  reasoning and confidence; the user accepts, edits or rejects, singly or in
  bulk. Nothing is posted without acceptance.
- **Account nature:** the account is business-only. Owner transfers are capital
  introduced, drawings, or reimbursements of business costs, never "personal".
- **Home office:** the JMB charge is a business expense apportioned by a
  home-office usage profile (existing `tax_usage_profiles`).
- **Evidence:** a missing-evidence list with per-line upload, plus a bulk drop
  zone where the AI reads receipts and suggests a matching bank line, confirmed
  by the user.
- **Invoices:** a deposit matching a YiSuan invoice links to it (marks it paid,
  reuses or imports its ledger line) instead of creating duplicate income.
- **Approach:** hybrid. Deterministic Hong Leong parser proven by balance
  arithmetic; AI extraction as fallback for unknown banks, held to the same
  proof; AI categorisation with remembered payee rules.
- **Model:** keep `gpt-4o-mini`, session-only key and the existing
  `/api/openai` Vite proxy (`apps/web/src/lib/taxOpenAiCategorise.ts`).

## Design

### 1. Page and flow

New route `/tax/bank` ("Bank statements"), added to `navConfig.ts` under
Tax → Records, visible for Form B only (like Assets and Statements), since
posting requires business income. Tabs: **Statements**, **Review**,
**Missing evidence**.

1. **Upload.** One or more PDFs. Each is stored through `uploadTaxFile` as a
   vault file with category `supporting`. Duplicates are detected by
   (account number, period start, period end) and offered as "replace".
2. **Extract.** `pdfjs-dist` (new dependency of `apps/web`) extracts text items
   with positions, page by page, in the browser.
3. **Parse.** The parser registry picks a parser by signature text
   (`HONG LEONG PAY&SAVE ACCOUNT`). If none matches, or the parser's result fails
   the balance proof, the AI extractor is used (section 3.3).
4. **Prove.** The balance proof (section 2.3) must pass before any line can be
   reviewed. A failing statement shows status **Needs attention** with the
   difference and the first failing date; nothing is analysed or posted.
5. **Analyse.** The accountant (section 3) proposes a record per line.
6. **Review.** The user accepts, edits or rejects (section 4).
7. **Post.** Accepted lines become ledger lines (section 5).

The Statements tab shows a timeline per account: each statement's period,
opening and closing balance, line counts by status, and continuity warnings.

### 2. Parsing

#### 2.1 Types (`apps/web/src/lib/bank/types.ts`)

```ts
type ParsedStatement = {
  bank: string;                 // "hong_leong"
  account_name: string;
  account_number: string;
  currency: string;             // "MYR"
  period_start: string;         // ISO date
  period_end: string;
  statement_date: string;
  opening_balance: number;
  closing_balance: number;
  footer: { deposit_count: number; deposit_total: number;
            withdrawal_count: number; withdrawal_total: number } | null;
  lines: ParsedBankLine[];
};

type ParsedBankLine = {
  seq: number;                  // order within the statement
  date: string;                 // ISO date
  type_text: string;            // "DuitNow QR", "FPX Payment fr CA via Internet"
  details: string[];            // remaining description lines
  direction: "in" | "out";
  amount: number;
  balance: number | null;       // printed only on the last line of a day group
  reference: string | null;     // e.g. "20261115HLBBMYKL040OQR12103971"
  counterparty: string | null;  // best-effort payee/payer name
};
```

#### 2.2 Hong Leong parser (`apps/web/src/lib/bank/parsers/hongLeong.ts`)

- Header fields from labelled text: `A/C No`, `Statement Period`
  (`dd/mm/yy - dd/mm/yy`), `Date / Tarikh`, account name (first line after the
  page header block).
- Transactions start after the `Baki` column header and end at
  `Total Withdrawals`. Page footers matching `^\d+_\d+ \d+$` (e.g.
  `39500402549_2 1`) and repeated page headers are skipped, so a page break
  inside the list (August statement) does not split a transaction.
- A transaction begins at a `dd-mm-yyyy` line followed by a type line. The next
  one or two money tokens are the amount and, if present, the running balance.
  Everything else until the next date line is `details`.
- Amounts may lack a leading zero (`.00`).
- **Direction is derived, not read**: the PDF text does not say which column an
  amount sits in. Lines are grouped into day groups ending at a line with a
  printed balance. For a group with previous balance `P`, printed balance `B`
  and amounts `a1..an`, choose signs `s_i ∈ {+1,-1}` so that
  `P + Σ s_i·a_i = B`. Groups are small (≤ 6 in the samples), so all sign
  combinations are tried. If exactly one combination fits, use it. If several
  fit, x-position of the amount text item (deposit column left of withdrawal
  column) breaks the tie. If none fit, the parse fails.
- `counterparty`: for transfer and QR types, the details line that is
  upper-case text and not a reference or purpose; for GIRO credits, the last
  details line.

#### 2.3 Balance proof (`apps/web/src/lib/bank/proof.ts`)

Pure function returning `{ ok: boolean; issues: ProofIssue[] }`:

- `opening + Σ in − Σ out = closing` (tolerance RM0.005).
- Every printed running balance equals the computed running balance.
- If `footer` is present: deposit and withdrawal counts and totals match.
- Continuity (warning only, not blocking): a statement's opening balance equals
  the previous statement's closing balance for the same account, and periods do
  not leave gaps or overlap.

### 3. The accountant

#### 3.1 Context (`apps/web/src/lib/bank/accountantContext.ts`)

Built from local state, no network:

- Business profile: account is business-only, owner name (from `tax_profiles`
  and the saved businesses), form type, YA.
- `EXPENSE_HEADS`, allowed ledger kinds, existing usage profiles with
  business-use percentages.
- Payee rules (section 3.4).
- Open invoices and receipts of owned businesses: number, customer, total,
  outstanding amount, issue date.
- Saved customers and suppliers.

#### 3.2 Decision order (`apps/web/src/lib/bank/propose.ts`)

For each line:

1. **Payee rule** match → proposal with confidence `high`, `origin: "rule"`.
   No AI call for the line.
2. **Invoice match** (deposits only) → proposal `link_invoice`:
   - the description contains an invoice number of an open invoice and the
     amount equals its outstanding amount; or
   - the counterparty matches the invoice customer, the amount equals the
     outstanding amount, and the deposit is 0–60 days after the issue date.
   Exactly one candidate → `high`; several → `medium` with candidates listed.
3. **AI categorisation** for the remaining lines.
4. No key or AI failure → proposal `needs_input` with no guess.

#### 3.3 AI calls (`apps/web/src/lib/bank/aiAccountant.ts`)

Both use Chat Completions, `gpt-4o-mini`, `response_format: json_object`,
injected `fetchImpl` (same pattern as `taxOpenAiCategorise.ts`).

- **Categorise:** one call per batch of up to 50 lines. Sends context (3.1) and
  per line only `seq`, date, direction, amount, `type_text`, `details`,
  `counterparty`. Long digit references are masked to their last 4 digits. The
  system prompt sets the role (Malaysian accountant preparing Form B accounts
  for a sole proprietor) and the prudence rules:
  - never invent amounts, dates or lines; answer only for given `seq` values;
  - owner transfers are capital introduced, drawings or reimbursement of a named
    business cost, never personal spending;
  - equipment-like purchases above RM1,000 are proposed as `capital_purchase`;
  - motor, home and phone costs use a usage profile and ask for a business-use
    percentage if none exists;
  - payments to individuals with no purpose are `low` confidence with a question;
  - when unsure, return `needs_input` with a question instead of guessing.
- **Extract (fallback):** sends the page text and asks for `ParsedStatement`
  JSON. The result must pass the balance proof; otherwise the statement is
  **Needs attention**.

Responses are validated with Zod. Unknown `seq`, invalid kind or head, or
malformed JSON for a line turns that line into `needs_input`; the batch is not
retried automatically.

```ts
type Proposal = {
  action: "post" | "link_invoice" | "ignore" | "needs_input";
  origin: "rule" | "invoice" | "ai" | "user";
  kind?: TaxLedgerKind;
  tax_treatment?: TaxTreatment;
  expense_head?: ExpenseHead;
  usage_profile_id?: string | null;
  business_pct_override?: number | null;
  statement_description: string;
  document_id?: string;          // link_invoice
  candidates?: string[];         // link_invoice with several matches
  evidence: "required" | "statement";
  confidence: "high" | "medium" | "low";
  explanation: string;
  question?: string;
};
```

`evidence: "statement"` is used for interest, bank charges, capital introduced
and transfers between the owner's own accounts; the bank statement is their
evidence.

#### 3.4 Payee rules (`tax_payee_rules`)

Created when the user ticks "Remember this payee" on accept or edit. Key:
normalised counterparty (upper-case, punctuation and company suffixes such as
`SDN BHD`, `BERHAD` removed) plus direction. Optional `contains` text for
counterparties that vary by purpose (e.g. owner transfers keyed by
"CURSOR SUBSCRIPTION"). Value: the proposal fields `kind`, `tax_treatment`,
`expense_head`, `usage_profile_id`, `business_pct_override`, `evidence`. Rules
are listed and deletable in the Review tab's settings drawer.

### 4. Review queue

Groups: **Needs your input** (`needs_input` or has a question), **Low
confidence**, **Ready** (`high`, or origin `rule`/`invoice`). Each row shows the
bank text, proposed record, explanation, confidence and evidence status. Row
actions: Accept, Edit (opens the existing ledger line fields plus
"Remember this payee"), Reject (status `rejected`, no ledger line), Ignore (for
movements that are not ledger records, status `ignored`). Bulk: **Accept all
ready**, and accept by counterparty.

Answering a question re-runs the AI for that line with the answer added to the
context.

### 5. Posting (`apps/web/src/lib/bank/post.ts`)

- `post` → new `TaxLedgerLine` with `source: "bank_statement"`, `bank_line_id`,
  date and amount from the bank line, YA from the date, fields from the
  proposal, `vault_file_id: null` unless evidence is `statement`, in which case
  the statement's vault file id is used.
- `link_invoice` → set the document's `paid_at` (bank date) and `amount_paid`;
  reuse the ledger line with that `source_document_id`, setting its
  `bank_line_id`; or import it with `importDocumentAsBusinessIncome` and attach
  the invoice PDF via `attachMissingInvoiceEvidence`.
- A bank line with a `ledger_line_id` cannot be posted again. Unposting deletes
  a `bank_statement` ledger line, clears `bank_line_id` on a linked invoice
  line (the line itself stays), and returns the bank line to `pending`.

### 6. Missing evidence

- **List:** posted bank lines whose proposal evidence is `required` and whose
  ledger line has no `vault_file_id`, sorted by amount descending, with a
  summary ("14 lines, RM9,870 unsupported").
- **Per-line upload:** uploads to the vault with the category implied by the
  ledger kind (as `classifyVaultFile` does) and sets the line's
  `vault_file_id`. Existing counters (`taxDashboard.ts`, readiness, MyTax pack
  evidence index) update without change.
- **Bulk drop:** PDF/JPG/PNG/WEBP, 10 MB each. Text PDFs are read with
  `pdfjs-dist`; images and image-only PDFs (first page rendered to PNG) are sent
  to `gpt-4o-mini` with image input, returning `{ vendor, date, total,
  reference }`. Matching against unsupported lines:
  - amount difference at most RM1, or at most 1% when the receipt currency is
    not MYR;
  - receipt date from 14 days before to 3 days after the bank date;
  - ranked by vendor/counterparty similarity.
  The user confirms each match. Unmatched receipts are saved to the vault as
  unclassified.

### 7. Storage

Both backends, following `taxStorage.ts` (local JSON under `data/`, Supabase
tables with RLS through `user_org_ids()`, key `(organization_id, id)`).

New migration `supabase/migrations/20261229100000_bank_statements.sql`:

- `tax_bank_statements`: `id`, `bank`, `account_name`, `account_number`,
  `currency`, `period_start`, `period_end`, `statement_date`,
  `opening_balance`, `closing_balance`, `footer` jsonb, `vault_file_id`,
  `parse_method` (`parser` | `ai`), `proof` jsonb, `created_at`.
- `tax_bank_lines`: `id`, `statement_id`, `seq`, `date`, `type_text`,
  `details` jsonb, `direction`, `amount`, `balance`, `reference`,
  `counterparty`, `status` (`pending` | `accepted` | `rejected` | `ignored`),
  `proposal` jsonb, `ledger_line_id`.
- `tax_payee_rules`: `id`, `counterparty_key`, `direction`, `contains`,
  `proposal` jsonb, `created_at`.
- `tax_ledger_lines`: add `bank_line_id text`. Allowed `source` adds
  `bank_statement`; allowed `kind` adds `capital_introduced` and `investment`.
- `tax_books.closing_bank_balance` gets a fallback: when empty, the closing
  balance of the latest statement ending in the YA is used by the bank
  reconciliation check, labelled "from bank statement".

Local files: `data/tax-bank-statements.json`, `data/tax-bank-lines.json`,
`data/tax-payee-rules.json`, included in local backup and restore.

### 8. New ledger kinds in statements

- `capital_introduced`: adds to the capital account's capital introduced
  (alongside the asset-based figure in `taxBusinessYear.ts`) and to bank
  inflow in the bank movement (`taxStatements.ts`).
- `investment`: a non-P&L outflow; shown as "Investments" under current assets
  in the balance sheet at cost, and as bank outflow. Not a deductible expense.
- Both excluded from the P&L and from tax computation.

### 9. Errors

| Situation | Behaviour |
|---|---|
| Parser and AI extraction fail the proof | Statement **Needs attention**: difference, first failing day, retry with AI, or edit lines manually then re-prove |
| Statement gap or overlap | Warning on the timeline, e.g. "No statement covers 14/01–15/01" |
| No key, OpenAI error or rate limit | Lines stay `pending` as `needs_input` with the error message; rules and invoice matching still apply |
| Re-upload of the same period | Offer replace; posted lines keep their ledger links |
| Delete a statement with posted lines | Requires unposting first, or confirmation to delete those ledger lines |
| PDF has no text layer | Treated as unknown bank → AI extraction from rendered pages |

## Testing

Vitest, co-located `*.test.ts`.

- `hongLeong.test.ts`: fixtures of extracted text from the 11 sample statements
  (stored under `apps/web/src/lib/bank/__fixtures__/`).
  Covers same-day groups without balances (1 Oct 2026 has 3 lines), the August
  page break, the `.00` opening, GIRO details order, footer totals.
- `proof.test.ts`: passing, broken running balance, footer mismatch, continuity
  gap.
- `propose.test.ts`: payee rule precedence, invoice match by number, by
  customer and date window, multiple candidates.
- `aiAccountant.test.ts`: request shape (masking, batch size), Zod validation,
  invalid line → `needs_input`, fetch failure.
- `post.test.ts`: post, link invoice (existing line and import path), no double
  post, unpost.
- `receiptMatch.test.ts`: amount and date tolerances, ranking.
- `taxStatements.test.ts` additions: `capital_introduced` and `investment` in
  capital account, balance sheet and bank movement.
- Storage: local and cloud tests for the three new tables, following
  `taxStorage.cloud.test.ts`.

## Out of scope

Live bank feeds, fixed parsers for other banks (covered by AI extraction),
multi-currency accounts, automatic posting without review, splitting one bank
line into several ledger lines.
