export type SupplierType =
  | "malaysian_business"
  | "foreign_business"
  | "malaysian_individual"
  | "foreign_individual";

export type SelfBilledIdType = "BRN" | "NRIC" | "ARMY" | "PASSPORT";

export type SelfBilledTaxType = "01" | "02" | "03" | "04" | "05" | "06" | "E";

export type SelfBilledScenario =
  | "ecommerce"
  | "betting"
  | "import_goods"
  | "import_services"
  | "other"
  | "agent_monetary"
  | "agent_non_monetary";

export type SelfBilledStatus = "draft" | "ready";

export const GENERAL_TIN_PUBLIC = "EI00000000010";
export const GENERAL_TIN_FOREIGN_SUPPLIER = "EI00000000030";
export const ID_PLACEHOLDER_TIN_ONLY = "000000000000";

export const SELF_BILLED_SCENARIOS: {
  id: SelfBilledScenario;
  label: string;
  classification: string;
}[] = [
  { id: "ecommerce", label: "E-commerce", classification: "009" },
  { id: "betting", label: "Betting and gaming payout", classification: "033" },
  { id: "import_goods", label: "Importation of goods", classification: "034" },
  {
    id: "import_services",
    label: "Importation of services",
    classification: "035",
  },
  { id: "other", label: "Other self-billed", classification: "036" },
  {
    id: "agent_monetary",
    label: "Monetary payment to agents, dealers, or distributors",
    classification: "037",
  },
  {
    id: "agent_non_monetary",
    label: "Non-monetary payment to agents, dealers, or distributors",
    classification: "045",
  },
];

export const CLASSIFICATION_CODES: { code: string; description: string }[] = [
  { code: "001", description: "Breastfeeding equipment" },
  { code: "002", description: "Child care centres and kindergartens fees" },
  { code: "003", description: "Computer, smartphone or tablet" },
  { code: "004", description: "Consolidated e-Invoice" },
  {
    code: "005",
    description:
      "Construction materials (as specified under Fourth Schedule of the Lembaga Pembangunan Industri Pembinaan Malaysia Act 1994)",
  },
  { code: "006", description: "Disbursement" },
  { code: "007", description: "Donation" },
  { code: "008", description: "e-Commerce - e-Invoice to buyer / purchaser" },
  {
    code: "009",
    description: "e-Commerce - Self-billed e-Invoice to seller, logistics, etc.",
  },
  { code: "010", description: "Education fees" },
  { code: "011", description: "Goods on consignment (Consignor)" },
  { code: "012", description: "Goods on consignment (Consignee)" },
  { code: "013", description: "Gym membership" },
  { code: "014", description: "Insurance - Education and medical benefits" },
  { code: "015", description: "Insurance - Takaful or life insurance" },
  { code: "016", description: "Interest and financing expenses" },
  { code: "017", description: "Internet subscription" },
  { code: "018", description: "Land and building" },
  {
    code: "019",
    description:
      "Medical examination for learning disabilities and early intervention or rehabilitation treatments of learning disabilities",
  },
  { code: "020", description: "Medical examination or vaccination expenses" },
  { code: "021", description: "Medical expenses for serious diseases" },
  { code: "022", description: "Others" },
  {
    code: "023",
    description: "Petroleum operations (as defined in Petroleum (Income Tax) Act 1967)",
  },
  {
    code: "024",
    description: "Private retirement scheme or deferred annuity scheme",
  },
  { code: "025", description: "Motor vehicle" },
  {
    code: "026",
    description:
      "Subscription of books / journals / magazines / newspapers / other similar publications",
  },
  { code: "027", description: "Reimbursement" },
  { code: "028", description: "Rental of motor vehicle" },
  {
    code: "029",
    description:
      "EV charging facilities (Installation, rental, sale / purchase or subscription fees)",
  },
  { code: "030", description: "Repair and maintenance" },
  { code: "031", description: "Research and development" },
  { code: "032", description: "Foreign income" },
  { code: "033", description: "Self-billed - Betting and gaming" },
  { code: "034", description: "Self-billed - Importation of goods" },
  { code: "035", description: "Self-billed - Importation of services" },
  { code: "036", description: "Self-billed - Others" },
  {
    code: "037",
    description:
      "Self-billed - Monetary payment to agents, dealers or distributors",
  },
  {
    code: "038",
    description:
      "Sports equipment, rental / entry fees for sports facilities, registration in sports competition or sports training fees imposed by associations / sports clubs / companies registered with the Sports Commissioner or Companies Commission of Malaysia and carrying out sports activities as listed under the Sports Development Act 1997",
  },
  { code: "039", description: "Supporting equipment for disabled person" },
  { code: "040", description: "Voluntary contribution to approved provident fund" },
  { code: "041", description: "Dental examination or treatment" },
  { code: "042", description: "Fertility treatment" },
  {
    code: "043",
    description:
      "Treatment and home care nursing, daycare centres and residential care centers",
  },
  { code: "044", description: "Vouchers, gift cards, loyalty points, etc" },
  {
    code: "045",
    description:
      "Self-billed - Non-monetary payment to agents, dealers or distributors",
  },
];

