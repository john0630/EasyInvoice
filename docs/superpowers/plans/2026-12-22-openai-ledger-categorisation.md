# OpenAI Ledger Categorisation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a Form B taxpayer enter a session-only OpenAI API key on the tax ledger, optionally choose expense heads on self-billed invoices and ledger lines, and confirm OpenAI suggestions before statements group expenses by those heads.

**Architecture:** `packages/tax` owns the closed expense-head list and labels. The web app stores optional `expense_head` and `statement_description` on ledger lines, optional `expense_head` on self-billed invoices, and calls OpenAI from the ledger page with a key held only in React state. Suggestions never save until the user accepts them. Form B P&L groups business expenses by accepted head.

**Tech Stack:** TypeScript, Vitest, React 19, Vite, Supabase migrations, OpenAI Chat Completions (`gpt-4o-mini`).

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-22-openai-ledger-categorisation-design.md`
- Key entry: tax ledger page only. Key lifetime: browser memory until reload. Never write the key to `data/`, `localStorage`, settings, or Supabase.
- Expense head is optional. Blank is allowed.
- Heads: `purchases`, `motor_vehicle_expenses`, `utilities`, `rent`, `office_expenses`, `professional_fees`, `advertising`, `travel`, `insurance`, `repairs_and_maintenance`, `bank_charges`, `telephone_and_internet`, `other_expenses`, `capital_purchase`
- OpenAI review runs on the tax ledger only. Apply suggestions only after Accept.
- Accepting Capital purchase sets `kind` to `capital_purchase`. Accepting personal sets `kind` to `personal` and `tax_treatment` to `non_claimable`.
- P&L groups by accepted `expense_head`; blank heads group as Uncategorised.
- Model: `gpt-4o-mini`. Call path: browser `fetch` to `https://api.openai.com/v1/chat/completions`.
- Do not change Documents invoices, receipts, or PDF templates.
- Do not commit unless the user asks.
- Follow TDD for helpers in `packages/tax` and `apps/web` lib modules.

## File structure

| Path | Responsibility |
|------|----------------|
| `packages/tax/src/expenseHeads.ts` | Closed head list, labels, type guards |
| `packages/tax/src/expenseHeads.test.ts` | Head list tests |
| `apps/web/src/lib/taxStorage.ts` | Persist new ledger fields; normalise older JSON |
| `apps/web/src/lib/taxLedgerPage.ts` | Manual line expense head and capital-purchase coupling |
| `apps/web/src/lib/taxSelfBilledImport.ts` | Copy invoice head; capital-purchase kind |
| `apps/web/src/lib/taxStatements.ts` | Group by head; statement description fallback |
| `apps/web/src/lib/taxOpenAiCategorise.ts` | Prompt, parse, apply Accept |
| `apps/web/src/pages/TaxLedgerPage.tsx` | Key panel, dropdown, review cards |
| `apps/web/src/components/selfBilled/SelfBilledEditor.tsx` | Optional expense-head dropdown |
| `supabase/migrations/20261222140000_expense_heads.sql` | Cloud columns |

---

### Task 1: Expense-head list

**Files:**
- Create: `packages/tax/src/expenseHeads.ts`
- Create: `packages/tax/src/expenseHeads.test.ts`
- Modify: `packages/tax/src/index.ts`

**Interfaces:**
- Produces: `EXPENSE_HEADS`, `ExpenseHead`, `isExpenseHead`, `expenseHeadLabel`, `UNCATEGORISED_EXPENSE_LABEL`

- [ ] Write failing tests for the closed list, labels, and unknown-head rejection
- [ ] Implement the list and export it
- [ ] Run `pnpm --filter @easy-invoice/tax test`

### Task 2: Ledger and self-billed fields

**Files:**
- Modify: `apps/web/src/lib/taxStorage.ts`
- Modify: `apps/web/src/lib/taxStorage.test.ts`
- Modify: `packages/shared/src/selfBilled.ts`
- Modify: `apps/web/src/hooks/useSelfBilled.ts`
- Modify: `apps/web/src/pages/SelfBilledPage.tsx`
- Create: `supabase/migrations/20261222140000_expense_heads.sql`

**Interfaces:**
- Consumes: `isExpenseHead`
- Produces: `TaxLedgerLine.expense_head`, `TaxLedgerLine.statement_description`, `SelfBilledInvoice.expense_head`

- [ ] Write failing tests that older ledger JSON loads with blank head and blank statement description
- [ ] Persist and map the new fields locally and in cloud writes
- [ ] Add optional `expense_head` to self-billed invoices without requiring it for save

### Task 3: Manual ledger lines and self-billed import

**Files:**
- Modify: `apps/web/src/lib/taxLedgerPage.ts`
- Modify: `apps/web/src/lib/taxLedgerPage.test.ts`
- Modify: `apps/web/src/lib/taxSelfBilledImport.ts`
- Modify: `apps/web/src/lib/taxSelfBilledImport.test.ts`

- [ ] Manual business-expense lines save with a blank head
- [ ] Choosing head `capital_purchase` sets kind `capital_purchase`
- [ ] Import copies a chosen head; head `capital_purchase` creates a capital-purchase line

### Task 4: Statements grouping

**Files:**
- Modify: `apps/web/src/lib/taxStatements.ts`
- Modify: `apps/web/src/lib/taxStatements.test.ts`

- [ ] Group expenses by head label
- [ ] Blank heads group as Uncategorised
- [ ] Self-billed schedule prefers `statement_description`
- [ ] Accepting capital purchase removes the amount from P&L expenses

### Task 5: OpenAI parse and Accept

**Files:**
- Create: `apps/web/src/lib/taxOpenAiCategorise.ts`
- Create: `apps/web/src/lib/taxOpenAiCategorise.test.ts`

- [ ] Reject unknown heads and invalid JSON
- [ ] Blank key does not call the API
- [ ] Accept capital purchase and personal kind changes

### Task 6: UI, README, verification

**Files:**
- Modify: `apps/web/src/pages/TaxLedgerPage.tsx`
- Modify: `apps/web/src/components/selfBilled/SelfBilledEditor.tsx`
- Modify: `README.md`

- [ ] Session key panel, Analyse, review cards
- [ ] Optional dropdowns on ledger add-line and self-billed editor
- [ ] Run `pnpm test`
- [ ] Browser check on `/tax/ledger` and `/self-billed`
