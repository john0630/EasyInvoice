# AI bank statement accountant Implementation Plan

> Spec: `docs/superpowers/specs/2026-12-28-ai-bank-statement-accountant-design.md`

**Goal:** Read bank statement PDFs, prove them, let an AI accountant propose ledger
records for review, post accepted lines, and track missing evidence.

**Architecture:** Pure modules under `apps/web/src/lib/bank/` (parse, prove,
propose, post, match) with injected I/O; storage follows `taxStorage.ts` (local
JSON snapshot plus Supabase); one page `/tax/bank` with Statements, Review and
Missing evidence tabs.

**Tech stack:** React 19, Vite 6, Vitest 3, `pdfjs-dist`, OpenAI Chat
Completions via the existing `/api/openai` proxy.

## Global constraints

- Repository is public: test fixtures are synthetic (fake names, fake account
  number). Real statements are only read by an opt-in local test
  (`BANK_SAMPLES_DIR`).
- Nothing is posted to the ledger without user acceptance.
- OpenAI key stays in React state only.
- Model `gpt-4o-mini`.

## Tasks

1. **Ledger kinds and statements.** Add `capital_introduced` and `investment`
   kinds and `bank_statement` source; `bank_line_id` on ledger lines. Ledger
   totals gain `cash_capital_introduced`, `investments_paid`, `other_receipts`
   (other income banked from a statement). Statements: cash and capital move,
   balance sheet gets `investments`. Trial balance and balance sheet rows.
   Tests in `packages/tax/src/statements.test.ts`,
   `apps/web/src/lib/taxStatements.test.ts`.
2. **Parser and proof.** `bank/types.ts`, `bank/pdfText.ts`,
   `bank/parsers/hongLeong.ts`, `bank/parsers/index.ts`, `bank/proof.ts`.
   Synthetic fixture builder `bank/__fixtures__/hongLeongFixture.ts`. Tests:
   column direction, same-day groups, page marker skipping, two-page statement,
   footer totals, sign-search fallback, proof failures, continuity.
3. **Storage.** `bank/bankStorage.ts` (statements, lines, payee rules; local and
   cloud), snapshot keys, vite plugin files, backup zip and manifest, migration
   `supabase/migrations/20261229100000_bank_statements.sql`. Tests for local
   round trip and cloud upsert shape.
4. **Proposals.** `bank/payeeRules.ts`, `bank/invoiceMatch.ts`,
   `bank/ledgerMatch.ts`, `bank/accountantContext.ts`, `bank/aiAccountant.ts`,
   `bank/propose.ts`. Tests with injected fetch.
5. **Posting and evidence.** `bank/post.ts`, `bank/evidence.ts`,
   `bank/receiptMatch.ts`, `bank/importStatement.ts`. Tests with injected
   storage.
6. **UI.** `pages/TaxBankPage.tsx`, `components/tax/bank/*`, nav link, route,
   bank reconciliation fallback to the latest statement balance.
7. **Verify.** `pnpm test`, `pnpm build`, `pnpm lint`, local samples test, and
   a browser run with the sample PDFs.
