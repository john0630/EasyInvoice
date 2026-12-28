import { EXPENSE_HEADS, expenseHeadLabel, type UsageProfile } from "@yisuan/tax";
import { NavIcon } from "@/components/nav/NavIcon";
import { ReviewSuggestionHints } from "@/components/tax/ReviewSuggestionHints";
import { InfoButton, ledgerInputClass } from "@/components/tax/ledger/LedgerLineFields";
import { LEDGER_KIND_LABELS } from "@/lib/taxLedgerPage";
import type { CategoriseSuggestion } from "@/lib/taxOpenAiCategorise";
import type { TaxLedgerLine } from "@/lib/taxStorage";

export type LineReview = {
  lineId: string;
  suggestion: CategoriseSuggestion;
  draftHead: string;
  draftDescription: string;
  draftKind: CategoriseSuggestion["suggested_kind"];
  draftProfileId: string;
};

export function LedgerReviewCard({
  line,
  review,
  profiles,
  onChange,
  onAccept,
  onDismiss,
  onExplainCategories,
}: {
  line: TaxLedgerLine;
  review: LineReview;
  profiles: UsageProfile[];
  onChange: (patch: Partial<LineReview>) => void;
  onAccept: () => void;
  onDismiss: () => void;
  onExplainCategories: () => void;
}) {
  const valid = review.suggestion.category_valid;
  return (
    <div className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/60 p-4">
      <div className="flex items-start gap-2">
        <NavIcon name="sparkles" className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-slate-900">
            {valid ? "Current category looks right" : "Category should be reviewed"}
          </p>
          <p className="mt-0.5 text-slate-600">{review.suggestion.reason}</p>
          <p className="mt-1 text-xs text-slate-500">
            Now: {expenseHeadLabel(line.expense_head)} · {LEDGER_KIND_LABELS[line.kind]}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 flex items-center gap-2 font-medium text-slate-700">
            Suggested expense head
            <InfoButton onClick={onExplainCategories} />
          </span>
          <select
            className={ledgerInputClass}
            value={review.draftHead}
            onChange={(event) => onChange({ draftHead: event.target.value })}
          >
            {EXPENSE_HEADS.map((head) => (
              <option key={head.id} value={head.id}>
                {head.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Suggested kind</span>
          <select
            className={ledgerInputClass}
            value={review.draftKind}
            onChange={(event) =>
              onChange({ draftKind: event.target.value as CategoriseSuggestion["suggested_kind"] })
            }
          >
            <option value="business_expense">Business expense</option>
            <option value="capital_purchase">Capital purchase</option>
            <option value="personal">Personal</option>
          </select>
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-slate-700">Statement description</span>
        <input
          className={ledgerInputClass}
          value={review.draftDescription}
          onChange={(event) => onChange({ draftDescription: event.target.value })}
        />
      </label>
      <ReviewSuggestionHints
        suggestion={review.suggestion}
        draftKind={review.draftKind}
        draftProfileId={review.draftProfileId}
        profiles={profiles}
        inputClass={ledgerInputClass}
        onProfileChange={(profileId) => onChange({ draftProfileId: profileId })}
      />
      <div className="flex gap-2">
        <button
          type="button"
          className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-dark"
          onClick={onAccept}
        >
          Accept
        </button>
        <button
          type="button"
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50"
          onClick={onDismiss}
        >
          Keep current
        </button>
      </div>
    </div>
  );
}
