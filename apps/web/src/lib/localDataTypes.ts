export type LocalDataMeta = {
  activeBusinessId: string | null;
  localStorageImported: boolean;
  updatedAt: string;
};

export type LocalDataSnapshot = {
  documents: unknown[];
  businesses: unknown[];
  activeBusinessId: string | null;
  buyers: unknown[];
  lineItems: unknown[];
  notes: unknown[];
  selfBilled: unknown[];
  suppliers: unknown[];
  settings: unknown | null;
  taxProfile: unknown | null;
  taxYears: unknown[];
  taxLedger: unknown[];
  taxVault: unknown[];
  taxBooks: unknown[];
  taxAssets: unknown[];
  taxUsageProfiles: unknown[];
  taxBankStatements: unknown[];
  taxBankLines: unknown[];
  taxPayeeRules: unknown[];
  meta: LocalDataMeta;
};

export const BROWSER_KEYS = {
  documents: "easy-invoice-local-docs",
  businesses: "easy-invoice-local-businesses",
  activeBusinessId: "easy-invoice-local-active-business-id",
  buyers: "easy-invoice-local-buyers",
  lineItems: "easy-invoice-local-line-items",
  notes: "easy-invoice-local-notes",
  selfBilled: "easy-invoice-local-self-billed",
  suppliers: "easy-invoice-local-suppliers",
  settings: "easy-invoice-org-settings",
  taxProfile: "easy-invoice-tax-profile",
  taxYears: "easy-invoice-tax-years",
  taxLedger: "easy-invoice-tax-ledger",
  taxVault: "easy-invoice-tax-vault",
  taxBooks: "easy-invoice-tax-books",
  taxAssets: "easy-invoice-tax-assets",
  taxUsageProfiles: "easy-invoice-tax-usage-profiles",
  taxBankStatements: "easy-invoice-tax-bank-statements",
  taxBankLines: "easy-invoice-tax-bank-lines",
  taxPayeeRules: "easy-invoice-tax-payee-rules",
} as const;

export function emptySnapshot(now = new Date().toISOString()): LocalDataSnapshot {
  return {
    documents: [],
    businesses: [],
    activeBusinessId: null,
    buyers: [],
    lineItems: [],
    notes: [],
    selfBilled: [],
    suppliers: [],
    settings: null,
    taxProfile: null,
    taxYears: [],
    taxLedger: [],
    taxVault: [],
    taxBooks: [],
    taxAssets: [],
    taxUsageProfiles: [],
    taxBankStatements: [],
    taxBankLines: [],
    taxPayeeRules: [],
    meta: {
      activeBusinessId: null,
      localStorageImported: false,
      updatedAt: now,
    },
  };
}

export function isSnapshotEmpty(snapshot: LocalDataSnapshot): boolean {
  return (
    snapshot.documents.length === 0 &&
    snapshot.businesses.length === 0 &&
    snapshot.buyers.length === 0 &&
    snapshot.lineItems.length === 0 &&
    snapshot.notes.length === 0 &&
    (snapshot.selfBilled?.length ?? 0) === 0 &&
    (snapshot.suppliers?.length ?? 0) === 0 &&
    snapshot.settings == null &&
    snapshot.taxProfile == null &&
    (snapshot.taxYears?.length ?? 0) === 0 &&
    (snapshot.taxLedger?.length ?? 0) === 0 &&
    (snapshot.taxVault?.length ?? 0) === 0 &&
    (snapshot.taxBooks?.length ?? 0) === 0 &&
    (snapshot.taxAssets?.length ?? 0) === 0 &&
    (snapshot.taxUsageProfiles?.length ?? 0) === 0 &&
    (snapshot.taxBankStatements?.length ?? 0) === 0 &&
    (snapshot.taxBankLines?.length ?? 0) === 0 &&
    (snapshot.taxPayeeRules?.length ?? 0) === 0
  );
}

export function isValidSnapshot(value: unknown): value is LocalDataSnapshot {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.documents)) return false;
  if (!Array.isArray(v.businesses)) return false;
  if (!Array.isArray(v.buyers)) return false;
  if (!Array.isArray(v.lineItems)) return false;
  if (!Array.isArray(v.notes)) return false;
  if (v.selfBilled !== undefined && !Array.isArray(v.selfBilled)) return false;
  if (v.suppliers !== undefined && !Array.isArray(v.suppliers)) return false;
  if (!(v.settings === null || typeof v.settings === "object")) return false;
  if (
    v.taxProfile !== undefined &&
    !(v.taxProfile === null || typeof v.taxProfile === "object")
  ) {
    return false;
  }
  if (v.taxYears !== undefined && !Array.isArray(v.taxYears)) return false;
  if (v.taxLedger !== undefined && !Array.isArray(v.taxLedger)) return false;
  if (v.taxVault !== undefined && !Array.isArray(v.taxVault)) return false;
  if (v.taxBooks !== undefined && !Array.isArray(v.taxBooks)) return false;
  if (v.taxAssets !== undefined && !Array.isArray(v.taxAssets)) return false;
  if (v.taxUsageProfiles !== undefined && !Array.isArray(v.taxUsageProfiles)) {
    return false;
  }
  for (const key of ["taxBankStatements", "taxBankLines", "taxPayeeRules"] as const) {
    if (v[key] !== undefined && !Array.isArray(v[key])) return false;
  }
  if (!(v.activeBusinessId === null || typeof v.activeBusinessId === "string")) {
    return false;
  }
  if (!v.meta || typeof v.meta !== "object") return false;
  const meta = v.meta as Record<string, unknown>;
  if (
    !(
      meta.activeBusinessId === null ||
      typeof meta.activeBusinessId === "string"
    )
  ) {
    return false;
  }
  if (typeof meta.localStorageImported !== "boolean") return false;
  if (typeof meta.updatedAt !== "string") return false;
  return true;
}

