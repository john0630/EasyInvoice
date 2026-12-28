import { beforeEach, describe, expect, it } from "vitest";
import {
  clipboardAmount,
  enteredCount,
  isEntered,
  loadEntered,
  saveEntered,
  toggleEntered,
} from "./taxPackEntered";

const row = (key: string, amount: number) => ({ key, amount });

describe("clipboardAmount", () => {
  it("copies plain numbers MyTax accepts", () => {
    expect(clipboardAmount(120000)).toBe("120000");
    expect(clipboardAmount(14071.32)).toBe("14071.32");
    expect(clipboardAmount(9333.5)).toBe("9333.50");
    expect(clipboardAmount(-2728.68)).toBe("-2728.68");
  });
});

describe("entered ticks", () => {
  it("toggles a row on and off", () => {
    const on = toggleEntered({}, row("b1", 100));
    expect(isEntered(on, row("b1", 100))).toBe(true);
    expect(isEntered(toggleEntered(on, row("b1", 100)), row("b1", 100))).toBe(false);
  });

  it("clears the tick when the amount changes", () => {
    const map = toggleEntered({}, row("b1", 100));
    expect(isEntered(map, row("b1", 150))).toBe(false);
  });

  it("counts only rows ticked at their current amount", () => {
    let map = toggleEntered({}, row("a", 1));
    map = toggleEntered(map, row("b", 2));
    expect(enteredCount(map, [row("a", 1), row("b", 3), row("c", 4)])).toBe(1);
  });
});

describe("entered storage", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    globalThis.localStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as Storage;
  });

  it("keeps ticks per year of assessment", () => {
    saveEntered(2026, { b1: 100 });
    expect(loadEntered(2026)).toEqual({ b1: 100 });
    expect(loadEntered(2025)).toEqual({});
  });

  it("ignores corrupt storage", () => {
    localStorage.setItem("yisuan-tax-pack-entered", "{nope");
    expect(loadEntered(2026)).toEqual({});
  });
});
