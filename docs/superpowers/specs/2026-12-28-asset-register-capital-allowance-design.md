# EasyInvoice — Asset Register, Capital Allowance, and Business-Use Apportionment Design

**Date:** 2026-12-28  
**Status:** Draft — pending user review  
**Extends:** `2026-12-22-malaysia-individual-tax-design.md` (Form B books and statements)  
**References:**
- Income Tax Act 1967, Schedule 3 (paragraphs 10, 15, 19A, 34, 35, 37, 46, 71, 75), online version as at 1 January 2026
- LHDN Public Ruling No. 5/2014, Ownership and Use of Asset for the Purpose of Claiming Capital Allowances
- LHDN Public Ruling No. 6/2015, Qualifying Expenditure and Computation of Capital Allowances
- LHDN Public Ruling No. 12/2014, Classification of assets and rates
- LHDN Public Ruling No. 4/2026, Special Allowances for Small Value Assets (30 September 2026)
- PwC Malaysia Tax Booklet, Capital allowances
- ACCA, Tax implications of financial arrangements for motor vehicles

---

## 1. Summary

Form B books today take capital allowance as one user-typed number per YA and deduct it in the P&L as if it were depreciation. There is no asset register, no business-use apportionment, and no hire-purchase handling. Vehicles are detected only by a keyword warning.

This design adds:

1. A workspace-level **asset register** with a pure capital allowance, depreciation, and hire-purchase engine in `packages/tax`
2. **Usage profiles** that split mixed-use running costs (vehicle, phone, internet, home office, laptop) into a business share and a private share
3. **Accountant-grade statements**: real depreciation in the P&L, a tax adjustment schedule, Schedule CA, fixed asset schedule, hire-purchase schedule, and usage schedule
4. A **guidance layer**: a question-by-question asset assistant, rule-based missed-claim checks with an estimated tax effect, and confirm-only OpenAI suggestions

Target user: a resident sole proprietor filing Form B, including a first-time filer.

### Goals

- Compute capital allowance per asset per YA from the register; the YA figure is no longer typed in
- Apply the non-commercial vehicle cost cap, hire-purchase rules, small-value asset rules, business-use share, disposals, and carry-forward exactly as Schedule 3 and the Public Rulings set out
- Split mixed-use costs into allowable business expense and private drawings
- Produce a P&L with depreciation, a balance sheet that balances by construction, and a tax computation that adds back depreciation and deducts capital allowance
- Limit capital allowance to adjusted business income and carry the excess forward
- Find claims the user is missing and show an estimated tax effect in RM

### Non-goals

- Sdn Bhd assets, company accounts, or Form C
- Company-only accelerated capital allowance (Budget 2026, 11 October 2025 – 31 December 2026) and the e-invoicing ICT rate (IA 20% / AA 40%). Stored in the rate table, switched off for individuals.
- Industrial building allowance, reinvestment allowance, agriculture or forest allowances
- Leased vehicles and lease-rental restrictions. The assistant explains and refers the user to a tax agent.
- More than one business source per taxpayer
- Full double-entry journals

---

## 2. Decisions

| Topic | Choice |
|-------|--------|
| Taxpayer scope | Sole proprietor only. Own name and enterprise name are the same person. Spouse, family, and Sdn Bhd ownership cannot be registered; the app explains why. Employees get benefit-in-kind and travel-allowance guidance only. |
| Accounts basis | Real straight-line depreciation in the P&L. Tax computation adds back depreciation and deducts capital allowance. |
| Business-use share | Declared percentage, or derived from odometer readings and business km. Warn when no log supports the figure. |
| Apportionment scope | General usage profiles: vehicle, phone, internet, home office, laptop, other |
| Guidance | Rule-based missed-claim checks and a question-by-question assistant. OpenAI suggests only; the user confirms. |
| Architecture | Workspace-level asset register and usage profiles, pure engine in `packages/tax`, ledger lines link by id |
| Ledger amounts | `amount` stays the gross amount paid. Business and private shares are derived at read time. |
| Disposal within two years | Warn that LHDN may withdraw allowances (paragraph 71); do not claw back automatically |
| Existing data | No silent changes. Unlinked capital purchases and manual CA are flagged with a one-click fix. |

---

## 3. Data model

Assets and usage profiles live at workspace level, not per YA, because capital allowance, depreciation, and hire-purchase run across years.

