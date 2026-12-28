export const SHOW_AFTER_PX = 400;
export const AT_TOP_PX = 8;

export type ScrollButtonMode = "hidden" | "top" | "return";

export function scrollButtonMode(scrollY: number, savedY: number | null): ScrollButtonMode {
  if (savedY != null) return "return";
  return scrollY > SHOW_AFTER_PX ? "top" : "hidden";
}

/**
 * The saved spot is dropped once the user scrolls well down on their own, but not while
 * the smooth scroll to the top is still passing through the page.
 */
export function shouldForgetSavedPosition(
  scrollY: number,
  savedY: number | null,
  scrollingToTop: boolean,
): boolean {
  return savedY != null && !scrollingToTop && scrollY > SHOW_AFTER_PX;
}
