# EasyInvoice — Malaysia Individual Tax and Accounts Design

**Date:** 2026-12-22  
**Status:** Draft — pending user review  
**References:**
- LHDN resident individual tax rates and Form BE / Form B explanatory notes
- LHDN tax relief schedule, YA 2026
- PwC Malaysia Tax Booklet, personal income tax, YA 2026
- Crowe Malaysia, Personal Income Tax Relief for YA 2026 (27 November 2026)
- Income Tax Act 1967, residence and record-keeping (7-year retention)

---

## 1. Summary

EasyInvoice will add a Malaysia individual tax and accounts module for three resident paths:

| Path | Form |
|------|------|
| Salaried resident, no business | Form BE |
| Sole proprietor | Form B |
| Salaried resident with sole-proprietor side income | Form B |

The homepage becomes a tax dashboard. A guided wizard, document vault, ledger, relief engine, simple Form B statements, and a MyTax pack help the user complete accounting and tax records for a year of assessment.

The user keys the mapped figures into MyTax and submits on the portal. This version does not log in to MyTax or call an LHDN filing API.

Existing proforma, invoice, receipt, and self-billed behaviour stays unchanged. Saved invoices and receipts can be imported into the tax ledger when the user chooses.

### Goals

- Route each YA file to Form BE or Form B from the income sources
- Store uploaded receipts, invoices, bills, EA forms, and bank statements in a year-and-category folder
- Classify each record as business income, business expense, tax relief, personal / non-claimable, or supporting document
- Show income, expenses, taxable, non-taxable, and relief used versus remaining on the dashboard
- Compute YA 2026 chargeable income, tax, rebates, PCB credit, and tax payable or refund
- Produce Form B P&L, balance sheet, and capital account from cash records
- Produce an audit-ready evidence index and a MyTax field map
- Keep records by year of assessment so a 7-year file can be retained

### Non-goals

- Live MyTax login or LHDN API submission
- OCR of uploaded files
- Full double-entry bookkeeping, journals, or trial balance
- Joint assessment
- Form M (non-resident), Form P (partnership), company tax, SST, or employer PCB filing
- Capital Gains Tax computation and filing
- Licensed tax-agent opinion or statutory audit opinion
- Changing existing document editors, lists, or PDF templates

---

## 2. Decisions

| Topic | Choice |
|-------|--------|
| Product shape | Tax module inside the current EasyInvoice app |
| Homepage | Tax dashboard; invoicing stays in navigation |
| Taxpayers | Resident Form BE and Form B, including mixed employment and sole-prop income |
| Assessment | Separate assessment only |
| Default YA | 2026, with a YA selector for later years once tables exist |
| Filing output | MyTax pack; user submits on the portal |
| Books | Cash records plus simple P&L, balance sheet, and capital account |
| Business income sources | Manual entry, classified uploads, and optional import from saved EasyInvoice invoices and receipts |
| Upload classification | Guided form: date, amount, category |
| Persistence | Local JSON plus `data/tax-uploads/`; Supabase tables and Storage in cloud mode |
| Workspace | One taxpayer profile per local workspace or organisation |
| Tax rules | YA-specific tables in `packages/tax` |

---

## 3. Architecture

### Screens

| Route | Purpose |
|-------|---------|
| `/` | Tax dashboard for the selected YA |
| `/tax/wizard` | Guided YA setup and review |
| `/tax/vault` | Upload, classify, and browse evidence |
| `/tax/ledger` | Income, expense, relief, and other ledger lines |
| `/tax/statements` | P&L, balance sheet, capital account (Form B) |
| `/tax/pack` | Computation, field map, evidence index, downloads |
| `/documents` | Existing invoicing |
| `/self-billed` | Existing self-billed invoices |
| `/settings` | Existing settings, plus a link to the taxpayer profile |

Header navigation: Home, Tax (`/tax/wizard`), Vault, Ledger, Documents, Self-billed, Settings. Team remains available in cloud mode.

Form BE files hide Statements. Form B files show Statements.

### Code boundaries