### Asset

| Field | Rule |
|-------|------|
| `id` | UUID |
| `name` | Required, for example "Toyota Vios WXY 1234" |
| `asset_class` | `motor_vehicle`, `heavy_machinery`, `plant_machinery`, `office_equipment`, `furniture`, `ict`, `other` |
| `acquired_on` | `YYYY-MM-DD`, required |
| `cost` | MYR > 0. Cash price including basic accessories and the JPJ registration fee. Excludes road tax, insurance, hire-purchase interest, number-plate bidding, and optional accessories. |
| `ownership` | `own_name`, `enterprise_name`, `spouse_or_family`, `sdn_bhd`. Only the first two can be saved. |
| `paid_from` | `business` or `personal`. `personal` records the asset as capital introduced by the owner. For hire-purchase, applies to the deposit. |
| `vehicle` | Required when `asset_class` is `motor_vehicle`: `commercial_licensed` (boolean), `condition` (`new`, `used`, `reconditioned`), `registration_no` |
| `financing` | `{ type: "cash" }`, or `{ type: "hire_purchase" \| "bank_loan", deposit, amount_financed, total_interest, instalments, first_instalment_on, interest_method, actual_interest_by_ya }`. `deposit + amount_financed` must equal `cost`. `interest_method` is `straight_line` or `actual`. `actual_interest_by_ya` is a list of `{ ya, interest }` from the finance company statement, required when `interest_method` is `actual`. Both financed types share these terms so repayments can be split into principal and interest. |
| `small_value_claim` | Boolean. Allowed only when `cost` ≤ RM2,000 and financing is not hire-purchase. |
| `depreciation` | `{ method: "straight_line", useful_life_years }`. Defaults: motor vehicle 5, ICT 3, plant and machinery 5, heavy machinery 5, office equipment 5, furniture 10, other 5. Residual value 0. |
| `opening_position` | Optional, for assets acquired before the first YA in EasyInvoice: `first_ya`, `qualifying_cost_to_date`, `allowances_claimed_to_date`, `residual_expenditure`, `accumulated_depreciation`, `hp_principal_outstanding` |
| `disposal` | Optional: `date`, `proceeds` (≥ 0), `kind` (`sold`, `scrapped`, `written_off`) |
| `vault_file_id`, `source_ledger_line_id` | Optional evidence links |
| `notes` | Optional |

### Usage profile

| Field | Rule |
|-------|------|
| `id` | UUID |
| `name` | Required |
| `kind` | `vehicle`, `phone`, `internet`, `home_office`, `laptop`, `other` |
| `asset_id` | Optional. Registering a `motor_vehicle` or `ict` asset creates a linked profile. |
| `years` | List of `{ ya, method, business_pct, odometer_start, odometer_end, business_km, basis_note, vault_file_id }` |

`method` is `declared` or `odometer`. With `odometer`, `business_pct = round(business_km / (odometer_end − odometer_start) × 100, 2)`; `business_km` must not exceed the distance driven. `business_pct` is 0–100.

### Ledger line additions

| Field | Rule |
|-------|------|
| `usage_profile_id` | Optional link |
| `business_pct_override` | Optional 0–100. Overrides the profile for this line. |
| `asset_id` | Optional. Required on `hp_instalment` lines; optional on `capital_purchase` lines (unlinked lines block the pack). |
| `non_deductible_reason` | Optional: `fine`, `private`, `capital`. The amount stays in the books and is added back in the tax computation. |

New ledger `kind`: `hp_instalment` ("Financing instalment", used for hire-purchase and bank loans). Each line is one instalment. The engine splits it into principal and interest.

### YA file additions

| Field | Rule |
|-------|------|
| `capital_allowance` | Derived from the register. No longer an input. |
| `capital_allowance_manual_override` | Holds a value typed before this change. Used, marked unverified, while the register has no assets for the YA. |
| `unabsorbed_ca_brought_forward` | MYR ≥ 0. User-entered for the first YA in EasyInvoice; carried forward automatically afterwards. |

### Form B books

`opening_assets` is used only when the register has no assets. When both exist and differ, the statements page warns.

---

## 4. Engine (`packages/tax/src/assets/`)

Pure functions. No UI or storage.

### Rate table (`ya2026.ts`)

