# EasyInvoice — Self-billed expense import

**Date:** 2026-12-22  
**Status:** Draft — pending user review  
**Overrides:** Section 6 of `docs/superpowers/specs/2026-12-22-malaysia-individual-tax-design.md` for self-billed invoices. Income import of self-billed invoices stays excluded. Ready self-billed invoices may be imported as business expenses.

---

## 1. Summary

A Form B taxpayer can import a ready self-billed invoice from `/tax/ledger` as a business expense. The app generates the self-billed PDF, stores it in the tax vault as classified business-expense evidence, and links that file to the ledger line. The user does not download the PDF first.

Self-billed invoices stay out of business-income import. Invoice and receipt income import is unchanged. Manual vault upload remains available.

### Goals

- List ready YA 2026 self-billed invoices on the tax ledger for expense import
- Create one taxable `business_expense` line per imported invoice
- Store the generated PDF in the vault and link it so the pack does not warn that the receipt is missing
- Block drafts, other years, Form BE, and duplicate imports
- Roll back the import if PDF generation or vault storage fails

### Non-goals

- Importing self-billed invoices as business income
- Importing draft self-billed invoices
- Adding an Import to tax control on `/self-billed`
- Changing self-billed editors, lists, or the self-billed PDF template
- Live MyTax or LHDN filing

---

## 2. Placement

`/tax/ledger` keeps the existing **Import invoices and receipts** panel for business income.

A second panel, **Import self-billed expenses**, lists importable self-billed invoices. Each row shows the invoice number, issue date, and `total_payable_amount`, with an Import button.

The panel links to `/self-billed`. Empty state: `No ready self-billed invoices to import.`

Form BE shows `Self-billed expense import needs Form B. Select business income in the tax wizard before importing.` Import stays disabled until the YA file has business income selected.

---

## 3. Import rules

A self-billed invoice is importable when all of these are true:

- `status` is `ready`
- `issue_date` year is 2026
- no ledger line already has `source_document_id` equal to that invoice id
- the YA 2026 file has `has_business` true

Drafts, YA years other than 2026, and already imported invoices are omitted from the list. A direct import attempt still returns a clear error:

| Case | Result |
|------|--------|
| Draft | `Only ready self-billed invoices can be imported` |
| Issue year is not 2026 | `Only YA 2026 documents can be imported` |
| Form BE | `Self-billed expense import needs Form B. Select business income in the tax wizard before importing.` |
| Already imported | `Already imported`, with the existing ledger line id |

Amount is `total_payable_amount`. Description is `self-billed` plus the invoice number, for example `self-billed SBI-0001`. Date is the invoice `issue_date`.

The imported ledger line:

| Field | Value |
|-------|--------|
| `ya` | 2026 |
| `kind` | `business_expense` |
| `tax_treatment` | `taxable` |
| `source` | `invoice_import` |
| `source_document_id` | self-billed invoice id |
| `vault_file_id` | id of the stored PDF |
| `amount` | `total_payable_amount` |

Self-billed invoices live outside the ordinary documents catalog. The ledger page loads them from the existing self-billed list (local storage or `self_billed_invoices`).

---

## 4. Evidence file

Import generates the same self-billed PDF used by Download, without starting a browser download.

The PDF is stored through the existing tax upload path:

- YA folder `2026`
- category `business-expense`
- filename from the existing self-billed PDF filename helper
- vault record classified immediately: date, amount, description, and category `business-expense`

The ledger line `vault_file_id` points at that vault file. The dashboard and pack missing-receipt check treats the line as having evidence.

A successful import stores one PDF for that invoice. Duplicate import is blocked by the existing ledger line, so a second PDF is not stored.

---

## 5. Failure and rollback

Import order:

1. Check Form B, year, ready status, and duplicate
2. Generate the PDF
3. Upload and save the classified vault file
4. Save the ledger line with `vault_file_id`

If step 2 or 3 fails, no ledger line is saved. If step 4 fails after a new vault file was stored, that vault file and its upload are deleted. The user sees the failure message. A later retry can import again.

---

## 6. Unchanged behaviour

- Invoice → business income for `grand_total`
- Receipt → business income for `amount_paid` if present, otherwise `grand_total`
- Proforma invoices stay excluded
- Self-billed invoices stay excluded from income import
- Duplicate import stays blocked, with a link to the existing line
- Self-billed create, edit, list, and PDF download stay as they are
- Vault upload and classification stay available for other expense evidence

---

## 7. Testing

- Ready YA 2026 self-billed invoice is listed for expense import
- Draft, YA 2025, and already imported self-billed invoices are omitted
- Import builds a `business_expense` line for `total_payable_amount` with `source_document_id` and `vault_file_id`
- Form BE import is blocked
- Duplicate import is blocked
- Income import still lists invoices and receipts and still omits self-billed invoices
- Failed PDF or vault save leaves no ledger line
- Existing invoice, receipt, self-billed, and tax tests remain green

Browser check on local mode: with Form B selected, import a ready self-billed invoice from `/tax/ledger`, confirm the expense line, confirm the PDF appears in the vault as business expense, and confirm the pack does not warn that this line is missing a receipt.
