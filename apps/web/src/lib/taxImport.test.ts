import { describe, expect, it } from "vitest";
import {
  buildImportedLedgerLine,
  canImportDocument,
  importAmount,
} from "./taxImport";

describe("tax import", () => {
  it("imports invoice grand_total", () => {
    expect(
      importAmount({
        kind: "invoice",
        grand_total: 1500,
        amount_paid: null,
      }),
    ).toBe(1500);
  });

  it("imports receipt amount_paid when present", () => {
    expect(
      importAmount({
        kind: "receipt",
        grand_total: 1500,
        amount_paid: 1200,
      }),
    ).toBe(1200);
  });

  it("blocks proforma", () => {
    expect(
      canImportDocument({ kind: "proforma", id: "p1" }, []),
    ).toEqual({ ok: false, reason: "Proforma invoices cannot be imported" });
  });

  it("blocks duplicate import", () => {
    expect(
      canImportDocument({ kind: "invoice", id: "inv-1" }, [
        { source_document_id: "inv-1", id: "line-9" },
      ]),
    ).toEqual({
      ok: false,
      reason: "Already imported",
      existingLineId: "line-9",
    });
  });

  it("imports receipt grand_total when amount_paid is missing", () => {
    expect(
      importAmount({
        kind: "receipt",
        grand_total: 1500,
        amount_paid: null,
      }),
    ).toBe(1500);
  });

  it("imports receipt grand_total when amount_paid is 0", () => {
    expect(
      importAmount({
        kind: "receipt",
        grand_total: 1500,
        amount_paid: 0,
      }),
    ).toBe(1500);
  });

  it("allows invoice import when not already imported", () => {
    expect(canImportDocument({ kind: "invoice", id: "inv-2" }, [])).toEqual({
      ok: true,
    });
  });

  it("blocks self-billed invoices", () => {
    expect(
      canImportDocument({ kind: "self_billed", id: "sb-1" }, []),
    ).toEqual({
      ok: false,
      reason: "Self-billed invoices cannot be imported",
    });
  });

  it("builds a taxable business income line from an invoice", () => {
    const line = buildImportedLedgerLine(
      {
        id: "inv-1",
        kind: "invoice",
        number: "INV-0001",
        issue_date: "2026-03-15",
        grand_total: 1500,
        amount_paid: null,
      },
      2026,
    );
    expect(line).toMatchObject({
      kind: "business_income",
      tax_treatment: "taxable",
      source: "invoice_import",
      source_document_id: "inv-1",
      amount: 1500,
      description: "invoice INV-0001",
      date: "2026-03-15",
      ya: 2026,
    });
    expect(line.id).toEqual(expect.any(String));
    expect(line.id.length).toBeGreaterThan(0);
  });
});