| Class | IA | AA |
|-------|----|----|
| `motor_vehicle`, `heavy_machinery` | 20% | 20% |
| `plant_machinery` | 20% | 14% |
| `office_equipment`, `furniture`, `other` | 20% | 10% |
| `ict` | 40% | 20% |

Also in the table:

- Vehicle cap: RM100,000 when `condition` is `new` and total cost ≤ RM150,000; otherwise RM50,000. No cap when `commercial_licensed`.
- Small value asset: RM2,000 per asset; RM20,000 total per YA
- Default useful lives
- `employee_travel_allowance_exemption`: the YA's exempt limit for petrol, travel, and toll allowances for official duties. Filled from the LHDN source in build step 1. The guidance text reads it from the table.
- Company-only ACA and e-invoicing ICT rates, flagged `individuals: false`

A later YA adds a table; no code change.

### `qualifyingCost(asset, ya)`

- Cash: full `cost` in the YA of `acquired_on`
- Hire-purchase: `deposit` in the YA of `acquired_on`, plus the principal portion of instalments **actually paid** in each YA (Public Ruling 5/2014 paragraph 10.1.2). Paid instalments are the YA's `hp_instalment` ledger lines for the asset. `straight_line`: principal = line amount − `total_interest / instalments`. `actual`: principal = the YA's instalment total − `actual_interest_by_ya`. Cumulative principal is limited to `amount_financed`. When no instalments are recorded, the schedule is shown as expected but not claimed, and a missed-claim warning asks the user to record them.
- Bank loan: full `cost` in the YA of `acquired_on`; instalments only reduce the liability and produce interest
- Opening position: cost already in `qualifying_cost_to_date` is not counted again
- Capped non-commercial vehicle: each YA's amount × `cap / cost`

### `capitalAllowanceForYear(asset, ya)`

Returns `{ qualifying_cost_this_year, ia, aa, small_value, business_pct, claimable, residual_brought_forward, residual_carried_forward, balancing_allowance, balancing_charge, warnings }`.

- IA = rate × this YA's qualifying cost
- AA = rate × cumulative qualifying cost to date, limited to the residual after IA
- No IA or AA in the YA of disposal (paragraph 10 ownership test)
- Small value claim = full qualifying cost, subject to the YA cap in `assetYearSummary`
- `claimable = (ia + aa + small_value) × business_pct / 100`
- `residual_carried_forward` reduces by the full allowance, not only the business share (Public Ruling 5/2014 paragraph 13)
- Disposal: disposal value = `proceeds × cap / cost` for capped vehicles, otherwise `proceeds`. Shortfall below residual = balancing allowance; excess = balancing charge, limited to allowances made (paragraph 37). Both scaled by `business_pct`.
- Disposal within two years of `acquired_on`: warning only

### `depreciationForYear(asset, ya)`

Straight-line by months owned in the YA, from the month of acquisition to the month of disposal. Returns `{ charge, accumulated, net_book_value, disposal_gain_or_loss }`. Disposal gain or loss = `proceeds − net_book_value` at the disposal date.

### `hirePurchaseForYear(asset, ya, ledger)`

Returns `{ principal_paid, interest, opening_liability, closing_liability, due_within_12_months, due_after_12_months, instalments_expected, instalments_recorded, mismatch }`.

- `straight_line`: interest per instalment = `total_interest / instalments`
- `actual`: interest for the YA from `actual_interest_by_ya`
- Recorded instalments are the YA's `hp_instalment` lines with this `asset_id`. A count or total that differs from the schedule sets `mismatch`.

### `assetYearSummary(assets, ledger, ya)`

Totals for statements and computation: additions at cost, disposals, depreciation, disposal gains and losses, claimable capital allowance, balancing allowances and charges, closing cost and accumulated depreciation by class, hire-purchase liability split, hire-purchase interest (business share), and capital introduced.

Small value claims are summed across assets in `acquired_on` order. An asset whose cost would take the YA total above RM20,000 reverts to normal rates as a whole; later smaller assets that still fit keep the claim. The register marks reverted assets.

### Business share resolution for assets

The asset's linked usage profile gives `business_pct` for the YA. With no entry for the YA, the latest earlier entry applies and the share is flagged "not confirmed for this YA". An asset with no linked profile is 100% business.

### `computeTax` change