| Unit | Responsibility |
|------|----------------|
| `packages/tax` | YA tables, form routing, relief caps, computation, statement totals, Form BE/B field map. No UI. |
| `apps/web` tax pages, hooks, storage | Wizard, vault, ledger, dashboard, statements, pack |
| Vite local-data plugin | JSON snapshot plus binary upload read/write under `data/tax-uploads/` |
| `packages/pdf` | Statement and pack PDFs |
| Existing `packages/shared` | Invoicing types, schemas, calculations |

`packages/tax` is a new workspace package with Vitest, matching `packages/shared`.

### Storage

**Local mode**

JSON files under `data/`:

- `tax-profile.json`
- `tax-years.json`
- `tax-ledger.json`
- `tax-vault.json`
- `tax-books.json`

Uploads:

```
data/tax-uploads/{YA}/{category}/{id}-{originalFilename}
```

`category` is one of `business-income`, `business-expense`, `tax-relief`, `personal`, `supporting`.

The Vite plugin gains:

- `POST /api/tax-uploads` — store a file, return `{ id, relativePath }`
- `GET /api/tax-uploads/:id` — stream the file
- `DELETE /api/tax-uploads/:id` — remove the file

JSON tax keys join the existing local snapshot and browser keys so `pnpm dev` backup covers them. An older snapshot without these keys loads as empty tax data.

If the local file API is unavailable, JSON falls back to `localStorage`. Binary uploads require the local file API or cloud Storage. The vault page states that.

**Cloud mode**

New tables, scoped by `organization_id`, with the same row-level security pattern as `documents`:

- `tax_profiles`
- `tax_years`
- `tax_ledger_lines`
- `tax_vault_files`
- `tax_books`

Files go to a private Supabase Storage bucket `tax-uploads`, path `{organization_id}/{YA}/{category}/{id}-{filename}`.

### Allowed upload types

PDF, JPG, JPEG, PNG, WEBP. Empty files are rejected. Maximum size: 10 MB per file.

---

## 4. Data model

### Taxpayer profile

| Field | Rule |
|-------|------|
| `full_name` | Required |
| `mykad_or_passport` | Required |
| `tin` | Required before pack is marked ready |
| `resident` | Must be `true` in this version |
| `marital_status` | `single`, `married`, `divorced`, `widowed` |
| `assessment_type` | Always `separate` |
| `spouse_name`, `spouse_tin`, `spouse_has_income`, `spouse_disabled` | Used when married |
| `alimony_paid` | Number, default 0 |
| `disabled_self` | Boolean |
| `dependents` | List: name, relationship (`child`, `parent`, `grandparent`), date of birth, unmarried, studying, study level, disabled |
| `bank_name`, `bank_account` | Optional; printed on the pack for refund |

### Year of assessment file

| Field | Rule |
|-------|------|
| `ya` | Integer year, default 2026 |
| `has_employment` | Boolean |
| `has_business` | Boolean |
| `has_other_income` | Boolean |
| `form` | `BE` if `has_business` is false; `B` if `has_business` is true |
| `ea_gross`, `ea_pcb`, `ea_epf_employee`, `ea_socso` | Employment figures from EA/EC |
| `other_income` | Rental, interest, royalties, foreign or exempt dividends, and other taxable income. Resident-company dividends are stored separately. |
| `dividend_from_resident_companies` | Annual total. First RM100,000 is exempt. Excess is taxed at 2% under section 7. |
| `zakat_fitrah` | Rebate amount |
| `approved_donations` | Deduction, limited per section 7 |
| `capital_allowance` | Form B only; user-entered amount for the YA |
| `zero_business_confirmed` | Form B only; true when the user confirms the business had no income |
| `status` | `draft`, `in_progress`, `pack_ready` |

### Vault file

| Field | Rule |
|-------|------|
| `id` | UUID |
| `ya` | Year |
| `original_filename` | Stored name |
| `mime_type` | Allowed types only |
| `category` | Empty until classified; then one of the five vault categories |
| `relief_type` | Required when category is `tax-relief` |
| `date` | `YYYY-MM-DD`; required to classify |
| `amount` | MYR, ≥ 0; required except for `supporting` |
| `description` | Required to classify |
| `storage_path` | Local relative path or Storage path |

