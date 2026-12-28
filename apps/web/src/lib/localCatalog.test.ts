import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isBusinessOwnedByMe,
  normalizeBusiness,
  otherPartyBusinessIds,
  upsertBusiness,
} from "./localCatalog";

function installMemoryStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  });
}

describe("normalizeBusiness ownership", () => {
  it("treats businesses saved before the flag existed as owned by me", () => {
    expect(normalizeBusiness({ id: "b1", name: "Mine" }).owned_by_me).toBe(true);
  });

  it("keeps a business flagged as belonging to someone else", () => {
    expect(
      normalizeBusiness({ id: "b2", name: "Friend", owned_by_me: false }).owned_by_me,
    ).toBe(false);
  });
});

describe("otherPartyBusinessIds", () => {
  it("returns only businesses that are not owned by me", () => {
    const ids = otherPartyBusinessIds([
      normalizeBusiness({ id: "mine", name: "Mine" }),
      normalizeBusiness({ id: "friend", name: "Friend", owned_by_me: false }),
    ]);
    expect([...ids]).toEqual(["friend"]);
  });
});

describe("isBusinessOwnedByMe", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is false for a business flagged as someone else's", () => {
    upsertBusiness(normalizeBusiness({ id: "friend", name: "Friend", owned_by_me: false }));
    expect(isBusinessOwnedByMe("friend")).toBe(false);
  });

  it("is true for my own business", () => {
    upsertBusiness(normalizeBusiness({ id: "mine", name: "Mine" }));
    expect(isBusinessOwnedByMe("mine")).toBe(true);
  });

  it("is true for documents without a business or with a deleted business", () => {
    expect(isBusinessOwnedByMe(undefined)).toBe(true);
    expect(isBusinessOwnedByMe(null)).toBe(true);
    expect(isBusinessOwnedByMe("gone")).toBe(true);
  });
});
