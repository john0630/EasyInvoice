const STORAGE_KEY = "yisuan-tax-pack-entered";

/** Row key to the amount it had when ticked, so a changed figure needs entering again. */
export type EnteredMap = Record<string, number>;

type EnteredRow = { key: string; amount: number };

function round2(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function clipboardAmount(amount: number): string {
  const rounded = round2(amount);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

export function isEntered(map: EnteredMap, row: EnteredRow): boolean {
  return map[row.key] === round2(row.amount);
}

export function toggleEntered(map: EnteredMap, row: EnteredRow): EnteredMap {
  const next = { ...map };
  if (isEntered(map, row)) delete next[row.key];
  else next[row.key] = round2(row.amount);
  return next;
}

export function enteredCount(map: EnteredMap, rows: EnteredRow[]): number {
  return rows.filter((row) => isEntered(map, row)).length;
}

function loadAll(): Record<string, EnteredMap> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, EnteredMap>) : {};
  } catch {
    return {};
  }
}

export function loadEntered(ya: number): EnteredMap {
  return loadAll()[String(ya)] ?? {};
}

export function saveEntered(ya: number, map: EnteredMap): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...loadAll(), [String(ya)]: map }));
}
