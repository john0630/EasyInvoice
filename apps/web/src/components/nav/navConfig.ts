import type { NavIconName } from "./NavIcon";

export type NavLink = {
  to: string;
  label: string;
  hint: string;
  icon: NavIconName;
};

export type NavGroup = {
  label: string;
  links: NavLink[];
};

export type NavSectionKey = "tax" | "invoicing";

export type NavSection = {
  key: NavSectionKey;
  label: string;
  groups: NavGroup[];
};

export type NavOptions = {
  /** Bank statements, Assets and Statements only apply to Form B (business income) filers. */
  formB: boolean;
  /** Team management needs Supabase; local mode has a single user. */
  cloud: boolean;
};

export function buildNavSections({ formB }: Pick<NavOptions, "formB">): NavSection[] {
  return [
    {
      key: "tax",
      label: "Tax",
      groups: [
        {
          label: "File your return",
          links: [
            { to: "/tax/wizard", label: "Tax wizard", hint: "Profile, income and reliefs", icon: "wizard" },
            { to: "/tax/pack", label: "MyTax pack", hint: "Figures to copy into MyTax", icon: "pack" },
          ],
        },
        {
          label: "Records",
          links: [
            { to: "/tax/ledger", label: "Ledger", hint: "Income and expenses", icon: "ledger" },
            { to: "/tax/vault", label: "Vault", hint: "Receipts and evidence", icon: "vault" },
            ...(formB
              ? ([
                  { to: "/tax/bank", label: "Bank statements", hint: "AI accountant reads your bank", icon: "bank" },
                  { to: "/tax/assets", label: "Assets", hint: "Car, laptop, equipment", icon: "assets" },
                  { to: "/tax/statements", label: "Statements", hint: "Form B accounts", icon: "statements" },
                ] satisfies NavLink[])
              : []),
          ],
        },
      ],
    },
    {
      key: "invoicing",
      label: "Invoicing",
      groups: [
        {
          label: "Sales",
          links: [
            { to: "/documents", label: "Documents", hint: "Proforma, invoices and receipts", icon: "documents" },
            { to: "/documents/import", label: "Import from Excel", hint: "Turn a ledger sheet into invoices", icon: "import" },
          ],
        },
        {
          label: "Purchases",
          links: [
            { to: "/self-billed", label: "Self-billed invoices", hint: "Issue bills for your suppliers", icon: "selfBilled" },
          ],
        },
      ],
    },
  ];
}

export const QUICK_CREATE: NavLink[] = [
  { to: "/documents/new/invoice", label: "Invoice", hint: "Bill a customer", icon: "invoice" },
  { to: "/documents/new/proforma", label: "Proforma", hint: "Quote before invoicing", icon: "proforma" },
  { to: "/documents/new/receipt", label: "Receipt", hint: "Confirm a payment", icon: "receipt" },
  { to: "/self-billed/new", label: "Self-billed invoice", hint: "On behalf of a supplier", icon: "selfBilled" },
  { to: "/tax/ledger#add-line", label: "Ledger line", hint: "Record income or an expense", icon: "ledger" },
];

export function buildAccountLinks({ cloud }: Pick<NavOptions, "cloud">): NavLink[] {
  if (cloud) {
    return [
      { to: "/settings", label: "Settings", hint: "Default seller details", icon: "settings" },
      { to: "/team", label: "Team", hint: "Invite and manage members", icon: "team" },
    ];
  }
  return [
    { to: "/settings", label: "Settings", hint: "Default seller details", icon: "settings" },
    { to: "/settings?tab=businesses", label: "Businesses", hint: "Seller profiles", icon: "business" },
    { to: "/settings?tab=contacts", label: "Saved catalog", hint: "Buyers, line items, notes", icon: "catalog" },
    { to: "/settings?tab=backup", label: "Backup & restore", hint: "Download or restore a zip", icon: "backup" },
  ];
}

function pathOf(to: string): string {
  return to.split(/[?#]/)[0];
}

function pathMatches(pathname: string, to: string): boolean {
  const base = pathOf(to);
  if (base === "/") return pathname === "/";
  return pathname === base || pathname.startsWith(`${base}/`);
}

/** The link whose path is the longest prefix of `pathname`, so /documents/import beats /documents. */
export function activeLinkTo(pathname: string, links: NavLink[]): string | null {
  let best: string | null = null;
  let bestLength = -1;
  for (const link of links) {
    const base = pathOf(link.to);
    if (pathMatches(pathname, link.to) && base.length > bestLength) {
      best = link.to;
      bestLength = base.length;
    }
  }
  return best;
}

export function sectionLinks(section: NavSection): NavLink[] {
  return section.groups.flatMap((group) => group.links);
}

export function sectionForPath(
  pathname: string,
  sections: NavSection[],
): NavSection | null {
  return (
    sections.find((section) => activeLinkTo(pathname, sectionLinks(section)) != null) ?? null
  );
}
