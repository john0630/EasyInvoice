# EasyInvoice

EasyInvoice is a Malaysia-focused workspace for resident individual tax records and small-business documents. The homepage is the YA 2026 tax dashboard. Proforma invoices, invoices, receipts, and self-billed invoices stay available under Documents and Self-billed.

Inspired by [Invoice Home](https://invoicehome.com/) with a focused scope: three document types, professional templates, optional cloud storage via Supabase, and a YA 2026 tax file for Form BE or Form B.

![EasyInvoice](apps/web/public/favicon.svg)

## Features

### Tax dashboard and filing pack

The homepage `/` is the YA 2026 tax dashboard. It monitors income mix, business expenses and result, taxable and exempt amounts, personal spending, relief used versus remaining, estimated chargeable income, estimated tax payable or refund, filing progress, and gaps to close.

Header navigation: **Home**, **Tax** (`/tax/wizard`), **Vault**, **Ledger**, **Documents**, **Self-billed**, **Settings**. **Statements** appears when the current YA file is Form B. Team remains available in cloud mode.

| Path | Form |
|------|------|
| Salaried resident, no business | Form BE |
| Sole proprietor | Form B |
| Salaried resident with sole-proprietor side income | Form B |

- **Tax wizard** (`/tax/wizard`) — first-time filing guide with clickable steps 1–7: about you, income, salary, business, other income, reliefs, and review
- **Vault** (`/tax/vault`) — upload and classify receipts, invoices, bills, EA forms, and bank statements
- **Ledger** (`/tax/ledger`) — income, expense, relief, and other lines; optional import of saved invoices and receipts as business income, and ready self-billed invoices as business expenses with the PDF stored in the vault. An OpenAI API key can be entered for this browser session to suggest expense heads and statement descriptions; suggestions are saved only after you accept them.
- **Statements** (`/tax/statements`) — Form B profit and loss, balance sheet, and capital account
- **MyTax pack** (`/tax/pack`) — tax computation, relief schedule, Form BE or Form B field map, statements when Form B applies, evidence index, and PCB / rebate / zakat summary

Filing output is a MyTax pack. The app does not submit the return. Log in to MyTax, open e-Filing, and enter the mapped figures.

Retention note: keep the file for 7 years.

### Document types

| Type | Purpose |
|------|---------|
| **Proforma invoice** | Cost estimate before work begins |
| **Invoice** | Payment request with due date and terms |
| **Receipt** | Proof of payment received |
| **Self-billed invoice** | Buyer-issued LHDN type 11 invoice, prepared for MyInvois submission |

### Editor & export

- Split-pane UI — form on the left, live preview on the right
- Three PDF templates: **Classic**, **Minimal**, **Modern**
- Download PDF or print from the browser
- PDF filename format: `[Document Number]-[Issue Date].pdf` (e.g. `INV-0001-2026-06-09.pdf`)
- Duplicate workflows: Proforma → Invoice → Receipt

### Numbering & currency

- Default currency: **MYR** (configurable)
- Custom **prefix** per document type (e.g. `INV`, `BILL`, `INV-MY`)
- Configurable **next number** counter for auto-assignment
- Optional manual document number in the editor

### Local mode (no setup)

Works immediately without a backend. With `pnpm dev`, records persist under `data/`:

- Multiple **business profiles** (From / seller)
- Saved **buyers** — pick from history or enter new
- Saved **line item descriptions** — autocomplete with price and tax
- Documents, settings, catalog, and tax records persist as JSON files
- **Settings → Backup** downloads a zip of local records and vault attachments, and can restore that zip after a disaster
- If the local file API is unavailable, JSON falls back to `localStorage`

Local tax JSON files:

- `tax-profile.json`
- `tax-years.json`
- `tax-ledger.json`
- `tax-vault.json`
- `tax-books.json`

Vault uploads are stored at `data/tax-uploads/{YA}/{category}/`. Allowed types: PDF, JPG, JPEG, PNG, WEBP. Maximum size: 10 MB per file. Binary uploads need the local file API or cloud Storage.

### Cloud mode (optional)

Connect [Supabase](https://supabase.com/) for:

- Sign up / sign in
- Cloud document storage with Row Level Security
- Organization settings and auto-numbering (database-backed)
- Team invites via magic link
- Logo upload to Supabase Storage

After migrations, cloud mode also stores:

- Tax tables: `tax_profiles`, `tax_years`, `tax_ledger_lines`, `tax_vault_files`, `tax_books`
- Private Storage bucket `tax-uploads` for vault files

---

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | Vite 6, React 19, TypeScript, Tailwind CSS |
| Validation | Zod, React Hook Form |
| PDF | `@react-pdf/renderer` |
| Tax rules | `@easy-invoice/tax` — YA 2026 tables, form routing, reliefs, computation |
| Backend (optional) | Supabase — Auth, PostgreSQL, Storage, RLS |
| Monorepo | pnpm workspaces |

---

## Quick start

### Prerequisites

- **Node.js** 20+
- **pnpm** 9+ (`corepack enable` if needed)

### Install

```bash
git clone <your-repo-url>
cd EasyInvoice
pnpm install
```

### Run in local mode

No environment variables required:

```bash
pnpm dev
```

Open [http://localhost:5173](http://localhost:5173).

A **Local mode** badge appears in the header. Documents, saved contacts, and tax records stay on this machine.

### Run with Supabase (cloud mode)

1. Create a project at [supabase.com](https://supabase.com/).
2. Copy the example env file:

   ```bash
   cp .env.example apps/web/.env
   ```

3. Set your project values in `apps/web/.env`:

   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```

4. Apply database migrations:

   ```bash
   npx supabase link --project-ref your-project-ref
   npx supabase db push
   ```

   This creates the invoice schema plus the tax tables and private `tax-uploads` bucket.

5. Start the dev server:

   ```bash
   pnpm dev
   ```

---

## Usage

### Prepare a YA tax file

1. Open the homepage tax dashboard. If no profile exists, choose **Start tax wizard**.
2. Complete the wizard: residency, income sources (Form BE or Form B), EA/EC figures, business books when Form B applies, other income, and reliefs.
3. Upload evidence in **Vault** and classify each file.
4. Review or add lines in **Ledger**. Saved invoices and receipts can be imported as business income. Self-billed invoices and manual expense lines can carry an optional expense head. Mark an expense as **Claimed** after the payer has been paid. The ledger records the claimed date and time. Unclaiming asks for confirmation first. To ask OpenAI to suggest or check a head, paste your API key on the ledger for this session only. Categorisation uses `pnpm dev` so the local proxy can reach OpenAI. Cloud users need `npx supabase db push` for the claimed columns.
5. For Form B, open **Statements** to review P&L, balance sheet, and capital account.
6. Open **MyTax pack**, generate the downloads, then log in to MyTax, open e-Filing, and enter the mapped figures. Keep the file for 7 years.

**Settings** includes a **Taxpayer profile** link to the wizard.

### Create a document

Invoice creation lives under **Documents**.

1. Open **Documents**.
2. Choose **+ Invoice**, **+ Proforma**, or **+ Receipt**.
3. Fill in seller, buyer, line items, and dates.
4. Preview updates in real time on the right.
5. Click **Save** to store the document.
6. Click **Download PDF** or **Print**.

Self-billed invoices are created from **Self-billed**. The editor has an optional **Expense head** for later ledger and statement categorisation.

### Local mode tips

| Task | Where |
|------|-------|
| Switch business (From) | Editor → saved business dropdown |
| Pick a saved buyer | Editor → Saved buyer dropdown |
| Reuse line items | Type or select from description autocomplete |
| Manage businesses | **Settings → Businesses** |
| Manage buyers & line items | **Settings → Buyers & Items** |
| Set currency, prefixes, counters | **Settings → Defaults** |
| Backup or restore local data | **Settings → Backup** |
| Taxpayer profile | **Settings → Taxpayer profile** |

### Document numbering

In **Settings → Defaults → Document numbering**:

- Set a **prefix** for each document type
- Set the **next number** (counter)

Leave the document number blank when saving a new document to auto-assign (e.g. `INV-0001`). Or enter a custom number in the editor.

---

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start Vite dev server (`apps/web`) |
| `pnpm build` | Production build for all packages |
| `pnpm test` | Run workspace tests, including `@easy-invoice/shared`, `@easy-invoice/tax`, and `@easy-invoice/web` |
| `pnpm lint` | Lint workspace packages |

---

## Project structure

```
EasyInvoice/
├── apps/
│   └── web/                 # Vite React SPA
│       └── src/
│           ├── components/  # Editor, preview, layout
│           ├── hooks/       # Auth, documents, local catalog
│           ├── lib/         # Supabase, local files, tax storage, PDF helpers
│           └── pages/       # Tax dashboard, wizard, vault, ledger, statements, pack, documents, self-billed, settings, team
├── packages/
│   ├── shared/              # Invoicing types, Zod schemas, calculations
│   ├── tax/                 # YA 2026 rules, form routing, reliefs, computation, statements, field map
│   └── pdf/                 # React-PDF templates, including statements and pack PDFs
├── data/                    # Local JSON snapshot and tax-uploads/
├── supabase/
│   └── migrations/          # PostgreSQL schema, RLS, triggers, tax tables
└── docs/superpowers/        # Design spec & implementation plan
```

---

## Deployment

### Frontend

```bash
pnpm build
```

Deploy the `apps/web/dist` folder to [Vercel](https://vercel.com/), [Netlify](https://www.netlify.com/), or any static host.

Set environment variables on the host:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

(Omit both to run as local-only; users’ data stays in the browser unless the local file API is available.)

### Database

Push migrations to your Supabase project on release:

```bash
npx supabase db push
```

---

## Supported currencies

MYR (default), USD, SGD, EUR, GBP, AUD, CAD, CNY, JPY, THB, IDR

---

## Privacy

- **Local mode:** Data stays on this machine. `pnpm dev` writes JSON under `data/` and vault files under `data/tax-uploads/`. Use **Settings → Backup** to download a zip of those files and to restore from that zip. If the local file API is unavailable, JSON falls back to the browser; clearing site data then removes those records.
- **Cloud mode:** Documents and tax records are stored in your Supabase project under organization-scoped Row Level Security. Vault files go to the private `tax-uploads` bucket.

---

## License

Private / unlicensed — add your license here if you plan to open-source the project.