### Ledger line

| Field | Rule |
|-------|------|
| `id` | UUID |
| `ya` | Year |
| `date` | `YYYY-MM-DD` |
| `description` | Required |
| `amount` | MYR, ≥ 0 |
| `kind` | `employment`, `business_income`, `business_expense`, `other_income`, `relief`, `personal`, `donation`, `zakat`, `pcb`, `capital_purchase`, `drawing` |
| `tax_treatment` | `taxable`, `exempt`, `relief`, `non_claimable` |
| `relief_type` | Set when `kind` is `relief` |
| `source` | `manual`, `upload`, `invoice_import` |
| `vault_file_id` | Optional link |
| `source_document_id` | Set when imported from an EasyInvoice invoice or receipt |

A classified upload creates or updates one ledger line. Supporting documents may exist without an amount.

### Form B books

| Field | Rule |
|-------|------|
| `opening_cash` | MYR |
| `opening_receivables` | MYR |
| `opening_payables` | MYR |
| `opening_assets` | MYR |
| `opening_capital` | MYR |
| `closing_receivables` | MYR |
| `closing_payables` | MYR |

Closing cash is derived: opening cash + business cash receipts − business expenses paid − capital purchases paid − drawings.  
Closing assets: opening assets + capital purchases.  
Closing capital: opening capital + net profit − drawings.

The balance sheet must balance: assets = payables + capital. If it does not, the statements page shows the difference and the pack checklist flags it.

---

## 5. Wizard

The wizard opens or resumes the selected YA.

1. Confirm YA and residency  
2. Income sources → Form BE or Form B  
3. Employment income from EA/EC, including PCB, employee EPF, and SOCSO  
4. Business income and expenses, if Form B; opening and closing book balances  
5. Other income, including resident-company dividends  
6. Reliefs, donations, and zakat  
7. Review gaps: missing TIN or EA figures, unclassified uploads, missing receipts, unused relief room  

The user can leave the wizard and continue from Vault, Ledger, or the dashboard. Wizard answers write the same profile, YA file, and ledger records those screens use.

---

## 6. Vault, ledger, and invoice import

### Classification form

Required to classify: date, description, category. Amount is required except for `supporting`.  
If category is tax relief, relief type is required.  
The original file is stored first; classification can be completed immediately or later. Unclassified files appear on the dashboard and pack checklist.

### Ledger rules

- Employment totals on the YA file are the source for Form BE/B employment income. EA uploads are supporting evidence.
- Business income and expenses come from ledger lines.
- Relief lines feed the relief engine.
- Personal lines appear on the dashboard as non-claimable spending and do not reduce tax.
- Drawings and capital purchases feed Form B books only.

### Invoice import

`/tax/ledger` lists saved EasyInvoice invoices and receipts that are not yet imported.

- Invoice → business income for `grand_total`
- Receipt → business income for `amount_paid` if present, otherwise `grand_total`
- Proforma invoices are excluded
- Self-billed invoices are excluded from income import; they may be uploaded or linked as business-expense evidence
- Importing a document that already has a ledger line is blocked, with a link to that line
- The imported line stores `source_document_id` and `source: invoice_import`

---

## 7. Relief engine and computation

All money amounts are MYR. Relief claimed is `min(eligible spend, cap)` after sub-caps.

### YA 2026 reliefs

