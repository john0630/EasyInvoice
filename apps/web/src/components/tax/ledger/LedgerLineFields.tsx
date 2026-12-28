import type { ReactNode, RefObject } from "react";
import { EXPENSE_HEADS, type TaxAsset, type UsageProfile } from "@yisuan/tax";
import { LedgerLinkFields } from "@/components/tax/LedgerLinkFields";
import {
  LEDGER_KIND_LABELS,
  MANUAL_LEDGER_KINDS,
  WIZARD_LEDGER_KIND_COPY,
  type ManualLedgerInput,
} from "@/lib/taxLedgerPage";
import { RELIEF_SPEND_FIELDS } from "@/lib/taxProfileDefaults";
import type { TaxLedgerKind } from "@/lib/taxStorage";

export const ledgerInputClass =
  "w-full px-3 py-2 rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-brand/30 text-sm";

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 flex items-center gap-2 font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

export function InfoButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 text-xs font-semibold text-slate-500 hover:border-brand hover:text-brand"
      aria-label="Explain expense categories"
      onClick={onClick}
    >
      i
    </button>
  );
}

export function LedgerLineFields({
  form,
  onChange,
  lockedKind,
  showStatementDescription,
  profiles,
  assets,
  onExplainCategories,
  attachment,
}: {
  form: ManualLedgerInput;
  onChange: (patch: Partial<ManualLedgerInput>) => void;
  /** Wizard-owned lines keep their kind; it is edited in the tax wizard. */
  lockedKind?: TaxLedgerKind;
  showStatementDescription: boolean;
  profiles: UsageProfile[];
  assets: TaxAsset[];
  onExplainCategories: () => void;
  attachment?: {
    file: File | null;
    inputRef: RefObject<HTMLInputElement | null>;
    onChange: (file: File | null) => void;
  };
}) {
  const kinds = lockedKind ? [lockedKind] : MANUAL_LEDGER_KINDS;
  const isExpense = form.kind === "business_expense" || form.kind === "capital_purchase";

  const changeKind = (kind: string) =>
    onChange({
      kind,
      relief_type: kind === "relief" ? form.relief_type : "",
      expense_head:
        kind === "capital_purchase"
          ? "capital_purchase"
          : kind === "business_expense"
            ? form.expense_head
            : "",
    });

  const changeHead = (head: string) =>
    onChange({
      expense_head: head,
      kind:
        head === "capital_purchase"
          ? "capital_purchase"
          : form.kind === "capital_purchase"
            ? "business_expense"
            : form.kind,
    });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">
          <input
            type="date"
            className={ledgerInputClass}
            value={form.date}
            onChange={(event) => onChange({ date: event.target.value })}
            required
          />
        </Field>
        <Field label="Amount (RM)">
          <input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="0.00"
            className={`${ledgerInputClass} tabular-nums`}
            value={form.amount}
            onChange={(event) => onChange({ amount: event.target.value })}
            required
          />
        </Field>
      </div>

      <Field label="Description">
        <input
          type="text"
          placeholder="What was this for?"
          className={ledgerInputClass}
          value={form.description}
          onChange={(event) => onChange({ description: event.target.value })}
          required
        />
      </Field>

      <Field label="Kind">
        <select
          className={ledgerInputClass}
          value={form.kind}
          disabled={lockedKind != null}
          onChange={(event) => changeKind(event.target.value)}
          required
        >
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {LEDGER_KIND_LABELS[kind]}
            </option>
          ))}
        </select>
        {lockedKind ? (
          <span className="mt-1 block text-xs text-slate-500">
            This line comes from the tax wizard, so its kind is changed there.
          </span>
        ) : null}
      </Field>

      {isExpense ? (
        <>
          <Field
            label={
              <>
                Expense head <span className="font-normal text-slate-400">(optional)</span>
                <InfoButton onClick={onExplainCategories} />
              </>
            }
          >
            <select
              className={ledgerInputClass}
              value={form.expense_head ?? ""}
              onChange={(event) => changeHead(event.target.value)}
            >
              <option value="">Leave blank</option>
              {EXPENSE_HEADS.map((head) => (
                <option key={head.id} value={head.id}>
                  {head.label}
                </option>
              ))}
            </select>
          </Field>
          {showStatementDescription ? (
            <Field label="Statement description">
              <input
                type="text"
                className={ledgerInputClass}
                value={form.statement_description ?? ""}
                onChange={(event) => onChange({ statement_description: event.target.value })}
              />
            </Field>
          ) : null}
        </>
      ) : null}

      <LedgerLinkFields
        form={form}
        onChange={onChange}
        profiles={profiles}
        assets={assets}
        inputClass={ledgerInputClass}
      />

      {form.kind === "relief" ? (
        <Field label="Relief type">
          <select
            className={ledgerInputClass}
            value={form.relief_type ?? ""}
            onChange={(event) => onChange({ relief_type: event.target.value })}
            required
          >
            <option value="">Select relief type</option>
            {RELIEF_SPEND_FIELDS.map((field) => (
              <option key={field.key} value={field.key}>
                {field.label}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      {attachment ? (
        <div className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">
            Receipt or evidence <span className="font-normal text-slate-400">(optional)</span>
          </span>
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 hover:border-brand">
            <input
              ref={attachment.inputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(event) => attachment.onChange(event.target.files?.[0] ?? null)}
            />
            <span className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-sm ring-1 ring-slate-200">
              Choose file
            </span>
            <span className="min-w-0 truncate text-xs text-slate-500">
              {attachment.file ? attachment.file.name : "PDF, JPG, PNG, or WEBP up to 10 MB"}
            </span>
          </label>
          <span className="mt-1 block text-xs text-slate-500">
            Stored in the vault and linked to this line.
          </span>
        </div>
      ) : null}

      {!lockedKind ? <p className="text-xs text-slate-500">{WIZARD_LEDGER_KIND_COPY}</p> : null}
    </div>
  );
}
