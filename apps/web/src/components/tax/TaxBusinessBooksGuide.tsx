import { useState } from "react";
import { Link } from "react-router-dom";
import type { StatementResult } from "@yisuan/tax";
import { AssetAssistant } from "@/components/tax/AssetAssistant";
import { WizardField, WizardHelp, wizardInputClass } from "@/components/tax/TaxWizardUi";
import { VehicleGuideExample } from "@/components/tax/VehicleGuideExample";
import { formatRm } from "@/lib/taxDashboard";
import {
  booksBalanceHint,
  suggestedOpeningCapital,
} from "@/lib/taxBusinessBooksGuide";
import type { BusinessYear } from "@/lib/taxBusinessYear";
import { parseAmount } from "@/lib/taxProfileDefaults";
import type { TaxBooks, TaxState } from "@/lib/taxStorage";

const BOOK_FIELDS: {
  key: keyof Omit<TaxBooks, "ya" | "closing_bank_balance">;
  label: string;
  hint: string;
  example: string;
}[] = [
  {
    key: "opening_cash",
    label: "Cash on 1 January",
    hint: "Money in the business bank account or cash box at the start of the year.",
    example: "If the Maybank business account showed RM8,200 on 1 Jan, enter 8200.",
  },
  {
    key: "opening_receivables",
    label: "Customers still owing you on 1 January",
    hint: "Unpaid invoices at the start of the year. Also called receivables.",
    example: "A customer still owed RM1,500 from December last year.",
  },
  {
    key: "opening_payables",
    label: "Bills you still owed on 1 January",
    hint: "Unpaid supplier bills at the start of the year. Also called payables.",
    example: "You still owed a supplier RM600 on 1 January.",
  },
  {
    key: "opening_assets",
    label: "Equipment and assets on 1 January",
    hint: "Cost of laptops, machines, furniture, and other business assets you already owned.",
    example: "A laptop bought last year for RM3,500.",
  },
  {
    key: "opening_capital",
    label: "Owner's stake on 1 January",
    hint: "What the business was worth to you at the start. Often cash + amounts owed to you + assets − bills you owed.",
    example: "If you started with only RM8,200 cash, opening capital is often RM8,200.",
  },
  {
    key: "closing_receivables",
    label: "Customers still owing you on 31 December",
    hint: "Unpaid invoices at year end.",
    example: "An invoice issued in December that was paid in January.",
  },
  {
    key: "closing_payables",
    label: "Bills you still owed on 31 December",
    hint: "Unpaid supplier bills at year end.",
    example: "A supplier bill received in December and paid in January.",
  },
];