Today `rawProfit = business_income − business_expenses − capital_allowance`, which lets capital allowance create a loss that reduces employment income. New order:

1. `adjusted_income` = net profit per accounts + depreciation + disposal losses + non-deductible items − disposal gains
2. Add balancing charges; deduct balancing allowances
3. `ca_available` = `unabsorbed_ca_brought_forward` + this YA's claimable capital allowance
4. `ca_used` = `min(ca_available, max(adjusted_income, 0))`
5. `statutory_business_income` = adjusted income − `ca_used`
6. `unabsorbed_ca_carried_forward` = `ca_available − ca_used`
7. Only a negative `adjusted_income` is an adjusted business loss available against aggregate income

`TaxComputationInput` gains `depreciation`, `disposal_losses`, `disposal_gains`, `non_deductible`, `balancing_charge`, `balancing_allowance`, `unabsorbed_ca_brought_forward`. `TaxComputationResult` gains `adjusted_income`, `ca_used`, `statutory_business_income`, `unabsorbed_ca_carried_forward`.

---

## 5. Usage profiles and running costs

### Share resolution

For a ledger line: `business_pct_override` if set; else the linked profile's `business_pct` for the line's YA; else 100. A line with no override or profile under `motor_vehicle_expenses` or `telephone_and_internet` is flagged "business share not confirmed".

- `business_amount = amount × pct / 100`
- `private_amount = amount − business_amount`

Changing a profile percentage updates every linked line.

### Linking

Saving or categorising a line under `motor_vehicle_expenses` links the only `vehicle` profile, or asks when there are several. `telephone_and_internet` does the same for `phone` and `internet` profiles. OpenAI may suggest a profile; it never sets one without confirmation.

### Vehicle cost treatment

| Cost | Treatment |
|------|-----------|
| Petrol, toll, parking, servicing, tyres, repairs, car wash | Business share is an expense |
| Road tax, insurance | Business share is an expense; no capital allowance |
| Hire-purchase or loan interest | Business share is an expense, from the engine |
| Hire-purchase principal | Reduces the liability and forms qualifying cost |
| Traffic or parking fine (saman) | `non_deductible_reason: fine`; added back in full |
| Number-plate bidding, optional accessories | Private; no expense, no capital allowance |
| Major upgrade | Assistant suggests registering a separate asset |

### Accounts and tax treatment

- P&L expense = business share
- Private share paid from business cash = drawings
- Depreciation is charged in full in the accounts. The tax computation adds back all depreciation and deducts capital allowance × business share.

### Other profiles

Phone, internet, home office, and laptop use the same mechanism. The profile records the basis, for example "1 of 4 rooms used only as an office", and an optional evidence file.

### Form BE users

When a user without business income adds a car or petrol cost, the app explains:

- Commuting petrol is not deductible
- An employer petrol or travel allowance may be partly exempt for official duties, up to `employee_travel_allowance_exemption` for the YA; check the EA form
- An employer-provided car appears as a benefit-in-kind amount on the EA form; nothing extra is entered

### Lifestyle relief prompt

When a phone, internet, or laptop profile has a private share and `lifestyle` relief has room, the dashboard asks the user to check whether the private part qualifies. It is never applied automatically. Build step 5 confirms the eligibility wording against the YA 2026 relief schedule before the prompt ships.

---

## 6. Statements

### Profit and loss

1. Sales
2. Expenses by head, business share only
3. Hire-purchase and loan interest, business share
4. Depreciation by asset class
5. Disposal loss or (gain)
6. Net profit

### Balance sheet

- Non-current assets: cost, less accumulated depreciation, equals net book value, by class
- Current assets: trade debtors, cash at bank
- Current liabilities: trade creditors, bank overdraft, hire-purchase due within 12 months
- Non-current liabilities: hire-purchase due after 12 months, bank loans
- Capital

### Capital account

Opening capital + capital introduced + net profit − drawings = closing capital.  
Drawings = cash drawings + private share of costs paid from business cash.

### Closing cash

Opening cash + business income + capital introduced in cash + disposal proceeds − gross expenses paid − cash asset purchases − hire-purchase deposits paid from business − instalments paid − cash drawings.

Every movement has an equal entry elsewhere, so assets = liabilities + capital. A remaining difference comes from user-entered balances. `booksBalanceHint` adds causes such as "an asset paid personally is not marked `paid_from: personal`".

