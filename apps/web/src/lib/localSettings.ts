import type { DocumentKind } from "@easy-invoice/shared";
import type { OrganizationSettings } from "./supabase";
import { schedulePersist } from "./localDataSync";

export const DEFAULT_CURRENCY = "MYR";

export const CURRENCIES = ["MYR", "USD", "SGD", "EUR", "GBP", "AUD", "CAD", "CNY", "JPY", "THB", "IDR"] as const;

const LOCAL_SETTINGS_KEY = "easy-invoice-org-settings";

export type DocumentNumbering = {
  invoice_prefix: string;
  proforma_prefix: string;
  receipt_prefix: string;
  self_billed_prefix: string;
  next_invoice_number: number;
  next_proforma_number: number;
  next_receipt_number: number;
  next_self_billed_number: number;
};

export const defaultDocumentNumbering: DocumentNumbering = {
  invoice_prefix: "INV",
  proforma_prefix: "PRO",
  receipt_prefix: "RCP",
  self_billed_prefix: "SBI",
  next_invoice_number: 1,
  next_proforma_number: 1,
  next_receipt_number: 1,
  next_self_billed_number: 1,
};

export const defaultLocalSettings: OrganizationSettings = {
  organization_id: "local",
  currency: DEFAULT_CURRENCY,
  ...defaultDocumentNumbering,
  default_tax_rate: 0,
  seller_name: "My Business",
  seller_address: "",
  seller_email: "",
  seller_phone: "",
  seller_tax_id: "",
  seller_tin: "",
  seller_registration_no: "",
  seller_sst_no: "NA",
  seller_city: "",
  seller_postcode: "",
  seller_state: "14",
  seller_country: "MYS",
  logo_path: null,
};

export function loadLocalSettings(): OrganizationSettings {
  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    return raw
      ? { ...defaultLocalSettings, ...JSON.parse(raw) }
      : { ...defaultLocalSettings };
  } catch {
    return { ...defaultLocalSettings };
  }
}

export function saveLocalSettings(settings: OrganizationSettings) {
  localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
  schedulePersist();
}

export function formatDocumentNumber(prefix: string, seq: number): string {
  const clean = prefix.trim() || "DOC";
  return `${clean}-${String(seq).padStart(4, "0")}`;
}

function prefixAndCounter(
  settings: DocumentNumbering,
  kind: DocumentKind,
): {
  prefix: string;
  counterKey: keyof DocumentNumbering;
  next: number;
} {
  if (kind === "invoice") {
    return {
      prefix: settings.invoice_prefix,
      counterKey: "next_invoice_number",
      next: settings.next_invoice_number,
    };
  }
  if (kind === "proforma") {
    return {
      prefix: settings.proforma_prefix,
      counterKey: "next_proforma_number",
      next: settings.next_proforma_number,
    };
  }
  return {
    prefix: settings.receipt_prefix,
    counterKey: "next_receipt_number",
    next: settings.next_receipt_number,
  };
}

export function assignDocumentNumber<T extends DocumentNumbering>(
  settings: T,
  kind: DocumentKind,
): { number: string; settings: T } {
  const { prefix, counterKey, next } = prefixAndCounter(settings, kind);
  const number = formatDocumentNumber(prefix, next);
  return {
    number,
    settings: {
      ...settings,
      [counterKey]: next + 1,
    },
  };
}

export function previewDocumentNumber(
  settings: DocumentNumbering | null | undefined,
  kind: DocumentKind,
): string {
  if (!settings) return "";
  const { prefix, next } = prefixAndCounter(settings, kind);
  return formatDocumentNumber(prefix, next);
}

export function assignSelfBilledNumber<T extends DocumentNumbering>(
  settings: T,
): { number: string; settings: T } {
  const prefix = settings.self_billed_prefix.trim() || "SBI";
  const next = settings.next_self_billed_number || 1;
  return {
    number: formatDocumentNumber(prefix, next),
    settings: {
      ...settings,
      next_self_billed_number: next + 1,
    },
  };
}

export function previewSelfBilledNumber(
  settings: DocumentNumbering | null | undefined,
): string {
  if (!settings) return "";
  return formatDocumentNumber(
    settings.self_billed_prefix.trim() || "SBI",
    settings.next_self_billed_number || 1,
  );
}

export function assignLocalDocumentNumber(
  settings: OrganizationSettings,
  kind: DocumentKind,
): { number: string; settings: OrganizationSettings } {
  return assignDocumentNumber(settings, kind);
}
