import { describe, expect, it } from "vitest";
import { scrollButtonMode, shouldForgetSavedPosition, SHOW_AFTER_PX } from "./scrollReturn";

describe("scrollButtonMode", () => {
  it("stays hidden near the top with nothing saved", () => {
    expect(scrollButtonMode(0, null)).toBe("hidden");
    expect(scrollButtonMode(SHOW_AFTER_PX, null)).toBe("hidden");
  });

  it("offers scroll to top once the page is scrolled down", () => {
    expect(scrollButtonMode(SHOW_AFTER_PX + 1, null)).toBe("top");
  });

  it("offers the way back while a position is saved", () => {
    expect(scrollButtonMode(0, 1800)).toBe("return");
  });
});

describe("shouldForgetSavedPosition", () => {
  it("keeps the saved spot while the scroll to top is running", () => {
    expect(shouldForgetSavedPosition(1200, 1800, true)).toBe(false);
  });

  it("keeps the saved spot while the user browses near the top", () => {
    expect(shouldForgetSavedPosition(200, 1800, false)).toBe(false);
  });

  it("forgets the saved spot once the user scrolls down themselves", () => {
    expect(shouldForgetSavedPosition(SHOW_AFTER_PX + 1, 1800, false)).toBe(true);
  });

  it("does nothing when no spot is saved", () => {
    expect(shouldForgetSavedPosition(5000, null, false)).toBe(false);
  });
});