export const SELF_BILLED_TAX_TYPES: { id: SelfBilledTaxType; label: string }[] = [
  { id: "01", label: "Sales tax" },
  { id: "02", label: "Service tax" },
  { id: "03", label: "Tourism tax" },
  { id: "04", label: "High-value goods tax" },
  { id: "05", label: "Sales tax on low value goods" },
  { id: "06", label: "Not applicable" },
  { id: "E", label: "Tax exemption" },
];

export const MALAYSIA_STATE_CODES: { code: string; name: string }[] = [
  { code: "01", name: "Johor" },
  { code: "02", name: "Kedah" },
  { code: "03", name: "Kelantan" },
  { code: "04", name: "Melaka" },
  { code: "05", name: "Negeri Sembilan" },
  { code: "06", name: "Pahang" },
  { code: "07", name: "Pulau Pinang" },
  { code: "08", name: "Perak" },
  { code: "09", name: "Perlis" },
  { code: "10", name: "Selangor" },
  { code: "11", name: "Terengganu" },
  { code: "12", name: "Sabah" },
  { code: "13", name: "Sarawak" },
  { code: "14", name: "W.P. Kuala Lumpur" },
  { code: "15", name: "W.P. Labuan" },
  { code: "16", name: "W.P. Putrajaya" },
  { code: "17", name: "Not applicable" },
];

export interface SelfBilledAddress {
  address_line: string;
  city: string;
  postcode: string;
  state: string;
  country: string;
}

export interface SelfBilledBuyer extends SelfBilledAddress {
  name: string;
  tin: string;
  registration_no: string;
  sst_no: string;
  email: string;
  contact_number: string;
}

export interface SelfBilledSupplier extends SelfBilledAddress {
  supplier_type: SupplierType;
  name: string;
  tin: string;
  id_type: SelfBilledIdType;
  id_number: string;
  sst_no: string;
  ttx_no: string;
  msic_code: string;
  business_activity: string;
  email: string;
  contact_number: string;
}

export interface SelfBilledLineItem {
  classification_code: string;
  description: string;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  tax_type: SelfBilledTaxType;
  tax_rate_percent: number;
  exemption_reason: string;
}

export interface SelfBilledInvoice {
  number: string;
  issue_date: string;
  currency: string;
  exchange_rate: number;
  scenario: SelfBilledScenario;
  supplier_reference: string;
  payment_mode: string;
  payment_terms: string;
  status: SelfBilledStatus;
  buyer: SelfBilledBuyer;
  supplier: SelfBilledSupplier;
  line_items: SelfBilledLineItem[];
  expense_head?: string;
}