export function TaxBusinessBooksGuide({
  firstYear,
  books,
  taxState,
  businessYear,
  manualCapitalAllowance,
  wizardCapitalPurchases,
  wizardDrawings,
  otherCapitalPurchases,
  otherDrawings,
  businessIncome,
  businessExpenses,
  incomeLines,
  statements,
  zeroBusinessConfirmed,
  onFirstYear,
  onBooks,
  onManualCapitalAllowance,
  onAssetsChanged,
  onWizardCapitalPurchases,
  onWizardDrawings,
  onZeroBusiness,
  onUseSuggestedCapital,
  onClearOpenings,
}: {
  firstYear: boolean;
  books: TaxBooks;
  taxState: TaxState;
  businessYear: BusinessYear;
  manualCapitalAllowance: number;
  wizardCapitalPurchases: number;
  wizardDrawings: number;
  otherCapitalPurchases: number;
  otherDrawings: number;
  businessIncome: number;
  businessExpenses: number;
  incomeLines: number;
  statements: StatementResult | null;
  zeroBusinessConfirmed: boolean;
  onFirstYear: (value: boolean) => void;
  onBooks: (patch: Partial<TaxBooks>) => void;
  onManualCapitalAllowance: (value: number) => void;
  onAssetsChanged: () => void;
  onWizardCapitalPurchases: (value: number) => void;
  onWizardDrawings: (value: number) => void;
  onZeroBusiness: (value: boolean) => void;
  onUseSuggestedCapital: () => void;
  onClearOpenings: () => void;
}) {
  const suggested = suggestedOpeningCapital(books);
  const [assistantOpen, setAssistantOpen] = useState(false);

  return (
    <div className="space-y-5">
      <WizardHelp title="You do not need accounting training">
        Record sales and costs first. Then answer simple questions about money
        at the start and end of the year. The app computes profit, cash, and
        whether the books balance.
      </WizardHelp>

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            onFirstYear(true);
            onClearOpenings();
          }}
          className={`rounded-xl border px-4 py-3 text-left ${
            firstYear
              ? "border-brand bg-blue-50 ring-2 ring-brand/20"
              : "border-slate-200 bg-white"
          }`}
        >
          <p className="text-sm font-semibold text-slate-900">
            This is my first year
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Opening figures can start at 0 if the business did not exist on 1
            January.
          </p>
        </button>
        <button
          type="button"
          onClick={() => onFirstYear(false)}
          className={`rounded-xl border px-4 py-3 text-left ${
            !firstYear
              ? "border-brand bg-blue-50 ring-2 ring-brand/20"
              : "border-slate-200 bg-white"
          }`}
        >
          <p className="text-sm font-semibold text-slate-900">
            The business already existed
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Copy last year's closing figures, or use bank and invoice balances
            from 1 January.
          </p>
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Link
          to="/tax/ledger"
          className="rounded-xl border border-slate-200 px-4 py-3 hover:bg-slate-50"
        >
          <p className="text-sm font-semibold text-brand">Add sales / income</p>
          <p className="mt-1 text-xs text-slate-500">
            Invoices, receipts, and money customers paid.
          </p>
        </Link>
        <Link
          to="/tax/ledger"
          className="rounded-xl border border-slate-200 px-4 py-3 hover:bg-slate-50"
        >
          <p className="text-sm font-semibold text-brand">Add business costs</p>
          <p className="mt-1 text-xs text-slate-500">
            Rent, supplies, software, and other running costs.
          </p>
        </Link>
        <Link
          to="/tax/vault"
          className="rounded-xl border border-slate-200 px-4 py-3 hover:bg-slate-50"
        >
          <p className="text-sm font-semibold text-brand">Upload evidence</p>
          <p className="mt-1 text-xs text-slate-500">
            Keep PDFs or photos of invoices and receipts.
          </p>
        </Link>
      </div>

      <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
        Ledger so far: {incomeLines} income line{incomeLines === 1 ? "" : "s"} ·
        sales {formatRm(businessIncome)} · costs {formatRm(businessExpenses)}
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-800">
          Start-of-year and end-of-year balances
        </h3>
        <p className="text-xs leading-5 text-slate-500">
          If a figure does not apply, leave it at 0. Use bank statements for
          cash, unpaid invoices for customer balances, and unpaid bills for
          supplier balances.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {BOOK_FIELDS.map((field) => (
            <WizardField
              key={field.key}
              label={`${field.label} (MYR)`}
              hint={`${field.hint} Example: ${field.example}`}
            >
              <input
                type="number"
                min={0}
                step={0.01}
                className={wizardInputClass}
                value={books[field.key]}
                onChange={(e) =>
                  onBooks({ [field.key]: parseAmount(e.target.value) })
                }
              />
            </WizardField>
          ))}
          <WizardField
            label="Bank balance on 31 December, per bank statement (MYR)"
            hint="Copy the closing balance from the December business bank statement. The statements compare it with the cash worked out from your books. Leave blank if you have not checked yet."
            optional
          >
            <input
              type="number"
              step={0.01}
              className={wizardInputClass}
              value={books.closing_bank_balance ?? ""}
              onChange={(e) =>
                onBooks({
                  closing_bank_balance:
                    e.target.value.trim() === "" ? null : parseAmount(e.target.value),
                })
              }
            />
          </WizardField>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onUseSuggestedCapital}
            className="text-sm font-medium text-brand"
          >
            Use suggested opening capital {formatRm(suggested)}
          </button>
          <p className="text-xs text-slate-500">
            Suggested capital = cash + customers owing you + assets − bills you owed.
          </p>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">
              Car, laptop, phone, and equipment
            </h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Anything used in the business for more than a year, even if it is
              also used privately or still on hire purchase. Each one is
              claimed through capital allowance, not as an expense.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            className="rounded-lg border border-brand px-3 py-1.5 text-sm font-semibold text-brand"
          >
            Add an asset
          </button>
        </div>
        {businessYear.assets.rows.length > 0 ? (
          <ul className="divide-y divide-slate-100 text-sm">
            {businessYear.assets.rows.map((row) => (
              <li key={row.asset.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {row.asset.name}
                  <span className="ml-2 text-xs text-slate-500">
                    {row.business_pct < 100 ? `${row.business_pct}% business` : "business only"}
                  </span>
                </span>
                <span className="tabular-nums text-slate-700">
                  Capital allowance {formatRm(row.capital_allowance?.claimable ?? 0)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No assets in the register yet.</p>
        )}
        <Link to="/tax/assets" className="inline-block text-sm font-medium text-brand">
          Open the asset register
        </Link>
        <VehicleGuideExample />
      </section>

      {assistantOpen ? (
        <AssetAssistant
          ya={businessYear.assets.ya}
          state={taxState}
          onClose={() => setAssistantOpen(false)}
          onSaved={() => {
            setAssistantOpen(false);
            onAssetsChanged();
          }}
        />
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2">
        {wizardCapitalPurchases > 0 ? (
          <WizardField
            label="Equipment total entered earlier (MYR)"
            hint="This single total is not in the asset register, so it earns no capital allowance. Add each item with 'Add an asset' instead, then clear this to 0."
            optional
          >
            <input
              type="number"
              min={0}
              step={0.01}
              className={wizardInputClass}
              value={wizardCapitalPurchases || ""}
              onChange={(e) =>
                onWizardCapitalPurchases(parseAmount(e.target.value))
              }
            />
          </WizardField>
        ) : null}
        <WizardField
          label="Money taken for personal use (MYR)"
          hint="Cash you withdrew for yourself. Also called drawings. This is not a business expense."
          optional
        >
          <input
            type="number"
            min={0}
            step={0.01}
            className={wizardInputClass}
            value={wizardDrawings || ""}
            onChange={(e) => onWizardDrawings(parseAmount(e.target.value))}
          />
        </WizardField>
        {otherCapitalPurchases > 0 || otherDrawings > 0 ? (
          <p className="sm:col-span-2 text-xs text-slate-500">
            Ledger already has {formatRm(otherCapitalPurchases)} equipment and{" "}
            {formatRm(otherDrawings)} drawings besides the amounts above.
          </p>
        ) : null}
        {businessYear.capitalAllowanceSource === "register" ? (
          <div className="sm:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            Capital allowance from the asset register:{" "}
            <strong>{formatRm(businessYear.capitalAllowance)}</strong>. The app
            works it out per asset from cost, business use, and hire purchase
            payments.{" "}
            <Link to="/tax/assets" className="font-medium text-brand">
              Open the asset register
            </Link>
          </div>
        ) : (
          <WizardField
            label="Capital allowance typed in (MYR)"
            hint="Better: add each asset to the asset register and the app calculates capital allowance for you. Only type a figure here if a tax agent gave it to you."
            optional
          >
            <input
              type="number"
              min={0}
              step={0.01}
              className={wizardInputClass}
              value={manualCapitalAllowance || ""}
              onChange={(e) => onManualCapitalAllowance(parseAmount(e.target.value))}
            />
          </WizardField>
        )}
        {businessYear.totals.unlinked_capital_purchases > 0 ? (
          <p className="sm:col-span-2 text-xs text-amber-700">
            {formatRm(businessYear.totals.unlinked_capital_purchases)} of equipment is
            not in the asset register, so no capital allowance is claimed on it.{" "}
            <Link to="/tax/assets" className="font-medium text-brand">
              Add it to the register
            </Link>
          </p>
        ) : null}
      </section>

      {statements ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-800">
            Computed business results
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            These figures update as you type. Closing cash is calculated from
            opening cash, sales, costs, equipment, and drawings.
          </p>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">Net profit</dt>
              <dd className="font-medium">
                {formatRm(statements.profit_and_loss.net_profit)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">Closing cash</dt>
              <dd className="font-medium">
                {formatRm(statements.balance_sheet.cash)}
              </dd>
            </div>
            {books.closing_bank_balance != null ? (
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">Bank statement balance</dt>
                <dd
                  className={`font-medium ${
                    Math.abs(books.closing_bank_balance - statements.balance_sheet.cash) < 0.005
                      ? "text-emerald-700"
                      : "text-amber-700"
                  }`}
                >
                  {formatRm(books.closing_bank_balance)}
                  {Math.abs(books.closing_bank_balance - statements.balance_sheet.cash) < 0.005
                    ? " · agrees"
                    : ` · differs by ${formatRm(books.closing_bank_balance - statements.balance_sheet.cash)}`}
                </dd>
              </div>
            ) : null}
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">Closing assets</dt>
              <dd className="font-medium">
                {formatRm(statements.balance_sheet.assets)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">Closing capital</dt>
              <dd className="font-medium">
                {formatRm(statements.capital_account.closing_capital)}
              </dd>
            </div>
          </dl>
          <p
            className={`mt-3 text-sm ${
              statements.balance_sheet.balanced
                ? "text-emerald-700"
                : "text-amber-700"
            }`}
          >
            {booksBalanceHint(statements.balance_sheet.difference)}
          </p>
          <Link
            to="/tax/statements"
            className="mt-3 inline-block text-sm font-medium text-brand"
          >
            Open full statements
          </Link>
        </section>
      ) : null}

      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          className="mt-1"
          checked={zeroBusinessConfirmed}
          onChange={(e) => onZeroBusiness(e.target.checked)}
        />
        <span>
          The business had no income this year
          <span className="mt-0.5 block text-xs text-slate-500">
            Tick this only if there were genuinely no sales. You still file Form
            B if you selected business income.
          </span>
        </span>
      </label>
    </div>
  );
}
