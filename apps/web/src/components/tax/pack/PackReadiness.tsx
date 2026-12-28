import { useState } from "react";
import { Link } from "react-router-dom";
import { NavIcon } from "@/components/nav/NavIcon";

export function PackReadiness({
  ready,
  missing,
  warnings,
}: {
  ready: boolean;
  missing: string[];
  warnings: string[];
}) {
  const [showWarnings, setShowWarnings] = useState(false);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-start gap-3">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
            ready ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
          }`}
        >
          <NavIcon name={ready ? "check" : "alert"} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">
            {ready ? "Ready to file" : `${missing.length} item${missing.length === 1 ? "" : "s"} to finish`}
          </h2>
          <p className="mt-0.5 text-xs leading-5 text-slate-500">
            {ready
              ? "Every pack requirement is in place. Warnings below do not block filing."
              : "Downloads unlock once these are done."}
          </p>
        </div>
      </div>

      {missing.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {missing.map((item) => (
            <li
              key={item}
              className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900"
            >
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
              {item}
            </li>
          ))}
          <li>
            <Link
              to="/tax/wizard"
              className="mt-1 inline-flex text-sm font-medium text-brand hover:underline"
            >
              Finish in the tax wizard →
            </Link>
          </li>
        </ul>
      ) : null}

      {warnings.length > 0 ? (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <button
            type="button"
            aria-expanded={showWarnings}
            onClick={() => setShowWarnings((value) => !value)}
            className="flex w-full items-center justify-between gap-2 text-left text-sm font-medium text-amber-800"
          >
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-100 px-1.5 text-xs font-semibold">
                {warnings.length}
              </span>
              Warning{warnings.length === 1 ? "" : "s"} to review
            </span>
            <NavIcon
              name="chevronDown"
              className={`h-4 w-4 transition-transform ${showWarnings ? "rotate-180" : ""}`}
            />
          </button>
          {showWarnings ? (
            <ul className="mt-2 space-y-1.5">
              {warnings.map((item) => (
                <li
                  key={item}
                  className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900"
                >
                  {item}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
