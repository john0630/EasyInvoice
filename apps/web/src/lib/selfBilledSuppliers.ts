import type { SelfBilledSupplier } from "@easy-invoice/shared";
import { schedulePersist } from "./localDataSync";

const SUPPLIERS_KEY = "easy-invoice-local-suppliers";

export type SavedSupplier = SelfBilledSupplier & { id: string };

function readAll(): SavedSupplier[] {
  try {
    const raw = localStorage.getItem(SUPPLIERS_KEY);
    return raw ? (JSON.parse(raw) as SavedSupplier[]) : [];
  } catch {
    return [];
  }
}

function writeAll(suppliers: SavedSupplier[]) {
  localStorage.setItem(SUPPLIERS_KEY, JSON.stringify(suppliers));
  schedulePersist();
}

export function listSavedSuppliers(): SavedSupplier[] {
  return readAll().sort((a, b) => a.name.localeCompare(b.name));
}

export function upsertSavedSupplier(
  supplier: SelfBilledSupplier & { id?: string },
): SavedSupplier {
  const all = readAll();
  const key = `${supplier.name.trim().toLowerCase()}|${supplier.tin.trim().toLowerCase()}`;
  const existing = all.find(
    (item) =>
      `${item.name.trim().toLowerCase()}|${item.tin.trim().toLowerCase()}` === key,
  );
  const saved: SavedSupplier = {
    ...supplier,
    id: existing?.id ?? supplier.id ?? crypto.randomUUID(),
  };
  const next = all.filter((item) => item.id !== saved.id);
  next.push(saved);
  writeAll(next);
  return saved;
}

export function deleteSavedSupplier(id: string) {
  writeAll(readAll().filter((item) => item.id !== id));
}
