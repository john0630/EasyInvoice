# Self-Billed Invoice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a separate LHDN self-billed invoice module that validates type `11` fields and downloads a PDF for MyInvois portal submission.

**Architecture:** Shared package owns types, supplier identity rules, totals, and validation. The web app owns routes, local and cloud storage, editor, and preview. The PDF package owns one dedicated self-billed template. Existing proforma, invoice, and receipt code stays unchanged.

**Tech Stack:** TypeScript, Zod, Vitest, React 19, React Router, `@react-pdf/renderer`, Supabase, pnpm.

## Global Constraints

- Document type code is `11`. Title is `SELF-BILLED INVOICE`.
- Buyer is the saved business. Supplier is a separate catalog.
- Supplier types: `malaysian_business`, `foreign_business`, `malaysian_individual`, `foreign_individual`.
- General TINs: `EI00000000010` Malaysian individual with MyKad only; `EI00000000030` foreign supplier with no TIN.
- Default number prefix `SBI`, format `SBI-0001`.
- Local keys: `easy-invoice-local-self-billed`, `easy-invoice-local-suppliers`.
- No MyInvois API, signature, UUID, or QR code.
- Do not commit unless the user asks.
- Follow TDD for shared validation and totals.

---

### Task 1: Shared self-billed rules

**Files:**
- Create: `packages/shared/src/selfBilled.ts`
- Create: `packages/shared/src/selfBilled.test.ts`
- Modify: `packages/shared/src/index.ts`

**Interfaces:**
- Produces: `applySupplierIdentity`, `calculateSelfBilledTotals`, `validateSelfBilledInvoice`, `defaultClassificationForScenario`, `SELF_BILLED_SCENARIOS`, types `SelfBilledInvoice`, `SelfBilledSupplier`, `SelfBilledBuyer`, `SelfBilledLineItem`

- [ ] Write failing tests for identity, MSIC, classification, tax, totals, and exchange rate
- [ ] Run `pnpm --filter @easy-invoice/shared test` and confirm failure
- [ ] Implement the shared module and export it
- [ ] Re-run tests and confirm pass

### Task 2: Local storage, backup, and buyer profile

**Files:**
- Create: `apps/web/src/lib/selfBilledStorage.ts`
- Create: `apps/web/src/lib/selfBilledSuppliers.ts`
- Modify: `apps/web/src/lib/localCatalog.ts`
- Modify: `apps/web/src/lib/localSettings.ts`
- Modify: `apps/web/src/lib/localDataTypes.ts`
- Modify: `apps/web/src/lib/localDataTypes.test.ts`
- Modify: `apps/web/vite-plugin-local-data.ts`
- Modify: `apps/web/src/pages/SettingsPage.tsx`

**Interfaces:**
- Consumes: shared self-billed types
- Produces: `listSelfBilledInvoices`, `saveSelfBilledInvoice`, `assignSelfBilledNumber`, supplier list helpers, business fields `tin`, `registration_no`, `sst_no`, address parts, `self_billed_prefix`, `next_self_billed_number`

### Task 3: PDF, editor, routes, and cloud tables

**Files:**
- Create: `packages/pdf/src/templates/SelfBilled.tsx`
- Modify: `packages/pdf/src/index.ts`
- Create: `apps/web/src/pages/SelfBilledListPage.tsx`
- Create: `apps/web/src/pages/SelfBilledPage.tsx`
- Create: `apps/web/src/components/selfBilled/SelfBilledEditor.tsx`
- Create: `apps/web/src/components/selfBilled/SelfBilledPreview.tsx`
- Create: `apps/web/src/hooks/useSelfBilled.ts`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/components/Layout.tsx`
- Modify: `apps/web/src/pages/LandingPage.tsx`
- Modify: `apps/web/src/lib/supabase.ts`
- Modify: `apps/web/src/hooks/useOrganization.ts`
- Create: `supabase/migrations/20261222000000_self_billed_invoices.sql`
- Modify: `README.md`

**Interfaces:**
- Consumes: shared validation and totals, local storage helpers
- Produces: `/self-billed`, `/self-billed/new`, `/self-billed/:id`

- [ ] Add PDF template and download helper
- [ ] Add editor, preview, list, and routes
- [ ] Add cloud migration and client persistence
- [ ] Run `pnpm test` and `pnpm build`
- [ ] Verify in the browser: create each supplier type, save draft, block incomplete PDF, download a complete PDF, confirm `/documents` is unchanged
