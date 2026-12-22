# EasyInvoice — Self-Billed Invoice Design

**Date:** 2026-12-22  
**Status:** Draft — pending user review  
**References:**
- IRBM e-Invoice Specific Guideline, version 4.7 (20 April 2026), section 8 and Appendix Table 1
- MyInvois SDK, Self-Billed Invoice v1.1, document type code `11`

---

## 1. Summary

EasyInvoice will add a separate **self-billed invoice** module. The user’s business is the **buyer and issuer**. The other party is the **supplier**. The module captures and validates the LHDN fields required to prepare a MyInvois self-billed invoice (type `11`), then previews and downloads a PDF.

The user submits the prepared invoice on the MyInvois portal. This version does not call the LHDN API, apply a digital signature, or store an IRBM UUID, validation link, or QR code.

### Goals

- Issue a type `11` self-billed invoice from a dedicated screen, list, store, and PDF
- Support four supplier types: Malaysian business, foreign business, Malaysian individual, foreign individual
- Validate LHDN identity, classification, tax, and total rules before PDF download
- Keep existing proforma, invoice, and receipt behaviour unchanged

### Non-goals

- Self-billed credit note (`12`), debit note (`13`), or refund note (`14`)
- MyInvois JSON or XML upload file
- Live MyInvois API submission, digital signature, UUID, validation link, or QR code
- Consolidated self-billed invoices
- Changing the existing Documents list, editor, or PDF templates

---

## 2. Decisions

| Topic | Choice |
|-------|--------|
| Output | Validated form and PDF; user submits on MyInvois |
| Issuer | Saved business is the buyer |
| Counterparty | Supplier, stored separately from buyers |
| Document scope | Self-billed invoice only (type `11`) |
| Supplier coverage | All four supplier types |
| Structure | Separate module: own routes, storage, numbering, and PDF |
| Persistence | Local storage key plus local file backup; separate Supabase table when cloud is configured |
| Numbering | Own prefix and counter, default `SBI-0001` |

---

## 3. Architecture

### Screens

| Route | Purpose |
|-------|---------|
| `/self-billed` | List saved self-billed invoices |
| `/self-billed/new` | Create a self-billed invoice |
| `/self-billed/:id` | Edit a saved self-billed invoice |

- Home page gains **Create Self-Billed Invoice**.
- Header navigation gains **Self-billed**.
- Self-billed invoices do not appear on `/documents`.

### Code boundaries

| Unit | Responsibility |
|------|----------------|
| `packages/shared` self-billed types, schema, identity rules, totals | Validate and calculate without UI |
| `apps/web` self-billed pages, editor, preview, storage | Create, save, list, and download |
| `packages/pdf` self-billed template | Render the PDF |
| Business profile | Buyer identity used to prefill the invoice |
| Supplier catalog | Saved suppliers, separate from buyers |

Existing document kinds, schemas, and PDF templates are not extended with self-billed fields.

### Storage

**Local mode**

- Invoices: `easy-invoice-local-self-billed`
- Suppliers: `easy-invoice-local-suppliers`
- Numbering lives on the business profile: `self_billed_prefix` (default `SBI`) and `next_self_billed_number` (default `1`)
- The local file snapshot and `BROWSER_KEYS` include both new keys so `pnpm dev` backup covers them
- An older snapshot without these keys loads as empty lists

**Cloud mode**

- New table `self_billed_invoices`, scoped by `organization_id`, with the same row-level security pattern as `documents`
- Line items stored as JSON on the invoice row
- New table `suppliers`, scoped by `organization_id`
- In cloud mode, the buyer profile and self-billed prefix and counter are stored on `organization_settings`
- In local mode, the buyer profile and self-billed prefix and counter are stored on the saved business

### Numbering

- Blank number on the first save, including a draft save, assigns the next value, for example `SBI-0001`, then increments the counter
- A manually entered number is kept and must be 1 to 50 characters
- PDF filename: `[Number]-[Issue Date].pdf`, for example `SBI-0001-2026-12-22.pdf`

---

## 4. Data model

### Invoice

| Field | Rule |
|-------|------|
| `number` | Required to download PDF; max 50 characters |
| `issue_date` | Required; `YYYY-MM-DD` |
| `currency` | Required; ISO 4217; default `MYR` |
| `exchange_rate` | Required and greater than 0 when currency is not `MYR`; stored as `1` when currency is `MYR` |
| `scenario` | One of the scenarios in section 5 |
| `supplier_reference` | Optional; supplier’s invoice, bill, or receipt number |
| `payment_mode` | Optional |
| `payment_terms` | Optional |
| `status` | `draft` or `ready` |
| `buyer` | Snapshot of buyer fields at save time |
| `supplier` | Snapshot of supplier fields at save time |
| `line_items` | At least one item to download PDF |
| totals | Calculated; see section 6 |