function parseJsonUnknown(raw: string | null): unknown {
  if (raw == null || raw === "") return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function browserHasLocalData(
  getItem: (key: string) => string | null,
): boolean {
  return Object.values(BROWSER_KEYS).some((key) => {
    const raw = getItem(key);
    return raw != null && raw !== "";
  });
}

export function snapshotFromBrowserStorage(
  getItem: (key: string) => string | null,
  now = new Date().toISOString(),
): LocalDataSnapshot {
  const documents = parseJsonUnknown(getItem(BROWSER_KEYS.documents));
  const businesses = parseJsonUnknown(getItem(BROWSER_KEYS.businesses));
  const buyers = parseJsonUnknown(getItem(BROWSER_KEYS.buyers));
  const lineItems = parseJsonUnknown(getItem(BROWSER_KEYS.lineItems));
  const notes = parseJsonUnknown(getItem(BROWSER_KEYS.notes));
  const selfBilled = parseJsonUnknown(getItem(BROWSER_KEYS.selfBilled));
  const suppliers = parseJsonUnknown(getItem(BROWSER_KEYS.suppliers));
  const settings = parseJsonUnknown(getItem(BROWSER_KEYS.settings));
  const taxProfile = parseJsonUnknown(getItem(BROWSER_KEYS.taxProfile));
  const taxYears = parseJsonUnknown(getItem(BROWSER_KEYS.taxYears));
  const taxLedger = parseJsonUnknown(getItem(BROWSER_KEYS.taxLedger));
  const taxVault = parseJsonUnknown(getItem(BROWSER_KEYS.taxVault));
  const taxBooks = parseJsonUnknown(getItem(BROWSER_KEYS.taxBooks));
  const taxAssets = parseJsonUnknown(getItem(BROWSER_KEYS.taxAssets));
  const taxUsageProfiles = parseJsonUnknown(getItem(BROWSER_KEYS.taxUsageProfiles));
  const taxBankStatements = parseJsonUnknown(getItem(BROWSER_KEYS.taxBankStatements));
  const taxBankLines = parseJsonUnknown(getItem(BROWSER_KEYS.taxBankLines));
  const taxPayeeRules = parseJsonUnknown(getItem(BROWSER_KEYS.taxPayeeRules));
  const activeRaw = getItem(BROWSER_KEYS.activeBusinessId);
  let activeBusinessId: string | null = null;
  if (activeRaw && activeRaw.trim() !== "") {
    if (activeRaw.startsWith('"')) {
      try {
        const parsed = JSON.parse(activeRaw) as unknown;
        activeBusinessId = typeof parsed === "string" ? parsed : activeRaw;
      } catch {
        activeBusinessId = activeRaw;
      }
    } else {
      activeBusinessId = activeRaw;
    }
  }

  return {
    documents: Array.isArray(documents) ? documents : [],
    businesses: Array.isArray(businesses) ? businesses : [],
    activeBusinessId,
    buyers: Array.isArray(buyers) ? buyers : [],
    lineItems: Array.isArray(lineItems) ? lineItems : [],
    notes: Array.isArray(notes) ? notes : [],
    selfBilled: Array.isArray(selfBilled) ? selfBilled : [],
    suppliers: Array.isArray(suppliers) ? suppliers : [],
    settings:
      settings && typeof settings === "object" ? settings : null,
    taxProfile:
      taxProfile && typeof taxProfile === "object" ? taxProfile : null,
    taxYears: Array.isArray(taxYears) ? taxYears : [],
    taxLedger: Array.isArray(taxLedger) ? taxLedger : [],
    taxVault: Array.isArray(taxVault) ? taxVault : [],
    taxBooks: Array.isArray(taxBooks) ? taxBooks : [],
    taxAssets: Array.isArray(taxAssets) ? taxAssets : [],
    taxUsageProfiles: Array.isArray(taxUsageProfiles) ? taxUsageProfiles : [],
    taxBankStatements: Array.isArray(taxBankStatements) ? taxBankStatements : [],
    taxBankLines: Array.isArray(taxBankLines) ? taxBankLines : [],
    taxPayeeRules: Array.isArray(taxPayeeRules) ? taxPayeeRules : [],
    meta: {
      activeBusinessId,
      localStorageImported: true,
      updatedAt: now,
    },
  };
}

export function applySnapshotToBrowserStorage(
  snapshot: LocalDataSnapshot,
  setItem: (key: string, value: string) => void,
  removeItem?: (key: string) => void,
): void {
  setItem(BROWSER_KEYS.documents, JSON.stringify(snapshot.documents));
  setItem(BROWSER_KEYS.businesses, JSON.stringify(snapshot.businesses));
  setItem(BROWSER_KEYS.buyers, JSON.stringify(snapshot.buyers));
  setItem(BROWSER_KEYS.lineItems, JSON.stringify(snapshot.lineItems));
  setItem(BROWSER_KEYS.notes, JSON.stringify(snapshot.notes));
  setItem(BROWSER_KEYS.selfBilled, JSON.stringify(snapshot.selfBilled ?? []));
  setItem(BROWSER_KEYS.suppliers, JSON.stringify(snapshot.suppliers ?? []));

  const activeId = snapshot.activeBusinessId ?? snapshot.meta.activeBusinessId;
  if (activeId) {
    setItem(BROWSER_KEYS.activeBusinessId, activeId);
  } else if (removeItem) {
    removeItem(BROWSER_KEYS.activeBusinessId);
  }

  if (snapshot.settings == null) {
    if (removeItem) removeItem(BROWSER_KEYS.settings);
  } else {
    setItem(BROWSER_KEYS.settings, JSON.stringify(snapshot.settings));
  }

  setItem(BROWSER_KEYS.taxYears, JSON.stringify(snapshot.taxYears ?? []));
  setItem(BROWSER_KEYS.taxLedger, JSON.stringify(snapshot.taxLedger ?? []));
  setItem(BROWSER_KEYS.taxVault, JSON.stringify(snapshot.taxVault ?? []));
  setItem(BROWSER_KEYS.taxBooks, JSON.stringify(snapshot.taxBooks ?? []));
  setItem(BROWSER_KEYS.taxAssets, JSON.stringify(snapshot.taxAssets ?? []));
  setItem(
    BROWSER_KEYS.taxUsageProfiles,
    JSON.stringify(snapshot.taxUsageProfiles ?? []),
  );
  setItem(BROWSER_KEYS.taxBankStatements, JSON.stringify(snapshot.taxBankStatements ?? []));
  setItem(BROWSER_KEYS.taxBankLines, JSON.stringify(snapshot.taxBankLines ?? []));
  setItem(BROWSER_KEYS.taxPayeeRules, JSON.stringify(snapshot.taxPayeeRules ?? []));

  if (snapshot.taxProfile == null) {
    if (removeItem) removeItem(BROWSER_KEYS.taxProfile);
  } else {
    setItem(BROWSER_KEYS.taxProfile, JSON.stringify(snapshot.taxProfile));
  }
}

export function normalizeSnapshot(
  snapshot: LocalDataSnapshot,
  now = new Date().toISOString(),
): LocalDataSnapshot {
  const activeBusinessId =
    snapshot.activeBusinessId ?? snapshot.meta.activeBusinessId ?? null;
  return {
    ...snapshot,
    selfBilled: Array.isArray(snapshot.selfBilled) ? snapshot.selfBilled : [],
    suppliers: Array.isArray(snapshot.suppliers) ? snapshot.suppliers : [],
    taxProfile:
      snapshot.taxProfile && typeof snapshot.taxProfile === "object"
        ? snapshot.taxProfile
        : null,
    taxYears: Array.isArray(snapshot.taxYears) ? snapshot.taxYears : [],
    taxLedger: Array.isArray(snapshot.taxLedger) ? snapshot.taxLedger : [],
    taxVault: Array.isArray(snapshot.taxVault) ? snapshot.taxVault : [],
    taxBooks: Array.isArray(snapshot.taxBooks) ? snapshot.taxBooks : [],
    taxAssets: Array.isArray(snapshot.taxAssets) ? snapshot.taxAssets : [],
    taxUsageProfiles: Array.isArray(snapshot.taxUsageProfiles)
      ? snapshot.taxUsageProfiles
      : [],
    taxBankStatements: Array.isArray(snapshot.taxBankStatements) ? snapshot.taxBankStatements : [],
    taxBankLines: Array.isArray(snapshot.taxBankLines) ? snapshot.taxBankLines : [],
    taxPayeeRules: Array.isArray(snapshot.taxPayeeRules) ? snapshot.taxPayeeRules : [],
    activeBusinessId,
    meta: {
      ...snapshot.meta,
      activeBusinessId,
      updatedAt: now,
    },
  };
}
