import { EXPENSE_HEADS, type UsageProfile, type UsageProfileKind } from "@yisuan/tax";
import type { OpenDocument } from "./invoiceMatch";

export type ContextUsageProfile = {
  id: string;
  name: string;
  kind: UsageProfileKind;
  business_pct: number | null;
};

/** What the accountant knows about the business before it reads any bank line. */
export type AccountantContext = {
  ya: number;
  owner_name: string;
  business_names: string[];
  account_nature: "business_only";
  usage_profiles: ContextUsageProfile[];
  open_invoices: Array<Pick<OpenDocument, "number" | "buyer_name" | "grand_total" | "issue_date">>;
  customers: string[];
};

export type AccountantContextInput = {
  ya: number;
  ownerName: string;
  businessNames: string[];
  usageProfiles: UsageProfile[];
  openDocuments: OpenDocument[];
};

export function buildAccountantContext(input: AccountantContextInput): AccountantContext {
  return {
    ya: input.ya,
    owner_name: input.ownerName.trim(),
    business_names: input.businessNames.filter((name) => name.trim() !== ""),
    account_nature: "business_only",
    usage_profiles: input.usageProfiles.map((profile) => ({
      id: profile.id,
      name: profile.name,
      kind: profile.kind,
      business_pct: profile.years.find((year) => year.ya === input.ya)?.business_pct ?? null,
    })),
    open_invoices: input.openDocuments.map((doc) => ({
      number: doc.number,
      buyer_name: doc.buyer_name,
      grand_total: doc.grand_total,
      issue_date: doc.issue_date,
    })),
    customers: [...new Set(input.openDocuments.map((doc) => doc.buyer_name).filter(Boolean))],
  };
}

export const ALLOWED_EXPENSE_HEADS = EXPENSE_HEADS.map((head) => head.id);
