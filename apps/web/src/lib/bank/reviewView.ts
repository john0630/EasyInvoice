import { reviewStatus, type ReviewStatus } from "./bankPage";
import { round2 } from "./parsers/common";
import { normaliseCounterparty } from "./payeeRules";
import type { BankLineRecord } from "./types";

export type ReviewGroupBy = "status" | "payee" | "month" | "none";
export type ReviewSortBy = "date_asc" | "date_desc" | "amount_desc" | "amount_asc" | "payee";
export type ReviewDirection = "all" | "in" | "out";

export type ReviewView = {
  groupBy: ReviewGroupBy;
  sortBy: ReviewSortBy;
  direction: ReviewDirection;
  search: string;
};

export const DEFAULT_REVIEW_VIEW: ReviewView = {
  groupBy: "status",
  sortBy: "date_asc",
  direction: "all",
  search: "",
};

export type ReviewSection = {
  key: string;
  title: string;
  hint?: string;
  lines: BankLineRecord[];
  /** Lines in this section that can be accepted as proposed. */
  ready: BankLineRecord[];
  needsInput: number;
  totalIn: number;
  totalOut: number;
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const STATUS_SECTIONS: Array<{ key: ReviewStatus; title: string; hint: string }> = [
  { key: "needsInput", title: "Needs your input", hint: "The accountant has a question or could not decide." },
  { key: "lowConfidence", title: "Check these", hint: "Low or medium confidence. Accept if it looks right, or edit." },
  {
    key: "ready",
    title: "Ready",
    hint: "Matched to an invoice or an existing entry, remembered, a standard bank item, or high confidence.",
  },
];

/** The name a line is listed under: the payee, or the bank's own label for bank items such as interest. */
export function payeeName(line: BankLineRecord): string {
  return line.counterparty || line.type_text || line.details[0] || "Unknown";
}

function payeeKey(line: BankLineRecord): string {
  return normaliseCounterparty(line.counterparty) || payeeName(line).toUpperCase();
}

function searchText(line: BankLineRecord): string {
  return [
    line.counterparty ?? "",
    line.type_text,
    ...line.details,
    line.proposal?.statement_description ?? "",
    line.proposal?.owner_answer ?? "",
    line.amount.toFixed(2),
  ]
    .join(" ")
    .toLowerCase();
}

/** Pending lines that match the direction and search box. */
export function filterReviewLines(lines: BankLineRecord[], view: ReviewView): BankLineRecord[] {
  const terms = view.search.toLowerCase().replace(/,/g, "").split(/\s+/).filter(Boolean);
  return lines.filter((line) => {
    if (line.status !== "pending") return false;
    if (view.direction !== "all" && line.direction !== view.direction) return false;
    if (terms.length === 0) return true;
    const text = searchText(line);
    return terms.every((term) => text.includes(term));
  });
}

function compareLines(sortBy: ReviewSortBy): (a: BankLineRecord, b: BankLineRecord) => number {
  const byDate = (a: BankLineRecord, b: BankLineRecord) => a.date.localeCompare(b.date) || a.seq - b.seq;
  switch (sortBy) {
    case "date_desc":
      return (a, b) => byDate(b, a);
    case "amount_desc":
      return (a, b) => b.amount - a.amount || byDate(a, b);
    case "amount_asc":
      return (a, b) => a.amount - b.amount || byDate(a, b);
    case "payee":
      return (a, b) => payeeName(a).localeCompare(payeeName(b), undefined, { sensitivity: "base" }) || byDate(a, b);
    default:
      return byDate;
  }
}

function section(key: string, title: string, lines: BankLineRecord[], hint?: string): ReviewSection {
  let totalIn = 0;
  let totalOut = 0;
  let needsInput = 0;
  const ready: BankLineRecord[] = [];
  for (const line of lines) {
    if (line.direction === "in") totalIn += line.amount;
    else totalOut += line.amount;
    const status = reviewStatus(line);
    if (status === "needsInput") needsInput += 1;
    if (status === "ready") ready.push(line);
  }
  return { key, title, hint, lines, ready, needsInput, totalIn: round2(totalIn), totalOut: round2(totalOut) };
}

function groupBy(lines: BankLineRecord[], keyOf: (line: BankLineRecord) => string): Map<string, BankLineRecord[]> {
  const groups = new Map<string, BankLineRecord[]>();
  for (const line of lines) {
    const key = keyOf(line);
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  return groups;
}

function monthTitle(key: string): string {
  const [year, month] = key.split("-");
  return `${MONTHS[Number(month) - 1] ?? month} ${year}`;
}

/** Sections to show for already-filtered pending lines; each section's lines are sorted. */
export function arrangeReviewLines(lines: BankLineRecord[], view: ReviewView): ReviewSection[] {
  const sorted = [...lines].sort(compareLines(view.sortBy));

  if (view.groupBy === "none") {
    return sorted.length > 0 ? [section("all", "All lines", sorted)] : [];
  }

  if (view.groupBy === "status") {
    const groups = groupBy(sorted, reviewStatus);
    return STATUS_SECTIONS.filter((item) => groups.has(item.key)).map((item) =>
      section(item.key, item.title, groups.get(item.key)!, item.hint),
    );
  }

  if (view.groupBy === "month") {
    const groups = groupBy(sorted, (line) => line.date.slice(0, 7));
    const keys = [...groups.keys()].sort();
    if (view.sortBy === "date_desc") keys.reverse();
    return keys.map((key) => section(key, monthTitle(key), groups.get(key)!));
  }

  const groups = groupBy(sorted, payeeKey);
  const sections = [...groups.entries()].map(([key, items]) => section(key, payeeName(items[0]), items));
  const total = (item: ReviewSection) => item.totalIn + item.totalOut;
  const byName = (a: ReviewSection, b: ReviewSection) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
  const firstDate = (item: ReviewSection) => item.lines.map((line) => line.date).sort()[0];
  const lastDate = (item: ReviewSection) => item.lines.map((line) => line.date).sort().at(-1) ?? "";
  switch (view.sortBy) {
    case "amount_desc":
      return sections.sort((a, b) => total(b) - total(a) || byName(a, b));
    case "amount_asc":
      return sections.sort((a, b) => total(a) - total(b) || byName(a, b));
    case "date_asc":
      return sections.sort((a, b) => firstDate(a).localeCompare(firstDate(b)) || byName(a, b));
    case "date_desc":
      return sections.sort((a, b) => lastDate(b).localeCompare(lastDate(a)) || byName(a, b));
    default:
      return sections.sort(byName);
  }
}
