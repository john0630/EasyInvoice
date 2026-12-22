# EasyInvoice — OpenAI ledger categorisation

**Date:** 2026-12-22  
**Status:** Draft — pending user review  
**Overrides:** Form B statement grouping in the current statements builder, which groups business expenses by ledger or self-billed item description. Sales income stays grouped as Sales.

---

## 1. Summary

A Form B taxpayer can give the tax ledger an OpenAI API key for the current browser session. OpenAI then suggests an expense head and a statement description for each expense-like ledger line, and checks whether a head the user already chose is acceptable. Suggestions are saved only after the user accepts them.

Self-billed invoices and the ledger add-line form gain an optional expense-head dropdown. The user may leave the head blank. After import or manual entry, the ledger review can fill or amend it.

The OpenAI suggestion is working-paper help. It is not a tax-agent opinion, and the user remains responsible for the YA file.

### Goals

- Let the user paste an OpenAI API key on `/tax/ledger` and keep it in memory until reload
- Store an optional expense head and statement description on ledger lines
- Let the user choose an optional expense head on self-billed invoices and on manual ledger lines
- Use OpenAI on the ledger to categorise blank heads and to review chosen heads
- Group Form B P&L and trial-balance expenses by accepted expense head
- Move an accepted Capital purchase off P&L expenses and onto capital purchases / fixed assets

### Non-goals

- Storing the API key in `data/`, `localStorage`, settings, or Supabase
- OpenAI analyse on the self-billed editor, vault, or statements page
- Category fields on proforma invoices, invoices, or receipts
- OCR of vault files
- Automatic MyTax filing or licensed tax advice
- Changing invoice, receipt, or self-billed PDF templates

---

## 2. Decisions

| Topic | Choice |
|-------|--------|
| Key entry | Tax ledger page only |
| Key lifetime | Browser memory for this session; reload clears it |
| Category required? | No; blank is allowed |
| Documents that get a head | Self-billed invoices and the ledger add-line form |
| OpenAI review | Tax ledger only |
| Apply suggestions | User confirms each line before save |
| Capital purchase | Accepting it changes ledger `kind` to `capital_purchase` |
| Personal / non-claimable | Accepting it changes ledger `kind` to `personal` and `tax_treatment` to `non_claimable` |
| P&L grouping | Accepted `expense_head`; blank heads group as Uncategorised |
| Statement description | `statement_description` when set; otherwise current fallback |
| Model | `gpt-4o-mini` via Chat Completions, JSON object response |
| Call path | Browser `fetch` to `https://api.openai.com/v1/chat/completions` with the session key |

---

## 3. Expense heads

The dropdown, stored values, and OpenAI suggestions use this closed list:

| Stored value | Statement label |
|--------------|-----------------|
| `purchases` | Purchases |
| `motor_vehicle_expenses` | Motor vehicle expenses |
| `utilities` | Utilities |
| `rent` | Rent |
| `office_expenses` | Office expenses |
| `professional_fees` | Professional fees |
| `advertising` | Advertising |
| `travel` | Travel |
| `insurance` | Insurance |
| `repairs_and_maintenance` | Repairs and maintenance |
| `bank_charges` | Bank charges |
| `telephone_and_internet` | Telephone and internet |
| `other_expenses` | Other expenses |
| `capital_purchase` | Capital purchase |

Unknown heads are rejected on save and on OpenAI parse.

Guidance used in the OpenAI prompt, not as hard-coded classification:

- Capital purchase: an asset kept for the business, such as a motorcycle, vehicle, or equipment that should be capitalised
- Motor vehicle expenses: running costs such as fuel, toll, parking, or servicing
- Purchases: goods bought for resale or for use as trading stock
- Other expenses: only when no other head fits

---

## 4. Data model

### Ledger line

Existing fields stay. Two optional fields are added:

| Field | Rule |
|-------|------|
| `expense_head` | Empty, or one stored value from section 3 |
| `statement_description` | Empty, or a short nature-of-cost string, max 200 characters |

Older ledger JSON without these fields loads as empty head and empty statement description.

When `kind` is `capital_purchase`, `expense_head` is `capital_purchase`.  
When `kind` is `personal`, `expense_head` is empty.  
When `kind` is `business_expense`, `expense_head` may be empty or any head except that accepting `capital_purchase` also changes `kind`.

Local `tax-ledger.json` and cloud `tax_ledger_lines` both store the new fields. Cloud mode needs a migration adding nullable `expense_head` and `statement_description` text columns.

### Self-billed invoice

| Field | Rule |
|-------|------|
| `expense_head` | Optional; empty or one stored value from section 3 |

The field is stored on the invoice JSON in local mode and as a text column on `self_billed_invoices` in cloud mode. It is not printed on the self-billed PDF.

On import, if the invoice has an `expense_head`, the new ledger line copies it. If that head is `capital_purchase`, the imported line `kind` is `capital_purchase`. Otherwise the imported line stays `business_expense`. Import still does not call OpenAI.