export interface SelfBilledTotals {
  total_excluding_tax: number;
  total_tax_amount: number;
  total_including_tax: number;
  total_payable_amount: number;
}

export interface SelfBilledIssue {
  path: string;
  message: string;
}

export type IdentityResult =
  | { ok: true; supplier: SelfBilledSupplier }
  | { ok: false; message: string };

export type SelfBilledValidation =
  | { success: true; data: SelfBilledInvoice; totals: SelfBilledTotals }
  | { success: false; issues: SelfBilledIssue[] };

const PERCENT_TAX_TYPES: SelfBilledTaxType[] = ["01", "02", "03", "04", "05"];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function blank(value: string | undefined): boolean {
  return !value || value.trim() === "";
}

export function defaultClassificationForScenario(
  scenario: SelfBilledScenario,
): string {
  return (
    SELF_BILLED_SCENARIOS.find((item) => item.id === scenario)?.classification ??
    "036"
  );
}

export function emptySelfBilledBuyer(): SelfBilledBuyer {
  return {
    name: "",
    tin: "",
    registration_no: "",
    sst_no: "NA",
    email: "",
    contact_number: "",
    address_line: "",
    city: "",
    postcode: "",
    state: "14",
    country: "MYS",
  };
}

export function emptySelfBilledSupplier(): SelfBilledSupplier {
  return {
    supplier_type: "malaysian_business",
    name: "",
    tin: "",
    id_type: "BRN",
    id_number: "",
    sst_no: "NA",
    ttx_no: "NA",
    msic_code: "00000",
    business_activity: "NA",
    email: "",
    contact_number: "",
    address_line: "",
    city: "",
    postcode: "",
    state: "14",
    country: "MYS",
  };
}

export function emptySelfBilledLine(
  scenario: SelfBilledScenario = "other",
): SelfBilledLineItem {
  return {
    classification_code: defaultClassificationForScenario(scenario),
    description: "",
    quantity: 1,
    unit_price: 0,
    discount_percent: 0,
    tax_type: "06",
    tax_rate_percent: 0,
    exemption_reason: "",
  };
}

export function applySupplierIdentity(
  supplier: SelfBilledSupplier,
): IdentityResult {
  const tin = supplier.tin.trim();
  const idNumber = supplier.id_number.trim();

  if (supplier.supplier_type === "malaysian_business") {
    if (!idNumber) {
      return { ok: false, message: "Supplier registration number is required" };
    }
    return {
      ok: true,
      supplier: { ...supplier, tin, id_type: "BRN", id_number: idNumber },
    };
  }

  if (supplier.supplier_type === "foreign_business") {
    return {
      ok: true,
      supplier: {
        ...supplier,
        tin,
        id_type: "BRN",
        id_number: idNumber || "NA",
      },
    };
  }

  if (supplier.supplier_type === "malaysian_individual") {
    if (!tin && !idNumber) {
      return {
        ok: false,
        message: "Enter the supplier TIN or MyKad / MyTentera number",
      };
    }
    const idType: SelfBilledIdType =
      supplier.id_type === "ARMY" ? "ARMY" : "NRIC";
    return {
      ok: true,
      supplier: {
        ...supplier,
        tin,
        id_type: idType,
        id_number: idNumber || ID_PLACEHOLDER_TIN_ONLY,
      },
    };
  }

  if (!tin && !idNumber) {
    return {
      ok: false,
      message: "Enter the supplier TIN or passport / MyPR / MyKAS number",
    };
  }
  const idType: SelfBilledIdType =
    supplier.id_type === "NRIC" ? "NRIC" : "PASSPORT";
  return {
    ok: true,
    supplier: {
      ...supplier,
      tin,
      id_type: idType,
      id_number: idNumber || ID_PLACEHOLDER_TIN_ONLY,
    },
  };
}

export function lineTaxableAmount(item: SelfBilledLineItem): number {
  const gross = item.quantity * item.unit_price;
  const discount = gross * (item.discount_percent / 100);
  return round2(gross - discount);
}