### Tax computation

1. Net profit per accounts
2. Add: depreciation, disposal losses, non-deductible items
3. Less: disposal gains
4. Adjusted business income
5. Add: balancing charges; less: balancing allowances
6. Less: capital allowance (brought forward plus current), limited to income
7. Statutory business income
8. Unabsorbed capital allowance carried forward

Then aggregate income, donations, reliefs, and tax as today.

### Working papers

| Schedule | Columns |
|----------|---------|
| Capital allowance (per asset) | Asset, class, cost, qualifying cost after cap, residual b/f, IA, AA, small value, business %, claimable, residual c/f |
| Fixed assets (per class) | Cost b/f, additions, disposals, cost c/f; accumulated depreciation b/f, charge, disposals, c/f; net book value |
| Hire-purchase (per asset) | Opening liability, principal paid, interest, closing liability, within 12 months, after 12 months |
| Usage | Profile, business %, method, basis, evidence, private amount to drawings |

The trial balance adds fixed assets at cost, accumulated depreciation, depreciation, hire-purchase creditor, hire-purchase interest, and capital introduced.

`packages/pdf/src/templates/TaxStatements.tsx` renders the new schedules. The MyTax field map takes adjusted income, capital allowance, balancing adjustments, and statutory income from the new computation.

---

## 7. Guidance

### Asset assistant

Opens from `/tax/assets`, wizard step 4, and a ledger "Add to asset register?" suggestion (prefilled from the line). One question per screen:

1. What did you buy → asset class, with examples
2. Whose name → ownership. `spouse_or_family` and `sdn_bhd` end the flow with an explanation.
3. Vehicles: new, used, or reconditioned; commercial licence
4. Price checklist: what to include and exclude; the vehicle cap shown with the user's figures
5. Payment: cash, bank loan, or hire-purchase with agreement figures
6. Paid from the business account or personally
7. Business share and its basis: declared percentage or odometer readings. Explains that LHDN commonly treats about one-third of a private car's use as private when no log exists.
8. RM2,000 or less: small value claim or normal rates. The engine computes both; the assistant recommends one (normal rates when the YA shows a loss or unabsorbed CA).
9. Preview: capital allowance this YA, lifetime total, estimated tax effect, private share, and book entries

Every field has a "Why does this matter?" note citing Public Rulings 5/2014, 6/2015, or 4/2026.

### Missed-claim checks (`packages/tax/src/assets/missedClaims.ts`)

Each finding: `id`, `severity` (`blocking` or `warning`), `estimated_tax_effect` (RM, at the marginal rate from the computation), message, and fix action.

| Check | Severity |
|-------|----------|
| `capital_purchase` line not linked to an asset | Blocking |
| Hire-purchase asset missing agreement figures | Blocking |
| Asset with ownership that cannot be claimed | Blocking |
| Prior-year asset with residual expenditure but no business share this YA | Warning |
| Business expense line looks capital (over RM2,000 or OpenAI flag) | Warning |
| Vehicle registered but no petrol, road tax, or insurance lines this YA | Warning |
| Hire-purchase instalments recorded differ from the schedule (unrecorded instalments are not claimed) | Warning |
| Motor vehicle or phone and internet lines without a profile | Warning |
| Business share has no log, or a non-commercial vehicle above 80% | Warning |
| Asset ≤ RM2,000 on normal rates while small value room remains | Warning |
| Prior YA had an adjusted loss but `unabsorbed_ca_brought_forward` is 0 | Warning |
| Fine recorded as a deductible expense | Warning |
| `capital_allowance_manual_override` in use | Warning |
| Private phone, internet, or laptop share with lifestyle relief room | Warning |

Blocking findings join `packReadiness.missing`; warnings join `packReadiness.warnings`. The dashboard shows "Possible money left on the table: about RM X" with a link to the list.

### Guide chapter

`TaxBusinessBooksGuide` gains a "Vehicles and assets" chapter with a worked example: a new RM120,000 car on hire-purchase, 70% business use, showing the cap, yearly allowance, interest, depreciation, drawings, and the tax computation.

### OpenAI

The categoriser response gains `capital_candidate: { asset_class, confidence } | null` and `usage_profile_kind | null`. The ledger shows them as suggestions; each needs user confirmation.

---

## 8. Storage

