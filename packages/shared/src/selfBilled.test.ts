import { describe, expect, it } from "vitest";
import {
  CLASSIFICATION_CODES,
  applySupplierIdentity,
  calculateSelfBilledTotals,
  defaultClassificationForScenario,
  validateSelfBilledInvoice,
  type SelfBilledInvoice,
  type SelfBilledLineItem,
  type SelfBilledSupplier,
} from "./selfBilled";

function supplier(
  patch: Partial<SelfBilledSupplier> = {},
): SelfBilledSupplier {
  return {
    supplier_type: "malaysian_business",
    name: "Pembekal Sdn Bhd",
    tin: "C2584563200",
    id_type: "BRN",
    id_number: "202001234567",
    sst_no: "NA",
    ttx_no: "NA",
    msic_code: "00000",
    business_activity: "NA",
    email: "",
    contact_number: "+60312345678",
    address_line: "Lot 1",
    city: "Kuala Lumpur",
    postcode: "50480",
    state: "14",
    country: "MYS",
    ...patch,
  };
}

function line(patch: Partial<SelfBilledLineItem> = {}): SelfBilledLineItem {
  return {
    classification_code: "036",
    description: "Advisory fee",
    quantity: 1,
    unit_price: 100,
    discount_percent: 0,
    tax_type: "06",
    tax_rate_percent: 0,
    exemption_reason: "",
    ...patch,
  };
}

function invoice(patch: Partial<SelfBilledInvoice> = {}): SelfBilledInvoice {
  return {
    number: "SBI-0001",
    issue_date: "2026-12-22",
    currency: "MYR",
    exchange_rate: 1,
    scenario: "other",
    supplier_reference: "",
    payment_mode: "",
    payment_terms: "",
    status: "draft",
    buyer: {
      name: "Pembeli Sdn Bhd",
      tin: "C1234567890",
      registration_no: "201901000001",
      sst_no: "NA",
      email: "",
      contact_number: "+60311112222",
      address_line: "Jalan 1",
      city: "Kuala Lumpur",
      postcode: "50000",
      state: "14",
      country: "MYS",
    },
    supplier: supplier(),
    line_items: [line()],
    ...patch,
  };
}