A draft may be saved with incomplete fields. PDF download requires `ready` validation to pass. A successful validated save sets status to `ready`.

### Buyer

Taken from the selected business and editable on the invoice. The saved values are copied onto the invoice so later profile edits do not change an issued PDF.

| Field | Rule |
|-------|------|
| Name | Required |
| TIN | Required; 1 to 14 characters |
| Registration number | Required; business registration number; max 20 characters |
| SST registration number | Required; `NA` if not SST-registered |
| Email | Optional |
| Contact number | Required |
| Address line | Required |
| City | Required |
| Postcode | Required |
| State | Required; LHDN state code `01` to `16` when country is `MYS`; `17` when the country is not `MYS` |
| Country | Required; ISO 3166-1 alpha-3; default `MYS` |

Existing business fields map as follows on first use: `name` → name, `tax_id` → TIN, `email` → email, `phone` → contact number, `address` → address line. Registration number, SST, city, postcode, state, and country start empty and must be completed before PDF download.

### Supplier

| Field | Rule |
|-------|------|
| Supplier type | Required: `malaysian_business`, `foreign_business`, `malaysian_individual`, `foreign_individual` |
| Name | Required |
| TIN | Required after the identity rules in section 5 are applied; 1 to 14 characters |
| ID type | `BRN`, `NRIC`, `ARMY`, or `PASSPORT` |
| ID number | Required after the identity rules in section 5 are applied |
| SST registration number | Required; `NA` if not SST-registered |
| Tourism tax registration number | Required; `NA` if the supplier is not a tourism-tax registrant |
| MSIC code | Required; 5 digits; `00000` if unavailable |
| Business activity | Required; `NA` if unavailable |
| Email | Optional |
| Contact number | Required |
| Address line, city, postcode, state, country | Same rules as the buyer address |

### Line item

| Field | Rule |
|-------|------|
| Classification code | Required; 3-digit IRBM code |
| Description | Required; max 300 characters |
| Quantity | Required; greater than 0 |
| Unit price | Required; 0 or greater |
| Discount percent | 0 to 100; default 0 |
| Tax type | Required; see section 6 |
| Tax rate percent | Required when tax type is a percentage tax; 0 to 100 |
| Exemption reason | Required when tax type is `E` |

---

## 5. Supplier identity and scenario rules

Identity rules follow the e-Invoice Specific Guideline, section 8 and Appendix Table 1. The form applies the general value when the user leaves the matching field blank and the rule allows it. The applied value is stored and printed.

### Malaysian business

- TIN is required and must be the supplier’s TIN
- Business registration number is required
- ID type is `BRN`

### Foreign business

- If TIN is blank, store `EI00000000030`
- If registration number is blank, store `NA`
- ID type is `BRN`

### Malaysian individual

The supplier may provide TIN, MyKad / MyTentera, or both.

| Provided | Stored TIN | Stored ID |
|----------|------------|-----------|
| TIN only | The TIN | `000000000000` |
| MyKad / MyTentera only | `EI00000000010` | The MyKad / MyTentera number |
| Both | The TIN | The MyKad / MyTentera number |

ID type is `NRIC` for MyKad and `ARMY` for MyTentera. At least one of TIN or identification number is required.

### Foreign individual

| Provided | Stored TIN | Stored ID |
|----------|------------|-----------|
| TIN only | The TIN | `000000000000` |
| TIN and passport / MyPR / MyKAS | The TIN | The identification number |
| Passport / MyPR / MyKAS only | `EI00000000030` | The identification number |

Passport uses ID type `PASSPORT`. MyPR and MyKAS use ID type `NRIC`. A foreign individual with neither TIN nor identification number fails validation.

### Scenarios and suggested classification

The scenario sets the default classification on new line items. The user may change the code on each line. Every line must still have a 3-digit code.

| Scenario | Default code |
|----------|--------------|
| E-commerce | `009` |
| Betting and gaming payout | `033` |
| Importation of goods | `034` |
| Importation of services | `035` |
| Other self-billed, including individuals, interest, insurance, dividends, and capital returns | `036` |
| Monetary payment to agents, dealers, or distributors | `037` |
| Non-monetary payment to agents, dealers, or distributors | `045` |

---

## 6. Tax and totals

### Tax types

