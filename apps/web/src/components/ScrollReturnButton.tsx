import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { NavIcon } from "@/components/nav/NavIcon";
import {
  AT_TOP_PX,
  scrollButtonMode,
  shouldForgetSavedPosition,
} from "@/components/scrollReturn";

/** Covers a long smooth scroll; after this a stalled or interrupted scroll counts as the user's. */
const SCROLL_SETTLE_MS = 1500;

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

export function ScrollReturnButton() {
  const { pathname } = useLocation();
  const [scrollY, setScrollY] = useState(() => window.scrollY);
  const [savedY, setSavedY] = useState<number | null>(null);
  const scrollingToTop = useRef(false);
  const settleTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    setSavedY(null);
    scrollingToTop.current = false;
  }, [pathname]);

  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y <= AT_TOP_PX) scrollingToTop.current = false;
        setScrollY(y);
        setSavedY((saved) =>
          shouldForgetSavedPosition(y, saved, scrollingToTop.current) ? null : saved,
        );
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer.current);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const mode = scrollButtonMode(scrollY, savedY);

  const goToTop = () => {
    setSavedY(window.scrollY);
    scrollingToTop.current = true;
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => {
      scrollingToTop.current = false;
    }, SCROLL_SETTLE_MS);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  };

  const goBack = () => {
    if (savedY == null) return;
    const target = savedY;
    setSavedY(null);
    window.scrollTo({ top: target, behavior: scrollBehavior() });
  };

  const visible = mode !== "hidden";

  return (
    <div
      className={`no-print fixed bottom-4 right-4 z-40 transition-[opacity,transform,visibility] duration-200 sm:bottom-6 sm:right-6 ${
        visible ? "visible translate-y-0 opacity-100" : "invisible translate-y-2 opacity-0"
      }`}
    >
      {mode === "return" ? (
        <button
          type="button"
          onClick={goBack}
          className="inline-flex h-12 items-center gap-2 rounded-full bg-brand pl-4 pr-5 text-sm font-semibold text-white shadow-lg shadow-blue-900/20 transition-colors hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <NavIcon name="arrowDown" className="h-4 w-4" />
          Back to where you were
        </button>
      ) : (
        <button
          type="button"
          onClick={goToTop}
          aria-label="Scroll to top"
          title="Scroll to top"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-slate-600 shadow-lg shadow-slate-900/10 ring-1 ring-slate-200 transition-colors hover:text-brand hover:ring-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <NavIcon name="arrowUp" />
        </button>
      )}
    </div>
  );
}