export function lineTaxAmount(item: SelfBilledLineItem): number {
  if (!PERCENT_TAX_TYPES.includes(item.tax_type)) return 0;
  return round2(lineTaxableAmount(item) * (item.tax_rate_percent / 100));
}

export function calculateSelfBilledTotals(
  items: SelfBilledLineItem[],
): SelfBilledTotals {
  let excluding = 0;
  let tax = 0;
  for (const item of items) {
    excluding += lineTaxableAmount(item);
    tax += lineTaxAmount(item);
  }
  const total_excluding_tax = round2(excluding);
  const total_tax_amount = round2(tax);
  const total_including_tax = round2(total_excluding_tax + total_tax_amount);
  return {
    total_excluding_tax,
    total_tax_amount,
    total_including_tax,
    total_payable_amount: total_including_tax,
  };
}

function requireText(
  issues: SelfBilledIssue[],
  path: string,
  value: string,
  message: string,
) {
  if (blank(value)) issues.push({ path, message });
}

function validateAddress(
  issues: SelfBilledIssue[],
  prefix: string,
  address: SelfBilledAddress,
  label: string,
  addressRequired: boolean,
) {
  if (addressRequired) {
    requireText(issues, `${prefix}.address_line`, address.address_line, `${label} address is required`);
  }
  requireText(issues, `${prefix}.country`, address.country, `${label} country is required`);
  if (address.country.trim().toUpperCase() === "MYS") {
    if (!/^(0[1-9]|1[0-6])$/.test(address.state.trim())) {
      issues.push({
        path: `${prefix}.state`,
        message: `${label} state must be a Malaysian state code from 01 to 16`,
      });
    }
  } else if (address.state.trim() !== "17") {
    issues.push({
      path: `${prefix}.state`,
      message: `${label} state must be 17 when the country is not Malaysia`,
    });
  }
}

function validateTin(issues: SelfBilledIssue[], path: string, tin: string, label: string) {
  const value = tin.trim();
  if (value.length > 14) {
    issues.push({ path, message: `${label} TIN must be at most 14 characters` });
  }
}

