import type { LocalDataSnapshot } from "./localDataTypes";

export type LocalBackupModuleKey =
  | "documents"
  | "documentsProforma"
  | "documentsInvoice"
  | "documentsReceipt"
  | "selfBilled"
  | "businesses"
  | "buyers"
  | "suppliers"
  | "lineItems"
  | "notes"
  | "taxProfile"
  | "taxYears"
  | "taxLedger"
  | "taxVault"
  | "taxBooks"
  | "taxAssets"
  | "taxUsageProfiles"
  | "taxBankStatements"
  | "taxBankLines"
  | "taxPayeeRules"
  | "attachments";

export type LocalBackupModuleCount = {
  key: LocalBackupModuleKey;
  label: string;
  count: number;
  indent?: boolean;
  excludeFromTotal?: boolean;
};

export type LocalBackupCounts = {
  modules: LocalBackupModuleCount[];
  total: number;
};

export type LocalBackupCountChange = {
  key: LocalBackupModuleKey;
  label: string;
  current: number;
  backup: number;
  delta: number;
  changed: boolean;
  indent?: boolean;
};

export type LocalBackupCountComparison = {
  modules: LocalBackupCountChange[];
  currentTotal: number;
  backupTotal: number;
  totalDelta: number;
  totalChanged: boolean;
};

const MODULES: {
  key: LocalBackupModuleKey;
  label: string;
  indent?: boolean;
  excludeFromTotal?: boolean;
}[] = [
  { key: "documents", label: "Documents" },
  {
    key: "documentsProforma",
    label: "Proforma",
    indent: true,
    excludeFromTotal: true,
  },
  {
    key: "documentsInvoice",
    label: "Invoices",
    indent: true,
    excludeFromTotal: true,
  },
  {
    key: "documentsReceipt",
    label: "Receipts",
    indent: true,
    excludeFromTotal: true,
  },
  { key: "selfBilled", label: "Self-billed invoices" },
  { key: "businesses", label: "Businesses" },
  { key: "buyers", label: "Buyers" },
  { key: "suppliers", label: "Suppliers" },
  { key: "lineItems", label: "Saved line items" },
  { key: "notes", label: "Saved notes" },
  { key: "taxProfile", label: "Taxpayer profile" },
  { key: "taxYears", label: "Tax years" },
  { key: "taxLedger", label: "Ledger lines" },
  { key: "taxVault", label: "Vault files" },
  { key: "taxBooks", label: "Account books" },
  { key: "taxAssets", label: "Assets" },
  { key: "taxUsageProfiles", label: "Usage profiles" },
  { key: "taxBankStatements", label: "Bank statements" },
  { key: "taxBankLines", label: "Bank statement lines" },
  { key: "taxPayeeRules", label: "Remembered payees" },
  { key: "attachments", label: "Attachments" },
];

function arrayCount(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

function documentKindCount(documents: unknown[], kind: string): number {
  return documents.filter((doc) => {
    if (!doc || typeof doc !== "object") return false;
    return (doc as { kind?: unknown }).kind === kind;
  }).length;
}

export function countLocalBackupModules(
  snapshot: LocalDataSnapshot,
  attachmentCount: number,
): LocalBackupCounts {
  const documents = Array.isArray(snapshot.documents) ? snapshot.documents : [];
  const values: Record<LocalBackupModuleKey, number> = {
    documents: documents.length,
    documentsProforma: documentKindCount(documents, "proforma"),
    documentsInvoice: documentKindCount(documents, "invoice"),
    documentsReceipt: documentKindCount(documents, "receipt"),
    selfBilled: arrayCount(snapshot.selfBilled),
    businesses: arrayCount(snapshot.businesses),
    buyers: arrayCount(snapshot.buyers),
    suppliers: arrayCount(snapshot.suppliers),
    lineItems: arrayCount(snapshot.lineItems),
    notes: arrayCount(snapshot.notes),
    taxProfile: snapshot.taxProfile ? 1 : 0,
    taxYears: arrayCount(snapshot.taxYears),
    taxLedger: arrayCount(snapshot.taxLedger),
    taxVault: arrayCount(snapshot.taxVault),
    taxBooks: arrayCount(snapshot.taxBooks),
    taxAssets: arrayCount(snapshot.taxAssets),
    taxUsageProfiles: arrayCount(snapshot.taxUsageProfiles),
    taxBankStatements: arrayCount(snapshot.taxBankStatements),
    taxBankLines: arrayCount(snapshot.taxBankLines),
    taxPayeeRules: arrayCount(snapshot.taxPayeeRules),
    attachments: Math.max(0, attachmentCount),
  };

  const modules = MODULES.map((module) => ({
    ...module,
    count: values[module.key],
    indent: module.indent,
    excludeFromTotal: module.excludeFromTotal,
  }));
  return {
    modules,
    total: modules.reduce(
      (sum, module) => sum + (module.excludeFromTotal ? 0 : module.count),
      0,
    ),
  };
}

export function compareLocalBackupCounts(
  current: LocalBackupCounts,
  backup: LocalBackupCounts,
): LocalBackupCountComparison {
  const backupByKey = new Map(backup.modules.map((row) => [row.key, row.count]));
  const modules = current.modules.map((row) => {
    const backupCount = backupByKey.get(row.key) ?? 0;
    const delta = backupCount - row.count;
    return {
      key: row.key,
      label: row.label,
      current: row.count,
      backup: backupCount,
      delta,
      changed: delta !== 0,
      indent: row.indent,
    };
  });
  return {
    modules,
    currentTotal: current.total,
    backupTotal: backup.total,
    totalDelta: backup.total - current.total,
    totalChanged: backup.total !== current.total,
  };
}
