import type { ReactNode } from "react";
import { WIZARD_STEPS, type WizardStepId } from "@/lib/taxWizardGuide";

export const wizardInputClass =
  "w-full px-3 py-2 rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-brand/30 text-sm";

export function WizardField({
  label,
  hint,
  optional,
  children,
}: {
  label: string;
  hint?: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-slate-700">{label}</span>
        {optional ? (
          <span className="text-xs font-normal text-slate-400">Optional</span>
        ) : null}
      </span>
      {hint ? <span className="block text-xs leading-5 text-slate-500">{hint}</span> : null}
      {children}
    </label>
  );
}

export function WizardHelp({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-3">
      <p className="text-sm font-semibold text-brand-dark">{title}</p>
      <div className="mt-1 text-sm leading-6 text-slate-600">{children}</div>
    </div>
  );
}

export function WizardChoice({
  selected,
  title,
  description,
  example,
  onToggle,
}: {
  selected: boolean;
  title: string;
  description: string;
  example: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      className={`w-full rounded-xl border px-4 py-3 text-left transition-colors ${
        selected
          ? "border-brand bg-blue-50 ring-2 ring-brand/20"
          : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <span className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-xs font-bold ${
            selected
              ? "border-brand bg-brand text-white"
              : "border-slate-300 bg-white text-transparent"
          }`}
        >
          ✓
        </span>
        <span>
          <span className="block text-sm font-semibold text-slate-900">{title}</span>
          <span className="mt-0.5 block text-sm text-slate-600">{description}</span>
          <span className="mt-1 block text-xs text-slate-500">{example}</span>
        </span>
      </span>
    </button>
  );
}

export function WizardStepper({
  step,
  completed,
  skipped,
  onSelect,
}: {
  step: WizardStepId;
  completed: Record<WizardStepId, boolean>;
  skipped: Partial<Record<WizardStepId, boolean>>;
  onSelect: (step: WizardStepId) => void;
}) {
  return (
    <nav aria-label="Tax filing steps">
      <ol className="flex flex-wrap gap-2">
        {WIZARD_STEPS.map((item) => {
          const current = item.id === step;
          const done = completed[item.id];
          const isSkipped = Boolean(skipped[item.id]);
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={current ? "step" : undefined}
                className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-left transition-colors ${
                  current
                    ? "border-brand bg-brand text-white"
                    : done
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                    current
                      ? "bg-white/20 text-white"
                      : done
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {done && !current ? "✓" : item.id}
                </span>
                <span className="text-xs font-semibold sm:text-sm">
                  {item.shortLabel}
                  {isSkipped ? (
                    <span className={`ml-1 font-medium ${current ? "text-white/80" : "text-slate-400"}`}>
                      · skip
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function WizardSkipCard({
  title,
  body,
  actionLabel,
  onAction,
}: {
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4">
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      <p className="mt-1 text-sm leading-6 text-slate-600">{body}</p>
      <button
        type="button"
        onClick={onAction}
        className="mt-3 text-sm font-medium text-brand"
      >
        {actionLabel}
      </button>
    </div>
  );
}