| Relief type | Cap (RM) | Notes |
|-------------|----------|--------|
| `individual` | 9,000 | Automatic |
| `disabled_individual` | 7,000 | Profile flag |
| `spouse` | 4,000 | Married with spouse who has no income, or alimony paid to a former wife; one claim only |
| `disabled_spouse` | 6,000 | Additional |
| `child_under_18` | 2,000 each | Unmarried |
| `child_18_pre_u` | 2,000 each | A-Level, certificate, matriculation, preparatory |
| `child_18_tertiary` | 8,000 each | Diploma or higher in Malaysia, or degree or higher overseas |
| `disabled_child` | 8,000 each | Additional RM8,000 if 18+, unmarried, and tertiary as above |
| `parents_medical` | 8,000 | Includes check-up/vaccination sub-cap RM1,000 |
| `disabled_equipment` | 6,000 | Self, spouse, child, or parent |
| `education_self` | 7,000 | Upskilling sub-cap RM2,000; YA 2026 is the last year of that upskilling form |
| `medical_self` | 10,000 | Sub-caps: vaccination RM1,000; dental RM1,000; check-up / mental health / self-test / screening RM1,000 combined; learning disability assessment and intervention up to RM10,000 |
| `lifestyle` | 2,500 | Books, personal computer/smartphone/tablet, internet in own name, self-improvement courses |
| `lifestyle_sports` | 1,000 | Equipment, facilities, competitions, gym, training |
| `lifestyle_ev_compost_cctv` | 2,500 | EV charging, food-waste equipment, home CCTV; not business use |
| `tourism_culture` | 1,000 | Entrance fees to tourist attractions and cultural programmes |
| `breastfeeding` | 1,000 | Child aged 2 or below; once every two YAs |
| `childcare` | 3,000 | Registered childcare/kindergarten age 6 or below; registered daily care or after-school transit up to age 12 |
| `sspn` | 8,000 | Net deposit; one parent only |
| `epf` | 4,000 | Approved scheme / mandatory or voluntary EPF, excluding PRS |
| `life_insurance` | 3,000 | Life insurance or family takaful, including eligible children; or additional voluntary EPF |
| `prs_annuity` | 3,000 | PRS or deferred annuity |
| `education_medical_insurance` | 4,000 | Premiums for self, spouse, and eligible children |
| `socso_eis` | 350 | Employee SOCSO and EIS |
| `housing_loan_interest` | 7,000 or 5,000 | First home; SPA 1 Jan 2025–31 Dec 2027; RM7,000 if price ≤ RM500,000; RM5,000 if price RM500,001–RM750,000; first 3 consecutive YAs |

EPF plus life insurance combined claim cannot exceed RM7,000.

Over-cap spend stays on the ledger. Only the allowable portion counts as relief.

The dashboard lists each applicable relief with used amount, remaining room, and a factual prompt: unused cap, eligible category, and that a receipt is required. Automatic individual relief needs no receipt.

### Donations

In this version, approved donations and gifts are deducted after aggregate income and limited to 10% of aggregate income. The pack shows the allowed amount and any excess.

### Computation order

1. Employment income  
2. Business income minus allowable business expenses minus capital allowance (Form B)  
3. Other taxable income  
4. Aggregate income. The first RM100,000 of resident-company dividends is exempt and excluded. Dividend excess is also excluded from aggregate income.  
5. Minus approved donations, limited to 10% of aggregate income  
6. Minus total allowable reliefs  
7. Chargeable income, floored at 0  
8. Tax on chargeable income at resident progressive rates  
9. Plus 2% tax on resident-company dividends above RM100,000. This version taxes that excess at 2% without allocating reliefs to dividend income.  
10. Minus rebate RM400 if chargeable income is RM35,000 or less  
11. Minus zakat and fitrah, limited to tax after the RM400 rebate  
12. Minus PCB/MTD  
13. Result: tax payable if positive, refund if negative  

Joint-assessment rebate of RM800 is out of scope.

### YA 2026 resident rates

| Chargeable income (RM) | Rate on the band | Cumulative tax at top of band (RM) |
|------------------------|------------------|-------------------------------------|
| 0 – 5,000 | 0% | 0 |
| 5,001 – 20,000 | 1% | 150 |
| 20,001 – 35,000 | 3% | 600 |
| 35,001 – 50,000 | 6% | 1,500 |
| 50,001 – 70,000 | 11% | 3,700 |
| 70,001 – 100,000 | 19% | 9,400 |
| 100,001 – 400,000 | 25% | 84,400 |
| 400,001 – 600,000 | 26% | 136,400 |
| 600,001 – 2,000,000 | 28% | 528,400 |
| Above 2,000,000 | 30% | — |

