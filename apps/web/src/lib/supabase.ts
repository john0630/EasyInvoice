import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey);

export const supabase: SupabaseClient = isSupabaseConfigured
  ? createClient(url!, anonKey!)
  : (null as unknown as SupabaseClient);

export type DbDocument = {
  id: string;
  organization_id: string;
  kind: "proforma" | "invoice" | "receipt";
  number: string;
  issue_date: string;
  currency: string;
  notes: string;
  template_id: string;
  buyer_name: string;
  buyer_address: string;
  buyer_email: string;
  valid_until: string | null;
  due_date: string | null;
  payment_terms: string | null;
  paid_at: string | null;
  payment_method: string | null;
  amount_paid: number | null;
  source_document_id: string | null;
  import_source: string | null;
  subtotal: number;
  tax_total: number;
  discount_total: number;
  grand_total: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type DbLineItem = {
  id: string;
  document_id: string;
  sort_order: number;
  description: string;
  quantity: number;
  unit_price: number;
  tax_rate_percent: number;
  discount_percent: number;
  period_month: number | null;
  period_year: number | null;
};

export type OrganizationSettings = {
  organization_id: string;
  currency: string;
  invoice_prefix: string;
  proforma_prefix: string;
  receipt_prefix: string;
  next_invoice_number: number;
  next_proforma_number: number;
  next_receipt_number: number;
  default_tax_rate: number;
  seller_name: string;
  seller_address: string;
  seller_email: string;
  seller_phone: string;
  seller_tax_id: string;
  seller_tin: string;
  seller_registration_no: string;
  seller_sst_no: string;
  seller_city: string;
  seller_postcode: string;
  seller_state: string;
  seller_country: string;
  self_billed_prefix: string;
  next_self_billed_number: number;
  logo_path: string | null;
};

export type DbSelfBilledInvoice = {
  id: string;
  organization_id: string;
  business_id: string | null;
  number: string;
  issue_date: string;
  currency: string;
  exchange_rate: number;
  scenario: string;
  supplier_reference: string;
  payment_mode: string;
  payment_terms: string;
  status: "draft" | "ready";
  buyer: unknown;
  supplier: unknown;
  line_items: unknown;
  total_excluding_tax: number;
  total_tax_amount: number;
  total_including_tax: number;
  total_payable_amount: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type DbSupplier = {
  id: string;
  organization_id: string;
  payload: unknown;
  created_at: string;
  updated_at: string;
};

export type OrganizationMember = {
  id: string;
  organization_id: string;
  user_id: string;
  role: "owner" | "admin" | "member";
  created_at: string;
};
