import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CLASSIFICATION_CODES,
  MALAYSIA_STATE_CODES,
  SELF_BILLED_SCENARIOS,
  SELF_BILLED_TAX_TYPES,
  defaultClassificationForScenario,
  emptySelfBilledLine,
  type SelfBilledInvoice,
  type SelfBilledIssue,
  type SelfBilledLineItem,
  type SupplierType,
} from "@easy-invoice/shared";
import { EXPENSE_HEADS } from "@easy-invoice/tax";
import { CURRENCIES } from "@/lib/localSettings";
import type { SavedBusiness } from "@/lib/localCatalog";
import type { SavedSupplier } from "@/lib/selfBilledSuppliers";

const inputClass =
  "w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand/30 text-sm";

const SUPPLIER_TYPES: { id: SupplierType; label: string }[] = [
  { id: "malaysian_business", label: "Malaysian business" },
  { id: "foreign_business", label: "Foreign business" },
  { id: "malaysian_individual", label: "Malaysian individual" },
  { id: "foreign_individual", label: "Foreign individual" },
];

type Props = {
  form: SelfBilledInvoice;
  issues: SelfBilledIssue[];
  onChange: (form: SelfBilledInvoice) => void;
  businesses?: SavedBusiness[];
  activeBusinessId?: string;
  onSelectBusiness?: (id: string) => void;
  suppliers: SavedSupplier[];
  onSelectSupplier: (supplier: SavedSupplier) => void;
  nextNumberPreview?: string;
};

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">
        {label}
      </span>
      {children}
      {error ? <span className="text-xs text-red-500">{error}</span> : null}
    </label>
  );
}