### API key

The key lives only in ledger-page React state. It is not written to disk, browser storage, or the network except as the `Authorization` header on the OpenAI request.

---

## 5. Screens

### Tax ledger `/tax/ledger`

A session panel at the top of the page contains:

- Password input labelled **OpenAI API key**
- Help text: the key stays in memory until the page is reloaded
- **Analyse with OpenAI** for all YA 2026 expense-like lines
- Per-line **Analyse** on business expense, capital purchase, and personal lines

Analyse is disabled when the key is blank.

Each of those lines shows the expense-head label, or **Uncategorised** when blank. If `statement_description` is set, the line also shows that text.

The add-line form shows an optional **Expense head** dropdown when kind is `business_expense` or `capital_purchase`. Choosing head `capital_purchase` sets kind to `capital_purchase`. Choosing kind `capital_purchase` sets head to `capital_purchase`. Blank head remains allowed for `business_expense`.

After Analyse, each reviewed line shows a card:

- Current head, kind, and description
- Suggested head, statement description, and kind
- Whether the current head is valid
- Short reason
- **Accept**, **Keep current**, and editable suggested head and statement description

Accept writes the confirmed head and statement description. If the confirmed kind differs from the stored kind, Accept also updates `kind` and `tax_treatment`: `personal` uses `non_claimable`; `business_expense` and `capital_purchase` use `taxable`. Keep current leaves the stored line unchanged.

### Self-billed editor

An optional **Expense head** dropdown sits with the invoice details. Blank is allowed. There is no API key field and no Analyse button.

### Statements

P&L expenses and trial-balance expense accounts group by expense-head label. Lines with a blank head group as **Uncategorised**. Capital purchases stay out of P&L expenses and continue to feed fixed assets.

The self-billed expense schedule uses `statement_description` when set; otherwise it keeps the current item-text fallback.

If a motor-vehicle item is still a `business_expense`, the existing capital-expenditure compliance note still appears.

Income remains a single **Sales** group. Documents invoices and receipts are unchanged.

---

## 6. OpenAI request and response

Analyse sends one Chat Completions request per line, so a failed line does not discard other suggestions.

Each request includes:

- YA, date, amount, current kind, current expense head, ledger description
- Self-billed invoice number, supplier name, and item descriptions when the line was imported from a self-billed invoice
- The closed head list and the kind choices `business_expense`, `capital_purchase`, `personal`

The system prompt states that the task is Malaysia sole-proprietor Form B working-paper categorisation, not tax advice, and that the reply must be a JSON object with:

| Field | Rule |
|-------|------|
| `expense_head` | One stored value from section 3 |
| `statement_description` | Short nature of the cost |
| `suggested_kind` | `business_expense`, `capital_purchase`, or `personal` |
| `category_valid` | Boolean; false when the current head is blank or should be amended |
| `reason` | One or two sentences |

The app rejects a response that is not JSON, uses an unknown head, or uses a kind outside those three values. A rejected response does not change the ledger.

If `suggested_kind` is `capital_purchase`, `expense_head` must be `capital_purchase`. If `suggested_kind` is `personal`, the suggested head is ignored on Accept and the line becomes personal.

Batch Analyse runs lines sequentially. Successful cards stay visible if a later line fails.

---

## 7. Errors

| Case | Result |
|------|--------|
| Blank key | Analyse disabled; prompt to enter the key |
| OpenAI 401 or invalid key | Show the error; change no lines |
| Network failure | Show the error; keep current values |
| Invalid JSON or unknown head | Mark that line failed; keep current values |
| Reload | Key and unsaved cards disappear; accepted fields remain |
| Save failure after Accept | Show the error; keep the review card |

The page states that suggestions are working-paper help and that the user is responsible for the YA file.

---

## 8. Testing

- Older ledger JSON without the new fields loads with blank head and blank statement description
- Self-billed and manual ledger lines save with a blank expense head
- Self-billed import copies a chosen head onto the ledger line
- Import of head `capital_purchase` creates a `capital_purchase` ledger line
- Statements group expenses by head label and put blank heads under Uncategorised
- Accepting Capital purchase changes kind and removes the amount from P&L expenses
- Accepting personal sets kind `personal` and tax treatment `non_claimable`
- OpenAI JSON with an unknown head is rejected
- Analyse without a key does not call the API
- Existing invoice, self-billed, ledger, import, and statement tests remain green

Browser check on local mode: enter a session key on `/tax/ledger`, analyse the Yamaha Tracer 9 GT self-billed line, accept Capital purchase if suggested, confirm the line leaves P&L expenses, and confirm reload clears the key.

---

## 9. Build order

1. Expense-head list, ledger and self-billed fields, storage, and cloud migration  
2. Self-billed dropdown and ledger add-line dropdown  
3. Import copy of expense head, including capital-purchase kind  
4. Statements grouping and statement-description fallback  
5. Session key panel, OpenAI client, parse/validate, and review cards  
6. Tests, README note, and browser check  
