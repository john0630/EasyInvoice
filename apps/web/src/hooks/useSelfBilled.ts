import { useCallback } from "react";
import {
  calculateSelfBilledTotals,
  type SelfBilledInvoice,
  type SelfBilledSupplier,
} from "@easy-invoice/shared";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import {
  deleteLocalSelfBilledInvoice,
  getLocalSelfBilledInvoice,
  listLocalSelfBilledInvoices,
  saveLocalSelfBilledInvoice,
  type StoredSelfBilledInvoice,
} from "@/lib/selfBilledStorage";
import {
  deleteSavedSupplier,
  listSavedSuppliers,
  upsertSavedSupplier,
  type SavedSupplier,
} from "@/lib/selfBilledSuppliers";
import { assignSelfBilledNumber, loadLocalSettings, saveLocalSettings } from "@/lib/localSettings";
import type { OrganizationSettings } from "@/lib/supabase";

function rowToInvoice(row: {
  id: string;
  number: string;
  issue_date: string;
  currency: string;
  exchange_rate: number;
  scenario: string;
  supplier_reference: string;
  payment_mode: string;
  payment_terms: string;
  status: "draft" | "ready";
  buyer: SelfBilledInvoice["buyer"];
  supplier: SelfBilledInvoice["supplier"];
  line_items: SelfBilledInvoice["line_items"];
  expense_head?: string | null;
  total_excluding_tax: number;
  total_tax_amount: number;
  total_including_tax: number;
  total_payable_amount: number;
  created_at: string;
  updated_at: string;
  business_id: string | null;
}): StoredSelfBilledInvoice {
  return {
    id: row.id,
    business_id: row.business_id ?? undefined,
    number: row.number,
    issue_date: row.issue_date,
    currency: row.currency,
    exchange_rate: Number(row.exchange_rate),
    scenario: row.scenario as SelfBilledInvoice["scenario"],
    supplier_reference: row.supplier_reference ?? "",
    payment_mode: row.payment_mode ?? "",
    payment_terms: row.payment_terms ?? "",
    status: row.status,
    buyer: row.buyer,
    supplier: row.supplier,
    line_items: row.line_items,
    expense_head: row.expense_head ?? "",
    totals: {
      total_excluding_tax: Number(row.total_excluding_tax),
      total_tax_amount: Number(row.total_tax_amount),
      total_including_tax: Number(row.total_including_tax),
      total_payable_amount: Number(row.total_payable_amount),
    },
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function useSelfBilled(orgId: string | null, settings: OrganizationSettings | null) {
  const listInvoices = useCallback(async (): Promise<StoredSelfBilledInvoice[]> => {
    if (!isSupabaseConfigured) return listLocalSelfBilledInvoices();
    if (!orgId) return [];
    const { data, error } = await supabase
      .from("self_billed_invoices")
      .select("*")
      .eq("organization_id", orgId)
      .order("updated_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToInvoice(row as Parameters<typeof rowToInvoice>[0]));
  }, [orgId]);

  const loadInvoice = useCallback(
    async (id: string): Promise<StoredSelfBilledInvoice | null> => {
      if (!isSupabaseConfigured) return getLocalSelfBilledInvoice(id);
      const { data, error } = await supabase
        .from("self_billed_invoices")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data ? rowToInvoice(data as Parameters<typeof rowToInvoice>[0]) : null;
    },
    [],
  );

  const saveInvoice = useCallback(
    async (
      form: SelfBilledInvoice,
      options: { id?: string; businessId?: string; ready: boolean },
    ): Promise<StoredSelfBilledInvoice> => {
      if (!isSupabaseConfigured) {
        return saveLocalSelfBilledInvoice(form, options);
      }
      if (!orgId || !settings) throw new Error("Organization is not ready");

      let number = form.number.trim();
      if (!number) {
        const assigned = assignSelfBilledNumber(settings);
        number = assigned.number;
        const { error: counterError } = await supabase
          .from("organization_settings")
          .update({ next_self_billed_number: assigned.settings.next_self_billed_number })
          .eq("organization_id", orgId);
        if (counterError) throw counterError;
      }

      const totals = calculateSelfBilledTotals(form.line_items);
      const payload = {
        organization_id: orgId,
        number,
        issue_date: form.issue_date,
        currency: form.currency,
        exchange_rate: form.currency === "MYR" ? 1 : form.exchange_rate,
        scenario: form.scenario,
        supplier_reference: form.supplier_reference,
        payment_mode: form.payment_mode,
        payment_terms: form.payment_terms,
        status: options.ready ? "ready" : "draft",
        buyer: form.buyer,
        supplier: form.supplier,
        line_items: form.line_items,
        expense_head: form.expense_head ?? "",
        ...totals,
      };

      if (options.id) {
        const { data, error } = await supabase
          .from("self_billed_invoices")
          .update(payload)
          .eq("id", options.id)
          .select()
          .single();
        if (error) throw error;
        return rowToInvoice(data as Parameters<typeof rowToInvoice>[0]);
      }

      const { data: userData } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("self_billed_invoices")
        .insert({ ...payload, created_by: userData.user?.id ?? null })
        .select()
        .single();
      if (error) throw error;
      return rowToInvoice(data as Parameters<typeof rowToInvoice>[0]);
    },
    [orgId, settings],
  );

  const removeInvoice = useCallback(async (id: string) => {
    if (!isSupabaseConfigured) {
      deleteLocalSelfBilledInvoice(id);
      return;
    }
    const { error } = await supabase.from("self_billed_invoices").delete().eq("id", id);
    if (error) throw error;
  }, []);

  const listSuppliers = useCallback(async (): Promise<SavedSupplier[]> => {
    if (!isSupabaseConfigured) return listSavedSuppliers();
    if (!orgId) return [];
    const { data, error } = await supabase
      .from("suppliers")
      .select("*")
      .eq("organization_id", orgId);
    if (error) throw error;
    return (data ?? []).map((row) => ({
      id: row.id as string,
      ...(row.payload as SelfBilledSupplier),
    }));
  }, [orgId]);

  const saveSupplier = useCallback(
    async (supplier: SelfBilledSupplier) => {
      if (!supplier.name.trim()) return;
      if (!isSupabaseConfigured) {
        upsertSavedSupplier(supplier);
        return;
      }
      if (!orgId) return;
      const { error } = await supabase.from("suppliers").insert({
        organization_id: orgId,
        payload: supplier,
      });
      if (error) throw error;
    },
    [orgId],
  );

  const removeSupplier = useCallback(async (id: string) => {
    if (!isSupabaseConfigured) {
      deleteSavedSupplier(id);
      return;
    }
    const { error } = await supabase.from("suppliers").delete().eq("id", id);
    if (error) throw error;
  }, []);

  return {
    listInvoices,
    loadInvoice,
    saveInvoice,
    removeInvoice,
    listSuppliers,
    saveSupplier,
    removeSupplier,
  };
}

export function localSelfBilledSettings() {
  return loadLocalSettings();
}

export function saveLocalSelfBilledSettings(settings: OrganizationSettings) {
  saveLocalSettings(settings);
}
