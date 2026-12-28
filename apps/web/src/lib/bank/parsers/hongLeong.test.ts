import { describe, expect, it } from "vitest";
import {
  OCTOBER_ROWS,
  buildHongLeongItems,
  type FixtureRow,
} from "../__fixtures__/hongLeongFixture";
import { isHongLeong, parseHongLeong } from "./hongLeong";

function parseOk(items: ReturnType<typeof buildHongLeongItems>) {
  const result = parseHongLeong(items);
  if (!result.ok) throw new Error(result.error);
  return result.statement;
}

describe("parseHongLeong", () => {
  it("detects the statement", () => {
    expect(isHongLeong(buildHongLeongItems({ opening: 0, rows: [] }))).toBe(true);
    expect(isHongLeong([{ page: 1, x: 0, y: 0, width: 10, str: "MAYBANK" }])).toBe(false);
  });

  it("reads the header", () => {
    const statement = parseOk(
      buildHongLeongItems({ opening: 11572.13, rows: OCTOBER_ROWS }),
    );
    expect(statement).toMatchObject({
      bank: "hong_leong",
      account_name: "ACME TECH SOLUTIONS",
      account_number: "12345678901",
      currency: "MYR",
      period_start: "2026-09-14",
      period_end: "2026-10-13",
      statement_date: "2026-10-13",
      opening_balance: 11572.13,
      closing_balance: 14098.06,
      footer: {
        withdrawal_count: 4,
        withdrawal_total: 285.7,
        deposit_count: 2,
        deposit_total: 2811.63,
      },
    });
  });

  it("reads direction from the columns and keeps same-day lines without balances", () => {
    const statement = parseOk(
      buildHongLeongItems({ opening: 11572.13, rows: OCTOBER_ROWS }),
    );
    expect(statement.lines.map((line) => [line.date, line.direction, line.amount, line.balance])).toEqual([
      ["2026-09-29", "out", 38.4, 11533.73],
      ["2026-10-01", "out", 6.5, null],
      ["2026-10-01", "out", 100, null],
      ["2026-10-01", "in", 11.63, 11438.86],
      ["2026-10-09", "in", 2800, 14238.86],
      ["2026-10-13", "out", 140.8, 14098.06],
    ]);
    expect(statement.lines.map((line) => line.seq)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("extracts type, details, counterparty and reference", () => {
    const statement = parseOk(
      buildHongLeongItems({ opening: 11572.13, rows: OCTOBER_ROWS }),
    );
    expect(statement.lines[0]).toMatchObject({
      type_text: "DuitNow QR",
      details: ["QR Payment", "SPEEDY MOTORSPORTS", "20260929HLBBMYKL030OQR00000001"],
      counterparty: "SPEEDY MOTORSPORTS",
      reference: "20260929HLBBMYKL030OQR00000001",
    });
    expect(statement.lines[3]).toMatchObject({ type_text: "Interest", details: [], counterparty: null });
    expect(statement.lines[4]).toMatchObject({ counterparty: "GLOBEX DIGITAL HOLDING" });
    expect(statement.lines[5]).toMatchObject({
      counterparty: "BADAN PENGURUSAN BERSAMA CONTOH",
      reference: "4100000007",
    });
  });

  it("picks the payee over a memo line and a reference code", () => {
    const rows: FixtureRow[] = [
      {
        date: "14-07-2026",
        type: "HLConnect DuitNow-previously Inst",
        details: ["Fund transfer", "laptop repair", "FIXIT SYSTEM SDN BHD", "20260714HLBBMYKL010ORM00000009"],
        withdrawal: 200,
      },
      {
        date: "27-07-2026",
        type: "Instant Transfer at KLM",
        details: ["BCTI 00000069", "CHEF KITCHEN SOLUTION SDN. BHD.", "20261127CIBBMYKL010OCB00000010"],
        deposit: 160,
      },
    ];
    const statement = parseOk(buildHongLeongItems({ opening: 1000, rows }));
    expect(statement.lines[0].counterparty).toBe("FIXIT SYSTEM SDN BHD");
    expect(statement.lines[1].counterparty).toBe("CHEF KITCHEN SOLUTION SDN. BHD.");
  });

  it("skips the mailing marker inside the transaction list", () => {
    const rows: FixtureRow[] = [
      { date: "06-07-2026", type: "Cr Adv-Interbank GIRO at KLM", details: ["June Service Fee", "INV-0002"], deposit: 2800 },
    ];
    const items = buildHongLeongItems({ opening: 8017.13, rows, markerAfterRow: 1 });
    items.push({ page: 1, x: 102, y: 420, width: 60, str: "GLOBEX DIGITAL HOLDING" });
    const statement = parseOk(items);
    expect(statement.lines[0].details).toEqual(["June Service Fee", "INV-0002", "GLOBEX DIGITAL HOLDING"]);
  });

  it("continues across a page break with and without a repeated column header", () => {
    for (const repeatColumnHeader of [false, true]) {
      const statement = parseOk(
        buildHongLeongItems({
          opening: 11572.13,
          rows: OCTOBER_ROWS,
          pageBreakAfterRow: 3,
          repeatColumnHeader,
        }),
      );
      expect(statement.lines).toHaveLength(6);
      expect(statement.lines[2].details).toEqual(["QR Payment", "ALI BIN ABU", "20261001HLBBMYKL040OQR00000003"]);
      expect(statement.lines[3]).toMatchObject({ type_text: "Interest", details: [], direction: "in" });
      expect(statement.closing_balance).toBe(14098.06);
    }
  });

  it("derives direction from running balances when the column header is missing", () => {
    const statement = parseOk(
      buildHongLeongItems({ opening: 11572.13, rows: OCTOBER_ROWS, omitColumnHeader: true }),
    );
    expect(statement.lines.map((line) => line.direction)).toEqual(["out", "out", "out", "in", "in", "out"]);
  });

  it("reads an empty opening balance printed as .00", () => {
    const statement = parseOk(
      buildHongLeongItems({
        opening: 0,
        rows: [{ date: "16-01-2026", type: "Instant Transfer at KLM", details: ["TAN AH KOW", "TAN AH KOW"], deposit: 50 }],
      }),
    );
    expect(statement.opening_balance).toBe(0);
    expect(statement.lines[0]).toMatchObject({ direction: "in", amount: 50, counterparty: "TAN AH KOW" });
  });

  it("fails without an account number or period", () => {
    const items = buildHongLeongItems({ opening: 0, rows: [] }).filter(
      (item) => !item.str.includes("/26 - "),
    );
    const result = parseHongLeong(items);
    expect(result.ok).toBe(false);
  });
});