describe("applySupplierIdentity", () => {
  it("keeps a Malaysian business TIN and registration number", () => {
    const result = applySupplierIdentity(supplier());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.supplier.tin).toBe("C2584563200");
      expect(result.supplier.id_number).toBe("202001234567");
      expect(result.supplier.id_type).toBe("BRN");
    }
  });

  it("accepts a Malaysian business without a TIN", () => {
    const result = applySupplierIdentity(supplier({ tin: "" }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.supplier.tin).toBe("");
  });

  it("leaves a blank foreign business TIN blank", () => {
    const result = applySupplierIdentity(
      supplier({
        supplier_type: "foreign_business",
        tin: "",
        id_number: "",
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.supplier.tin).toBe("");
      expect(result.supplier.id_number).toBe("NA");
      expect(result.supplier.id_type).toBe("BRN");
    }
  });

  it("stores 000000000000 when a Malaysian individual provides only a TIN", () => {
    const result = applySupplierIdentity(
      supplier({
        supplier_type: "malaysian_individual",
        tin: "IG1234567890",
        id_type: "NRIC",
        id_number: "",
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.supplier.tin).toBe("IG1234567890");
      expect(result.supplier.id_number).toBe("000000000000");
    }
  });

  it("leaves TIN blank when a Malaysian individual provides only MyKad", () => {
    const result = applySupplierIdentity(
      supplier({
        supplier_type: "malaysian_individual",
        tin: "",
        id_type: "NRIC",
        id_number: "900101145678",
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.supplier.tin).toBe("");
      expect(result.supplier.id_number).toBe("900101145678");
    }
  });

  it("keeps both TIN and MyKad for a Malaysian individual", () => {
    const result = applySupplierIdentity(
      supplier({
        supplier_type: "malaysian_individual",
        tin: "IG1234567890",
        id_type: "NRIC",
        id_number: "900101145678",
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.supplier.tin).toBe("IG1234567890");
      expect(result.supplier.id_number).toBe("900101145678");
    }
  });

  it("leaves TIN blank when a foreign individual provides only a passport", () => {
    const result = applySupplierIdentity(
      supplier({
        supplier_type: "foreign_individual",
        tin: "",
        id_type: "PASSPORT",
        id_number: "A1234567",
        country: "SGP",
        state: "17",
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.supplier.tin).toBe("");
      expect(result.supplier.id_number).toBe("A1234567");
    }
  });

  it("rejects a foreign individual with neither TIN nor identification", () => {
    const result = applySupplierIdentity(
      supplier({
        supplier_type: "foreign_individual",
        tin: "",
        id_number: "",
      }),
    );
    expect(result.ok).toBe(false);
  });
});

describe("validateSelfBilledInvoice", () => {
  it("accepts a complete invoice", () => {
    const result = validateSelfBilledInvoice(invoice());
    expect(result.success).toBe(true);
  });

  it("accepts a complete invoice with a blank expense head", () => {
    const result = validateSelfBilledInvoice(invoice({ expense_head: "" }));
    expect(result.success).toBe(true);
  });

  it("accepts an invoice when city and postcode are written in the address", () => {
    const result = validateSelfBilledInvoice(
      invoice({
        buyer: {
          ...invoice().buyer,
          address_line: "Jalan 1, 50000 Kuala Lumpur",
          city: "",
          postcode: "",
        },
        supplier: supplier({
          address_line: "Lot 1, 50480 Kuala Lumpur",
          city: "",
          postcode: "",
        }),
      }),
    );
    expect(result.success).toBe(true);
  });

  it("accepts an invoice with a blank buyer TIN", () => {
    const result = validateSelfBilledInvoice(
      invoice({
        buyer: { ...invoice().buyer, tin: "" },
      }),
    );
    expect(result.success).toBe(true);
  });

  it("accepts a supplier with no address", () => {
    const result = validateSelfBilledInvoice(
      invoice({
        supplier: supplier({ address_line: "", city: "", postcode: "" }),
      }),
    );
    expect(result.success).toBe(true);
  });

  it("accepts a buyer whose registration number is on the business name line", () => {
    const result = validateSelfBilledInvoice(
      invoice({
        buyer: {
          ...invoice().buyer,
          name: "NYVOTIC DIGITAL (202603104588)",
          registration_no: "",
        },
      }),
    );
    expect(result.success).toBe(true);
  });

  it("rejects an MSIC code that is not 5 digits", () => {
    const result = validateSelfBilledInvoice(
      invoice({ supplier: supplier({ msic_code: "123" }) }),
    );
    expect(result.success).toBe(false);
  });

  it("rejects a classification code that is not 3 digits", () => {
    const result = validateSelfBilledInvoice(
      invoice({ line_items: [line({ classification_code: "36" })] }),
    );
    expect(result.success).toBe(false);
  });

  it("rejects a classification code that is not on the LHDN list", () => {
    const result = validateSelfBilledInvoice(
      invoice({ line_items: [line({ classification_code: "999" })] }),
    );
    expect(result.success).toBe(false);
  });

  it("requires an exemption reason for tax type E", () => {
    const result = validateSelfBilledInvoice(
      invoice({
        line_items: [line({ tax_type: "E", exemption_reason: "" })],
      }),
    );
    expect(result.success).toBe(false);
  });

  it("requires an exchange rate when currency is not MYR", () => {
    const result = validateSelfBilledInvoice(
      invoice({ currency: "USD", exchange_rate: 0 }),
    );
    expect(result.success).toBe(false);
  });
});

describe("calculateSelfBilledTotals", () => {
  it("applies discount and mixed tax lines", () => {
    const totals = calculateSelfBilledTotals([
      line({
        quantity: 2,
        unit_price: 100,
        discount_percent: 10,
        tax_type: "02",
        tax_rate_percent: 8,
      }),
      line({
        unit_price: 50,
        tax_type: "06",
        tax_rate_percent: 0,
      }),
    ]);

    expect(totals.total_excluding_tax).toBe(230);
    expect(totals.total_tax_amount).toBe(14.4);
    expect(totals.total_including_tax).toBe(244.4);
    expect(totals.total_payable_amount).toBe(244.4);
  });

  it("charges zero tax for tax type 06 and E", () => {
    const totals = calculateSelfBilledTotals([
      line({ tax_type: "06", tax_rate_percent: 8, unit_price: 100 }),
      line({
        tax_type: "E",
        tax_rate_percent: 8,
        unit_price: 40,
        exemption_reason: "Exempt under gazette",
      }),
    ]);
    expect(totals.total_tax_amount).toBe(0);
    expect(totals.total_payable_amount).toBe(140);
  });
});

describe("defaultClassificationForScenario", () => {
  it("maps importation of services to 035", () => {
    expect(defaultClassificationForScenario("import_services")).toBe("035");
  });
});

describe("CLASSIFICATION_CODES", () => {
  it("lists the official LHDN codes from 001 to 045 with descriptions", () => {
    expect(CLASSIFICATION_CODES).toHaveLength(45);
    expect(CLASSIFICATION_CODES.map((item) => item.code)).toEqual(
      Array.from({ length: 45 }, (_, index) =>
        String(index + 1).padStart(3, "0"),
      ),
    );
    expect(
      CLASSIFICATION_CODES.find((item) => item.code === "036")?.description,
    ).toBe("Self-billed - Others");
    expect(
      CLASSIFICATION_CODES.find((item) => item.code === "025")?.description,
    ).toBe("Motor vehicle");
  });
});
