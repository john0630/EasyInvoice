import type { TaxYearStatus } from "./taxStorage";
import type { DashboardModel } from "./taxDashboard";

export type FilingCheck = {
  id: string;
  label: string;
  detail: string;
  done: boolean;
  href: string;
};

export function dashboardStatusLabel(status: TaxYearStatus): string {
  if (status === "pack_ready") return "Ready for pack";
  if (status === "in_progress") return "In progress";
  return "Draft";
}

export function incomeShare(amount: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, (amount / total) * 100));
}

export function reliefShare(claimed: number, cap: number): number {
  if (cap <= 0) return claimed > 0 ? 100 : 0;
  return Math.max(0, Math.min(100, (claimed / cap) * 100));
}

export function filingChecklist(model: DashboardModel): FilingCheck[] {
  const missing = new Set(model.gaps.missing);
  const profileDone = ![
    "Full name",
    "Identity number",
    "TIN",
    "Resident status",
  ].some((item) => missing.has(item));

  return [
    {
      id: "profile",
      label: "Identity and TIN",
      detail: "Name, MyKad or passport, and tax number",
      done: profileDone,
      href: "/tax/wizard",
    },
    {
      id: "income",
      label: "Income sources",
      detail: "Job, business, or other income selected",
      done: !missing.has("Income sources"),
      href: "/tax/wizard",
    },
    {
      id: "salary",
      label: "Salary figures",
      detail: "Gross pay and PCB from Form EA",
      done: !missing.has("EA gross and PCB"),
      href: "/tax/wizard",
    },
    {
      id: "business",
      label: "Business records",
      detail:
        model.form === "B"
          ? "Business income on the ledger, or a zero-income confirmation"
          : "Not needed on Form BE",
      done:
        model.form !== "B" ||
        !missing.has("Business income or zero-business confirmation"),
      href: model.form === "B" ? "/tax/ledger" : "/tax/wizard",
    },
    {
      id: "estimate",
      label: "Tax estimate",
      detail: "Enough figures to estimate payable tax or refund",
      done: model.computation != null,
      href: "/tax/wizard",
    },
    {
      id: "vault",
      label: "Classified evidence",
      detail: "Uploaded files sorted in the vault",
      done: !missing.has("Unclassified vault files"),
      href: "/tax/vault",
    },
    {
      id: "pack",
      label: "Pack ready",
      detail: "No blocking gaps left before MyTax",
      done: missing.size === 0,
      href: "/tax/pack",
    },
  ];
}

export function filingProgress(model: DashboardModel): {
  done: number;
  total: number;
  percent: number;
} {
  const items = filingChecklist(model);
  const done = items.filter((item) => item.done).length;
  return {
    done,
    total: items.length,
    percent: Math.round((done / items.length) * 100),
  };
}

export function taxOutcomeLabel(model: DashboardModel): string {
  if (!model.computation) return "Estimate not ready";
  if (model.computation.tax_refund > 0) return "Estimated refund";
  if (model.computation.tax_payable > 0) return "Estimated tax payable";
  return "No tax payable";
}