YA 2027 tables are added when that year’s rules are implemented. Until then, the YA selector offers 2026 only.

---

## 8. Dashboard

The homepage shows the selected YA:

- Total income: employment, business, other
- Total business expenses
- Taxable income
- Exempt / non-taxable amounts
- Personal / non-claimable spending
- Relief claimed versus cap, by type
- Estimated chargeable income
- Estimated tax payable or refund
- Filing status: `draft`, `in_progress`, or `pack_ready`
- Shortcuts: wizard, vault, ledger, statements (Form B), pack
- Gap list from section 10

If no profile exists, the homepage shows a start action into the wizard.

---

## 9. Statements, audit file, and MyTax pack

### Statements (Form B)

- Profit and loss: business income, allowable expenses by category, capital allowance, net profit
- Balance sheet: cash, receivables, assets, payables, capital
- Capital account: opening capital, profit, drawings, closing capital

Employment income stays on the Form B employment section and is excluded from business P&L.

PDFs use `@react-pdf/renderer`.

### Audit-ready file

One evidence index for the YA:

- Files numbered and grouped: income, expenses, reliefs, supporting documents
- Each ledger line points to its file, or is marked evidence missing
- Cover sheet: taxpayer, YA, form type, totals, completeness checklist
- Retention note: keep the file for 7 years

This is a working-paper file. It is not a statutory audit opinion.

### MyTax pack

Downloadable set:

1. Tax computation  
2. Relief schedule  
3. Form BE or Form B field map in MyTax section order  
4. P&L, balance sheet, and capital account when Form B applies  
5. Evidence index  
6. PCB, rebate, and zakat summary  

Generate is enabled when the profile and income figures required by section 10 are present. Missing evidence is a warning. The pack can still be downloaded, and the index marks the gaps.

The pack page tells the user to log in to MyTax, open e-Filing, and enter the mapped figures.

---

## 10. Checks and errors

### Pack-ready requirements

- Profile has name, identity number, TIN, and resident = true
- YA file has income sources and form type
- Employment path has EA gross and PCB figures
- Form B path has at least one business income line or `zero_business_confirmed` is true
- No unclassified vault files
- Computation completed

### Warnings that do not block download

- Relief or business line with no linked receipt, except automatic individual relief
- Balance sheet difference
- Unused relief room
- Donation excess over the 10% limit

### Errors

- Unsupported or empty upload
- File larger than 10 MB
- Failed save keeps the form filled and shows the error
- Duplicate invoice import blocked
- Computation does not run on an incomplete YA file; the dashboard lists the missing items

---

## 11. Testing

`packages/tax`:

- Form routing: employment only → BE; business → B; employment plus business → B
- Relief caps and sub-caps, including medical, lifestyle, EPF/life combined RM7,000
- Over-cap spend does not increase relief
- Form BE computation, Form B computation, mixed income
- RM400 rebate, zakat rebate, PCB credit
- Progressive-rate boundaries, including RM35,000, RM100,000, and RM2,000,000
- Dividend: RM100,000 exempt; RM100,001 taxed at 2% on RM1 plus progressive tax on other chargeable income
- Donation limit 10% of aggregate income
- P&L net profit = business income − allowable expenses − capital allowance
- Balance sheet balances for a fixture set of books
- Field map contains computed figures in MyTax order

`apps/web`:

- Snapshot load of older data without tax keys
- Duplicate invoice import blocked
- Existing invoice and self-billed tests remain green

---

## 12. Build order

1. `packages/tax` YA 2026 rules, routing, reliefs, computation  
2. Profile and wizard  
3. Vault, upload folder, and local/cloud file APIs  
4. Ledger and invoice import  
5. Dashboard and relief panel; homepage switch  
6. Form B statements  
7. MyTax pack and evidence index  
8. Navigation, README, and regression checks  

Each step leaves the existing invoicing flows working.