### Local mode

| Snapshot key | File |
|--------------|------|
| `taxAssets` | `data/tax-assets.json` |
| `taxUsageProfiles` | `data/tax-usage-profiles.json` |

Added to `vite-plugin-local-data.ts`, browser fallback keys in `taxStorage.ts`, `localBackupZip.ts`, `localBackupManifest.ts`, and `localBackupCounts.ts` (labels "Assets" and "Usage profiles"). Older snapshots and backups without these keys load as empty lists.

### Cloud mode

One migration:

- `tax_assets` and `tax_usage_profiles`, scoped by `organization_id`, same row-level security and `updated_at` trigger as `tax_books`. Nested fields (`vehicle`, `financing`, `depreciation`, `opening_position`, `disposal`, `years`) are `jsonb`.
- `tax_ledger_lines`: `usage_profile_id`, `business_pct_override`, `asset_id`, `non_deductible_reason`
- `tax_years`: `unabsorbed_ca_brought_forward`, `capital_allowance_manual_override`

### Existing data

- An existing `capital_allowance` value moves to `capital_allowance_manual_override`
- Existing `capital_purchase` lines become "not linked" findings with an assistant shortcut

---

## 9. Screens

| Route or surface | Change |
|------------------|--------|
| `/tax/assets` | New. Tabs: Asset register, Usage profiles. Header link shown for Form B. |
| Asset assistant | Modal from `/tax/assets`, wizard step 4, ledger suggestion |
| `/tax/ledger` | Business/private split, profile picker, 100% override, `hp_instalment` kind, capital suggestion chip |
| `/tax/wizard` step 4 | Asset sub-step replaces the single "equipment and assets bought" amount |
| `/` dashboard | Missed-claim card |
| `/tax/statements`, PDF | New schedules and tax computation layout |

---

## 10. Errors

- Saving an asset with `spouse_or_family` or `sdn_bhd` ownership is refused with the explanation
- `small_value_claim` on an asset over RM2,000 or on hire-purchase is refused
- Odometer end below start, or business km above distance driven, is refused
- `business_pct` outside 0–100 is refused
- Disposal date before `acquired_on` is refused
- Failed save keeps the form filled and shows the error

---

## 11. Testing

### `packages/tax`

- Public Ruling 6/2015 Example 4: commercial vehicle on hire-purchase, qualifying cost RM110,300, deposit RM15,000, total interest RM9,600 over 48 instalments (RM2,185 each, last RM2,205), instalments recorded as ledger lines; IA, AA, and residual for each YA match the ruling
- Hire-purchase YA with no recorded instalments claims only the deposit and raises the missed-claim warning
- ACCA example: RM140,000 new non-commercial car. Cash purchase capped at RM100,000 (IA RM20,000). Hire-purchase principal scaled by 100,000 / 140,000. Disposal for RM20,000 gives a disposal value of RM14,286 and the stated balancing charge.
- Public Ruling 4/2026 small value example; RM20,000 cap overflow to normal rates; balancing charge on disposal limited to allowances made
- Business share scales claimable allowance and balancing adjustments but not residual expenditure
- Disposal within two years produces a warning and no clawback
- Depreciation part-years and disposal gain or loss
- Hire-purchase straight-line and actual interest; instalment mismatch detection
- `computeTax`: capital allowance limited to adjusted income; excess carried forward; an allowance-only loss does not reduce employment income; a genuine adjusted loss does
- Each missed-claim rule fires and stays silent on its fixtures
- Balance sheet balances exactly for: car paid from business cash; car on hire-purchase with deposit paid personally; mid-year disposal; asset brought in through `opening_position`

### `apps/web`

- Older snapshot and backup without asset keys load
- Backup and restore round-trip includes the new files
- Ledger split values match the engine
- Existing tax, invoice, self-billed, and backup tests stay green

---

## 12. Build order

Each step has its own implementation plan and leaves the app working.

1. Engine, YA 2026 rate table (including `employee_travel_allowance_exemption` from the LHDN source), and the `computeTax` change
2. Storage, `/tax/assets`, and the asset assistant
3. Usage profiles, ledger split, drawings, and `hp_instalment`
4. Statements, working papers, PDF, and field map
5. Missed-claim checks, readiness, dashboard card, OpenAI suggestions, lifestyle prompt wording, and the guide chapter