export function SelfBilledEditor({
  form,
  issues,
  onChange,
  businesses,
  activeBusinessId,
  onSelectBusiness,
  suppliers,
  onSelectSupplier,
  nextNumberPreview,
}: Props) {
  const errorFor = (path: string) =>
    issues.find((issue) => issue.path === path)?.message;

  const setBuyer = (patch: Partial<SelfBilledInvoice["buyer"]>) =>
    onChange({ ...form, buyer: { ...form.buyer, ...patch } });
  const setSupplier = (patch: Partial<SelfBilledInvoice["supplier"]>) =>
    onChange({ ...form, supplier: { ...form.supplier, ...patch } });

  const updateLine = (index: number, patch: Partial<SelfBilledLineItem>) => {
    const line_items = form.line_items.map((item, i) =>
      i === index ? { ...item, ...patch } : item,
    );
    onChange({ ...form, line_items });
  };

  return (
    <div className="space-y-6">
      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <h2 className="font-semibold">Buyer (issuer)</h2>
        {businesses && businesses.length > 0 ? (
          <Field label="Business">
            <select
              className={inputClass}
              value={activeBusinessId}
              onChange={(e) => onSelectBusiness?.(e.target.value)}
            >
              {businesses.map((business) => (
                <option key={business.id} value={business.id}>
                  {business.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field label="Business name" error={errorFor("buyer.name")}>
          <input className={inputClass} value={form.buyer.name} onChange={(e) => setBuyer({ name: e.target.value })} />
        </Field>
        <Field label="TIN (optional)" error={errorFor("buyer.tin")}>
          <input className={inputClass} value={form.buyer.tin} onChange={(e) => setBuyer({ tin: e.target.value })} />
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="SST number" error={errorFor("buyer.sst_no")}>
            <input className={inputClass} value={form.buyer.sst_no} onChange={(e) => setBuyer({ sst_no: e.target.value })} />
          </Field>
          <Field label="Contact number" error={errorFor("buyer.contact_number")}>
            <input className={inputClass} value={form.buyer.contact_number} onChange={(e) => setBuyer({ contact_number: e.target.value })} />
          </Field>
        </div>
        <Field label="Email">
          <input className={inputClass} value={form.buyer.email} onChange={(e) => setBuyer({ email: e.target.value })} />
        </Field>
        <AddressFields
          prefix="buyer"
          value={form.buyer}
          errorFor={errorFor}
          onChange={(patch) => setBuyer(patch)}
        />
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <h2 className="font-semibold">Supplier</h2>
        {suppliers.length > 0 ? (
          <Field label="Saved supplier">
            <select
              className={inputClass}
              defaultValue=""
              onChange={(e) => {
                const selected = suppliers.find((item) => item.id === e.target.value);
                if (selected) onSelectSupplier(selected);
              }}
            >
              <option value="">Select a saved supplier</option>
              {suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field label="Supplier type">
          <select
            className={inputClass}
            value={form.supplier.supplier_type}
            onChange={(e) => {
              const supplier_type = e.target.value as SupplierType;
              const id_type =
                supplier_type === "malaysian_individual"
                  ? "NRIC"
                  : supplier_type === "foreign_individual"
                    ? "PASSPORT"
                    : "BRN";
              setSupplier({
                supplier_type,
                id_type,
                country: supplier_type.startsWith("foreign") ? form.supplier.country : "MYS",
                state: supplier_type.startsWith("foreign") ? "17" : form.supplier.state === "17" ? "14" : form.supplier.state,
              });
            }}
          >
            {SUPPLIER_TYPES.map((type) => (
              <option key={type.id} value={type.id}>
                {type.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name" error={errorFor("supplier.name")}>
          <input className={inputClass} value={form.supplier.name} onChange={(e) => setSupplier({ name: e.target.value })} />
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="TIN (optional)" error={errorFor("supplier.tin")}>
            <input className={inputClass} value={form.supplier.tin} onChange={(e) => setSupplier({ tin: e.target.value })} />
          </Field>
          <Field label="ID type">
            <select
              className={inputClass}
              value={form.supplier.id_type}
              onChange={(e) =>
                setSupplier({
                  id_type: e.target.value as SelfBilledInvoice["supplier"]["id_type"],
                })
              }
            >
              <option value="BRN">Business registration</option>
              <option value="NRIC">MyKad / MyPR / MyKAS</option>
              <option value="ARMY">MyTentera</option>
              <option value="PASSPORT">Passport</option>
            </select>
          </Field>
        </div>
        <Field label="Registration / ID / passport" error={errorFor("supplier.id_number")}>
          <input className={inputClass} value={form.supplier.id_number} onChange={(e) => setSupplier({ id_number: e.target.value })} />
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="SST number" error={errorFor("supplier.sst_no")}>
            <input className={inputClass} value={form.supplier.sst_no} onChange={(e) => setSupplier({ sst_no: e.target.value })} />
          </Field>
          <Field label="Tourism tax number" error={errorFor("supplier.ttx_no")}>
            <input className={inputClass} value={form.supplier.ttx_no} onChange={(e) => setSupplier({ ttx_no: e.target.value })} />
          </Field>
          <Field label="MSIC code" error={errorFor("supplier.msic_code")}>
            <input className={inputClass} value={form.supplier.msic_code} onChange={(e) => setSupplier({ msic_code: e.target.value })} />
          </Field>
          <Field label="Business activity" error={errorFor("supplier.business_activity")}>
            <input className={inputClass} value={form.supplier.business_activity} onChange={(e) => setSupplier({ business_activity: e.target.value })} />
          </Field>
        </div>
        <Field label="Contact number" error={errorFor("supplier.contact_number")}>
          <input className={inputClass} value={form.supplier.contact_number} onChange={(e) => setSupplier({ contact_number: e.target.value })} />
        </Field>
        <Field label="Email">
          <input className={inputClass} value={form.supplier.email} onChange={(e) => setSupplier({ email: e.target.value })} />
        </Field>
        <AddressFields
          prefix="supplier"
          value={form.supplier}
          errorFor={errorFor}
          onChange={(patch) => setSupplier(patch)}
        />
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <h2 className="font-semibold">Invoice details</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Number" error={errorFor("number")}>
            <input
              className={inputClass}
              value={form.number}
              placeholder={nextNumberPreview}
              onChange={(e) => onChange({ ...form, number: e.target.value })}
            />
          </Field>
          <Field label="Issue date" error={errorFor("issue_date")}>
            <input
              type="date"
              className={inputClass}
              value={form.issue_date}
              onChange={(e) => onChange({ ...form, issue_date: e.target.value })}
            />
          </Field>
          <Field label="Expense head (optional)">
            <select
              className={inputClass}
              value={form.expense_head ?? ""}
              onChange={(e) =>
                onChange({ ...form, expense_head: e.target.value })
              }
            >
              <option value="">Leave blank</option>
              {EXPENSE_HEADS.map((head) => (
                <option key={head.id} value={head.id}>
                  {head.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Currency" error={errorFor("currency")}>
            <select
              className={inputClass}
              value={form.currency}
              onChange={(e) =>
                onChange({
                  ...form,
                  currency: e.target.value,
                  exchange_rate: e.target.value === "MYR" ? 1 : form.exchange_rate,
                })
              }
            >
              {CURRENCIES.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>
          </Field>
          {form.currency !== "MYR" ? (
            <Field label="Exchange rate to MYR" error={errorFor("exchange_rate")}>
              <input
                type="number"
                min={0}
                step="0.0001"
                className={inputClass}
                value={form.exchange_rate}
                onChange={(e) =>
                  onChange({ ...form, exchange_rate: Number(e.target.value) })
                }
              />
            </Field>
          ) : null}
        </div>
        <Field label="Scenario">
          <select
            className={inputClass}
            value={form.scenario}
            onChange={(e) => {
              const scenario = e.target.value as SelfBilledInvoice["scenario"];
              const classification = defaultClassificationForScenario(scenario);
              onChange({
                ...form,
                scenario,
                line_items: form.line_items.map((item) => ({
                  ...item,
                  classification_code: item.classification_code || classification,
                })),
              });
            }}
          >
            {SELF_BILLED_SCENARIOS.map((scenario) => (
              <option key={scenario.id} value={scenario.id}>
                {scenario.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Supplier reference">
          <input
            className={inputClass}
            value={form.supplier_reference}
            onChange={(e) => onChange({ ...form, supplier_reference: e.target.value })}
          />
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Payment mode">
            <input
              className={inputClass}
              value={form.payment_mode}
              onChange={(e) => onChange({ ...form, payment_mode: e.target.value })}
            />
          </Field>
          <Field label="Payment terms">
            <input
              className={inputClass}
              value={form.payment_terms}
              onChange={(e) => onChange({ ...form, payment_terms: e.target.value })}
            />
          </Field>
        </div>
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Line items</h2>
          <button
            type="button"
            className="text-sm text-brand"
            onClick={() =>
              onChange({
                ...form,
                line_items: [...form.line_items, emptySelfBilledLine(form.scenario)],
              })
            }
          >
            + Add line
          </button>
        </div>
        {errorFor("line_items") ? (
          <p className="text-xs text-red-500">{errorFor("line_items")}</p>
        ) : null}
        {form.line_items.map((item, index) => (
          <div key={index} className="border border-slate-100 rounded-lg p-3 space-y-2">
            <div className="block space-y-1">
              <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                Class
              </span>
              <ClassificationSelect
                value={item.classification_code}
                onChange={(classification_code) =>
                  updateLine(index, { classification_code })
                }
              />
              {errorFor(`line_items.${index}.classification_code`) ? (
                <span className="text-xs text-red-500">
                  {errorFor(`line_items.${index}.classification_code`)}
                </span>
              ) : null}
            </div>
            <Field label="Description" error={errorFor(`line_items.${index}.description`)}>
              <input
                className={inputClass}
                value={item.description}
                onChange={(e) => updateLine(index, { description: e.target.value })}
              />
            </Field>
            <div className="grid sm:grid-cols-4 gap-2">
              <Field label="Qty" error={errorFor(`line_items.${index}.quantity`)}>
                <input
                  type="number"
                  className={inputClass}
                  value={item.quantity}
                  onChange={(e) => updateLine(index, { quantity: Number(e.target.value) })}
                />
              </Field>
              <Field label="Unit price">
                <input
                  type="number"
                  className={inputClass}
                  value={item.unit_price}
                  onChange={(e) => updateLine(index, { unit_price: Number(e.target.value) })}
                />
              </Field>
              <Field label="Discount %">
                <input
                  type="number"
                  className={inputClass}
                  value={item.discount_percent}
                  onChange={(e) =>
                    updateLine(index, { discount_percent: Number(e.target.value) })
                  }
                />
              </Field>
              <Field label="Tax type">
                <select
                  className={inputClass}
                  value={item.tax_type}
                  onChange={(e) =>
                    updateLine(index, {
                      tax_type: e.target.value as SelfBilledLineItem["tax_type"],
                    })
                  }
                >
                  {SELF_BILLED_TAX_TYPES.map((tax) => (
                    <option key={tax.id} value={tax.id}>
                      {tax.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              <Field label="Tax rate %">
                <input
                  type="number"
                  className={inputClass}
                  value={item.tax_rate_percent}
                  onChange={(e) =>
                    updateLine(index, { tax_rate_percent: Number(e.target.value) })
                  }
                />
              </Field>
              {item.tax_type === "E" ? (
                <Field
                  label="Exemption reason"
                  error={errorFor(`line_items.${index}.exemption_reason`)}
                >
                  <input
                    className={inputClass}
                    value={item.exemption_reason}
                    onChange={(e) =>
                      updateLine(index, { exemption_reason: e.target.value })
                    }
                  />
                </Field>
              ) : null}
            </div>
            {form.line_items.length > 1 ? (
              <button
                type="button"
                className="text-xs text-red-400"
                onClick={() =>
                  onChange({
                    ...form,
                    line_items: form.line_items.filter((_, i) => i !== index),
                  })
                }
              >
                Remove line
              </button>
            ) : null}
          </div>
        ))}
      </section>
    </div>
  );
}

function ClassificationSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = CLASSIFICATION_CODES.find((entry) => entry.code === value);
  const label = selected
    ? `${selected.code} — ${selected.description}`
    : value || "Select a classification";

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        className={`${inputClass} flex items-center justify-between gap-2 text-left`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="min-w-0 truncate">{label}</span>
        <span aria-hidden="true" className="text-slate-400">
          ▾
        </span>
      </button>
      {open ? (
        <ul
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto overflow-x-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {CLASSIFICATION_CODES.map((entry) => {
            const active = entry.code === value;
            return (
              <li key={entry.code}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`w-full px-3 py-2 text-left text-sm whitespace-normal break-words ${
                    active ? "bg-brand/10 text-slate-900" : "hover:bg-slate-50"
                  }`}
                  onClick={() => {
                    onChange(entry.code);
                    setOpen(false);
                  }}
                >
                  <span className="font-medium">{entry.code}</span>
                  <span className="text-slate-600"> — {entry.description}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function AddressFields({
  prefix,
  value,
  errorFor,
  onChange,
}: {
  prefix: "buyer" | "supplier";
  value: {
    address_line: string;
    state: string;
    country: string;
  };
  errorFor: (path: string) => string | undefined;
  onChange: (patch: Partial<typeof value>) => void;
}) {
  return (
    <div className="space-y-3">
      <Field
        label={prefix === "supplier" ? "Address (optional)" : "Address"}
        error={errorFor(`${prefix}.address_line`)}
      >
        <textarea
          className={inputClass}
          rows={2}
          value={value.address_line}
          onChange={(e) => onChange({ address_line: e.target.value })}
        />
      </Field>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="State" error={errorFor(`${prefix}.state`)}>
          {value.country === "MYS" ? (
            <select
              className={inputClass}
              value={value.state}
              onChange={(e) => onChange({ state: e.target.value })}
            >
              {MALAYSIA_STATE_CODES.filter((state) => state.code !== "17").map((state) => (
                <option key={state.code} value={state.code}>
                  {state.code} {state.name}
                </option>
              ))}
            </select>
          ) : (
            <input className={inputClass} value={value.state} onChange={(e) => onChange({ state: e.target.value })} />
          )}
        </Field>
        <Field label="Country" error={errorFor(`${prefix}.country`)}>
          <input
            className={inputClass}
            value={value.country}
            onChange={(e) =>
              onChange({
                country: e.target.value.toUpperCase(),
                state: e.target.value.toUpperCase() === "MYS" ? "14" : "17",
              })
            }
          />
        </Field>
      </div>
    </div>
  );
}