export function validateSelfBilledInvoice(
  invoice: SelfBilledInvoice,
): SelfBilledValidation {
  const issues: SelfBilledIssue[] = [];
  const identity = applySupplierIdentity(invoice.supplier);
  const supplier = identity.ok ? identity.supplier : invoice.supplier;

  if (blank(invoice.number) || invoice.number.trim().length > 50) {
    issues.push({
      path: "number",
      message: "Invoice number is required and must be at most 50 characters",
    });
  }
  requireText(issues, "issue_date", invoice.issue_date, "Issue date is required");
  if (!/^[A-Z]{3}$/.test(invoice.currency.trim().toUpperCase())) {
    issues.push({ path: "currency", message: "Currency must be a 3-letter code" });
  }
  if (invoice.currency.trim().toUpperCase() === "MYR") {
    if (invoice.exchange_rate !== 1 && invoice.exchange_rate <= 0) {
      issues.push({ path: "exchange_rate", message: "Exchange rate must be greater than 0" });
    }
  } else if (!(invoice.exchange_rate > 0)) {
    issues.push({
      path: "exchange_rate",
      message: "Exchange rate is required when currency is not MYR",
    });
  }

  requireText(issues, "buyer.name", invoice.buyer.name, "Buyer name is required");
  validateTin(issues, "buyer.tin", invoice.buyer.tin, "Buyer");
  requireText(issues, "buyer.sst_no", invoice.buyer.sst_no, "Buyer SST number is required");
  requireText(
    issues,
    "buyer.contact_number",
    invoice.buyer.contact_number,
    "Buyer contact number is required",
  );
  validateAddress(issues, "buyer", invoice.buyer, "Buyer", true);

  requireText(issues, "supplier.name", supplier.name, "Supplier name is required");
  if (!identity.ok) {
    issues.push({ path: "supplier.tin", message: identity.message });
  } else {
    validateTin(issues, "supplier.tin", supplier.tin, "Supplier");
    requireText(
      issues,
      "supplier.id_number",
      supplier.id_number,
      "Supplier identification number is required",
    );
  }
  requireText(issues, "supplier.sst_no", supplier.sst_no, "Supplier SST number is required");
  requireText(
    issues,
    "supplier.ttx_no",
    supplier.ttx_no,
    "Supplier tourism tax number is required",
  );
  if (!/^\d{5}$/.test(supplier.msic_code.trim())) {
    issues.push({ path: "supplier.msic_code", message: "MSIC code must be 5 digits" });
  }
  requireText(
    issues,
    "supplier.business_activity",
    supplier.business_activity,
    "Supplier business activity is required",
  );
  requireText(
    issues,
    "supplier.contact_number",
    supplier.contact_number,
    "Supplier contact number is required",
  );
  validateAddress(issues, "supplier", supplier, "Supplier", false);

  if (invoice.line_items.length === 0) {
    issues.push({ path: "line_items", message: "At least one line item is required" });
  }

  invoice.line_items.forEach((item, index) => {
    const path = `line_items.${index}`;
    if (
      !CLASSIFICATION_CODES.some(
        (entry) => entry.code === item.classification_code.trim(),
      )
    ) {
      issues.push({
        path: `${path}.classification_code`,
        message: "Classification code must be an LHDN classification code",
      });
    }
    requireText(issues, `${path}.description`, item.description, "Line description is required");
    if (item.description.trim().length > 300) {
      issues.push({
        path: `${path}.description`,
        message: "Line description must be at most 300 characters",
      });
    }
    if (!(item.quantity > 0)) {
      issues.push({ path: `${path}.quantity`, message: "Quantity must be greater than 0" });
    }
    if (item.unit_price < 0 || item.discount_percent < 0 || item.tax_rate_percent < 0) {
      issues.push({ path, message: "Amounts cannot be negative" });
    }
    if (item.discount_percent > 100 || item.tax_rate_percent > 100) {
      issues.push({ path, message: "Discount and tax rate must be at most 100" });
    }
    if (item.tax_type === "E" && blank(item.exemption_reason)) {
      issues.push({
        path: `${path}.exemption_reason`,
        message: "Exemption reason is required",
      });
    }
  });

  if (issues.length > 0) return { success: false, issues };

  const normalized: SelfBilledInvoice = {
    ...invoice,
    number: invoice.number.trim(),
    currency: invoice.currency.trim().toUpperCase(),
    exchange_rate:
      invoice.currency.trim().toUpperCase() === "MYR" ? 1 : invoice.exchange_rate,
    supplier,
    status: "ready",
  };
  return {
    success: true,
    data: normalized,
    totals: calculateSelfBilledTotals(normalized.line_items),
  };
}

export function buyerFromProfile(profile: {
  name?: string;
  tax_id?: string;
  tin?: string;
  registration_no?: string;
  sst_no?: string;
  email?: string;
  phone?: string;
  contact_number?: string;
  address?: string;
  address_line?: string;
  city?: string;
  postcode?: string;
  state?: string;
  country?: string;
}): SelfBilledBuyer {
  const base = emptySelfBilledBuyer();
  return {
    ...base,
    name: profile.name ?? "",
    tin: profile.tin || profile.tax_id || "",
    registration_no: profile.registration_no ?? "",
    sst_no: profile.sst_no || "NA",
    email: profile.email ?? "",
    contact_number: profile.contact_number || profile.phone || "",
    address_line: profile.address_line || profile.address || "",
    city: profile.city ?? "",
    postcode: profile.postcode ?? "",
    state: profile.state || base.state,
    country: profile.country || base.country,
  };
}
