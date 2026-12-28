export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function yearOf(date: string): number {
  return Number(date.slice(0, 4));
}

/** Months since year 0, so consecutive months differ by 1. */
export function monthIndex(date: string): number {
  return yearOf(date) * 12 + (Number(date.slice(5, 7)) - 1);
}

export function addYears(date: string, years: number): string {
  return `${String(yearOf(date) + years).padStart(4, "0")}${date.slice(4)}`;
}