| Code | Meaning |
|------|---------|
| `01` | Sales tax |
| `02` | Service tax |
| `03` | Tourism tax |
| `04` | High-value goods tax |
| `05` | Sales tax on low value goods |
| `06` | Not applicable |
| `E` | Tax exemption |

- For `01` to `05`, tax amount = taxable amount × tax rate / 100
- For `06`, tax rate and tax amount are 0
- For `E`, tax amount is 0 and exemption reason is required

### Line calculation

1. Gross = quantity × unit price
2. Discount amount = gross × discount percent / 100
3. Taxable amount = gross − discount amount
4. Tax amount from the tax type rules
5. Line total including tax = taxable amount + tax amount

### Invoice totals

| Total | Calculation |
|-------|-------------|
| Total excluding tax | Sum of line taxable amounts |
| Total tax amount | Sum of line tax amounts |
| Total including tax | Total excluding tax + total tax amount |
| Total payable amount | Total including tax |

Amounts are rounded to 2 decimal places. Negative quantity, price, discount, or tax rate fails validation.

When currency is not `MYR`, the PDF also shows the exchange rate and the payable amount in MYR, calculated as payable amount × exchange rate.

---

## 7. Editor, preview, and PDF

### Editor

Split layout: form on the left, live preview on the right.

Form order:

1. Buyer, prefilled from the selected business
2. Supplier, from the saved supplier list or a new entry; supplier type controls the TIN and ID fields
3. Invoice details: number, issue date, currency, exchange rate, scenario, supplier reference, payment mode, payment terms
4. Line items
5. Totals

Actions: **Save draft** stores incomplete data. **Save** runs full validation and marks the invoice ready. **Download PDF** and **Print** validate the current form, save it as ready when validation passes, then produce the PDF.

### Settings

- Business profile: the buyer LHDN fields in section 4, plus self-billed prefix and next number
- Self-billed list page: manage saved suppliers

### PDF

One dedicated template. Title: **SELF-BILLED INVOICE**. The PDF shows:

- Type code `11`
- Invoice number and issue date
- Buyer block and supplier block, including TIN, ID, SST, MSIC, contact, and address
- Line items with classification, description, quantity, unit price, discount, tax type, tax amount, and line total
- The four invoice totals, plus MYR equivalent when currency is not `MYR`
- Footer: “Prepared for submission to MyInvois. IRBM validation, unique identifier, and QR code are issued by the MyInvois portal. The issue date and time submitted to MyInvois must be the submission date and time.”

The existing Classic, Minimal, and Modern templates are unchanged.

---

## 8. Validation and errors

PDF download and **Save** as ready run full validation. Each failure is shown next to its field, and the first failure is summarised in a toast.

| Check | Failure |
|-------|---------|
| Buyer name, TIN, registration number, SST, contact, address | Missing value |
| Supplier name, contact, address, SST, tourism tax number, MSIC, business activity | Missing value |
| Supplier identity | Does not match the rules in section 5 |
| MSIC | Not exactly 5 digits |
| Classification | Not exactly 3 digits |
| Line items | None present, or a line is missing description, classification, or tax type |
| Tax type `E` | Exemption reason missing |
| Currency other than `MYR` | Exchange rate missing or not greater than 0 |
| Amounts | Negative value |
| Number | Empty on PDF download, or longer than 50 characters |

Other errors:

- Failed cloud save: show the error and keep the form contents
- Delete: confirm before removing the invoice
- Missing invoice id: show a not-found message and a link back to `/self-billed`

---

## 9. Testing

Unit tests in `packages/shared`:

- Malaysian business requires TIN and registration number
- Foreign business fills `EI00000000030` and `NA`
- Malaysian individual: TIN only, MyKad only, and both
- Foreign individual: TIN only, identification only, and both
- Foreign individual with neither TIN nor identification fails
- MSIC must be 5 digits; classification must be 3 digits
- Tax type `E` requires a reason; tax type `06` produces zero tax
- Totals for discount and mixed tax lines
- Non-MYR invoice requires an exchange rate

Existing shared tests for proforma, invoice, and receipt continue to pass.

Manual check:

- Create, save, reopen, and download a PDF for each of the four supplier types
- Confirm `/documents` still lists only proforma, invoice, and receipt
- Confirm a draft can be saved with missing fields, and PDF download is blocked until those fields are complete

---

## 10. Out of scope follow-ups

These can be designed later without changing the type `11` invoice record:

- Self-billed credit, debit, and refund notes linked to the original invoice
- MyInvois JSON export
- Portal submission, digital signature, and validated QR code
