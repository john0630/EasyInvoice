import {
  applySupplierIdentity,
  calculateSelfBilledTotals,
  type SelfBilledInvoice,
  type SelfBilledTotals,
} from "@easy-invoice/shared";
import { schedulePersist } from "./localDataSync";
import {
  getActiveBusiness,
  getBusinessById,
  upsertBusiness,
} from "./localCatalog";
import { assignSelfBilledNumber } from "./localSettings";

const STORAGE_KEY = "easy-invoice-local-self-billed";

export type StoredSelfBilledInvoice = SelfBilledInvoice & {
  id: string;
  business_id?: string;
  totals: SelfBilledTotals;
  created_at: string;
  updated_at: string;
};

function loadAll(): StoredSelfBilledInvoice[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredSelfBilledInvoice[]) : [];
  } catch {
    return [];
  }
}

function saveAll(invoices: StoredSelfBilledInvoice[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(invoices));
  schedulePersist();
}

export function listLocalSelfBilledInvoices(): StoredSelfBilledInvoice[] {
  return loadAll().sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
  );
}

export function getLocalSelfBilledInvoice(
  id: string,
): StoredSelfBilledInvoice | null {
  return loadAll().find((item) => item.id === id) ?? null;
}

export function deleteLocalSelfBilledInvoice(id: string) {
  saveAll(loadAll().filter((item) => item.id !== id));
}

export function saveLocalSelfBilledInvoice(
  form: SelfBilledInvoice,
  options: { id?: string; businessId?: string; ready: boolean },
): StoredSelfBilledInvoice {
  const identity = applySupplierIdentity(form.supplier);
  const supplier = identity.ok ? identity.supplier : form.supplier;
  const business =
    (options.businessId ? getBusinessById(options.businessId) : null) ??
    getActiveBusiness();

  let number = form.number.trim();
  if (!number && business) {
    const assigned = assignSelfBilledNumber(business);
    number = assigned.number;
    upsertBusiness(assigned.settings);
  }

  const now = new Date().toISOString();
  const existing = options.id ? getLocalSelfBilledInvoice(options.id) : null;
  const invoice: SelfBilledInvoice = {
    ...form,
    number,
    supplier,
    currency: form.currency.trim().toUpperCase() || "MYR",
    exchange_rate:
      (form.currency.trim().toUpperCase() || "MYR") === "MYR"
        ? 1
        : form.exchange_rate,
    status: options.ready ? "ready" : "draft",
  };

  const stored: StoredSelfBilledInvoice = {
    ...invoice,
    id: existing?.id ?? crypto.randomUUID(),
    business_id: business?.id,
    totals: calculateSelfBilledTotals(invoice.line_items),
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };

  const all = loadAll().filter((item) => item.id !== stored.id);
  all.push(stored);
  saveAll(all);
  return stored;
}
