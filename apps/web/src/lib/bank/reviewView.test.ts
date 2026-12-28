import { describe, expect, it } from "vitest";
import { bankLineRecord } from "./__fixtures__/bankLines";
import { arrangeReviewLines, DEFAULT_REVIEW_VIEW, filterReviewLines, type ReviewView } from "./reviewView";
import type { Proposal } from "./types";

const ready: Proposal = {
  action: "post",
  origin: "ai",
  statement_description: "",
  evidence: "required",
  confidence: "high",
  explanation: "",
};
const ask: Proposal = { ...ready, action: "needs_input", confidence: "low" };

const lines = [
  bankLineRecord("jmb-apr", { date: "2026-04-01", amount: 140.8, counterparty: "BADAN PENGURUSAN", proposal: ask }),
  bankLineRecord("shop", {
    date: "2026-03-31",
    amount: 216.75,
    counterparty: "SAMPLE SHOP SDN BHD",
    details: ["Order 1234"],
    proposal: ready,
  }),
  bankLineRecord("jmb-may", { date: "2026-05-01", amount: 140.8, counterparty: "BADAN PENGURUSAN", proposal: ready }),
  bankLineRecord("interest", {
    date: "2026-05-01",
    direction: "in",
    amount: 3.32,
    counterparty: null,
    type_text: "Interest",
    details: [],
    proposal: ready,
  }),
  bankLineRecord("done", { status: "accepted", proposal: ready }),
];

const view = (overrides: Partial<ReviewView>): ReviewView => ({ ...DEFAULT_REVIEW_VIEW, ...overrides });
const ids = (sectionLines: { id: string }[]) => sectionLines.map((line) => line.id);

describe("filterReviewLines", () => {
  it("keeps pending lines matching the direction and search", () => {
    expect(ids(filterReviewLines(lines, view({})))).toEqual(["jmb-apr", "shop", "jmb-may", "interest"]);
    expect(ids(filterReviewLines(lines, view({ direction: "in" })))).toEqual(["interest"]);
    expect(ids(filterReviewLines(lines, view({ search: "order 12" })))).toEqual(["shop"]);
    expect(ids(filterReviewLines(lines, view({ search: "140.80" })))).toEqual(["jmb-apr", "jmb-may"]);
    expect(ids(filterReviewLines(lines, view({ search: "216.75" })))).toEqual(["shop"]);
  });
});

describe("arrangeReviewLines", () => {
  it("groups by status in the review order, sorted inside each group", () => {
    const sections = arrangeReviewLines(filterReviewLines(lines, view({})), view({ sortBy: "date_desc" }));
    expect(sections.map((section) => [section.key, ids(section.lines)])).toEqual([
      ["needsInput", ["jmb-apr"]],
      ["ready", ["jmb-may", "interest", "shop"]],
    ]);
    expect(ids(sections[1].ready)).toEqual(["jmb-may", "interest", "shop"]);
  });

  it("groups by payee with totals and the lines that need input", () => {
    const sections = arrangeReviewLines(filterReviewLines(lines, view({})), view({ groupBy: "payee", sortBy: "payee" }));
    expect(sections.map((section) => section.title)).toEqual(["BADAN PENGURUSAN", "Interest", "SAMPLE SHOP SDN BHD"]);
    expect(sections[0]).toMatchObject({ totalIn: 0, totalOut: 281.6, needsInput: 1 });
    expect(ids(sections[0].lines)).toEqual(["jmb-apr", "jmb-may"]);
    expect(ids(sections[0].ready)).toEqual(["jmb-may"]);
  });

  it("orders payee groups by their first payment when sorting by date", () => {
    const sections = arrangeReviewLines(filterReviewLines(lines, view({})), view({ groupBy: "payee" }));
    expect(sections.map((section) => section.title)).toEqual(["SAMPLE SHOP SDN BHD", "BADAN PENGURUSAN", "Interest"]);
  });

  it("orders payee groups by total when sorting by amount", () => {
    const sections = arrangeReviewLines(
      filterReviewLines(lines, view({})),
      view({ groupBy: "payee", sortBy: "amount_desc" }),
    );
    expect(sections.map((section) => section.title)).toEqual(["BADAN PENGURUSAN", "SAMPLE SHOP SDN BHD", "Interest"]);
  });

  it("groups by month in date order", () => {
    const asc = arrangeReviewLines(filterReviewLines(lines, view({})), view({ groupBy: "month" }));
    expect(asc.map((section) => section.title)).toEqual(["March 2026", "April 2026", "May 2026"]);
    const desc = arrangeReviewLines(filterReviewLines(lines, view({})), view({ groupBy: "month", sortBy: "date_desc" }));
    expect(desc.map((section) => section.title)).toEqual(["May 2026", "April 2026", "March 2026"]);
  });

  it("lists everything in one section when not grouping", () => {
    const [section, ...rest] = arrangeReviewLines(
      filterReviewLines(lines, view({})),
      view({ groupBy: "none", sortBy: "amount_desc" }),
    );
    expect(rest).toEqual([]);
    expect(ids(section.lines)).toEqual(["shop", "jmb-apr", "jmb-may", "interest"]);
  });

  it("sorts by payee name, then date", () => {
    const [section] = arrangeReviewLines(filterReviewLines(lines, view({})), view({ groupBy: "none", sortBy: "payee" }));
    expect(ids(section.lines)).toEqual(["jmb-apr", "jmb-may", "interest", "shop"]);
  });
});
