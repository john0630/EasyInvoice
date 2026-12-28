import type { ReactNode, RefObject } from "react";
import { EXPENSE_HEADS, type TaxAsset, type UsageProfile } from "@yisuan/tax";
import { NavIcon } from "@/components/nav/NavIcon";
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

export const ATTACHMENT_ACCEPT =
  ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";

export type LedgerAttachmentInput = {
  file: File | null;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (file: File | null) => void;
  /** The file already linked to the line being edited. */
  current?: { name: string; url: string } | null;
  removed?: boolean;
  onRemovedChange?: (removed: boolean) => void;
};

function AttachmentField({ attachment }: { attachment: LedgerAttachmentInput }) {
  const { file, inputRef, onChange, current, removed, onRemovedChange } = attachment;
  const clearFile = () => {
    onChange(null);
    if (inputRef.current) inputRef.current.value = "";
  };
  const smallButton =
    "rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-sm ring-1 ring-slate-200 hover:text-brand";

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept={ATTACHMENT_ACCEPT}
      className="sr-only"
      onChange={(event) => {
        onChange(event.target.files?.[0] ?? null);
        onRemovedChange?.(false);
      }}
    />
  );

  let body;
  if (current && !file && !removed) {
    body = (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
        <NavIcon name="paperclip" className="h-3.5 w-3.5 shrink-0 text-slate-500" />
        <a
          href={current.url}
          target="_blank"
          rel="noreferrer"
          className="mr-auto min-w-0 truncate text-xs font-medium text-brand hover:underline"
          title={`Open ${current.name}`}
        >
          {current.name}
        </a>
        <label className={`cursor-pointer ${smallButton}`}>
          {input}
          Replace file
        </label>
        {onRemovedChange ? (
          <button type="button" onClick={() => onRemovedChange(true)} className={`${smallButton} hover:text-rose-600`}>
            Remove
          </button>
        ) : null}
      </div>
    );
  } else if (removed) {
    body = (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-rose-200 bg-rose-50/50 px-3 py-2.5 text-xs text-rose-800">
        <span className="mr-auto">
          {current?.name} will be unlinked when you save. The file stays in the Vault.
        </span>
        <button type="button" onClick={() => onRemovedChange?.(false)} className={smallButton}>
          Undo
        </button>
      </div>
    );
  } else {
    body = (
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 hover:border-brand">
        {input}
        <span className={smallButton}>{file ? "Choose another" : "Choose file"}</span>
        <span className="min-w-0 truncate text-xs text-slate-500">
          {file ? file.name : "PDF, JPG, PNG, or WEBP up to 10 MB"}
        </span>
        {file && current ? (
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              clearFile();
            }}
            className="ml-auto text-xs font-medium text-slate-600 hover:underline"
          >
            Keep {current.name}
          </button>
        ) : null}
      </label>
    );
  }

  return (
    <div className="text-sm">
      <span className="mb-1 block font-medium text-slate-700">
        Receipt or evidence <span className="font-normal text-slate-400">(optional)</span>
      </span>
      {body}
      {removed ? null : (
        <span className="mt-1 block text-xs text-slate-500">
          {file && current
            ? `Replaces ${current.name} when you save. The old file stays in the Vault.`
            : "Stored in the vault and linked to this line."}
        </span>
      )}
    </div>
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
  attachment?: LedgerAttachmentInput;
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

      {attachment ? <AttachmentField attachment={attachment} /> : null}

      {!lockedKind ? <p className="text-xs text-slate-500">{WIZARD_LEDGER_KIND_COPY}</p> : null}
    </div>
  );
}
