import { Link } from "react-router-dom";
import type { ReviewItem, SubmissionReview } from "@/lib/taxStatementReview";

function ReviewRow({ item }: { item: ReviewItem }) {
  const blocking = item.severity === "blocking";
  return (
    <li
      className={`rounded-xl border px-4 py-3 ${
        blocking ? "border-red-200 bg-red-50/60" : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 flex-1 text-sm text-slate-900">
          <span
            className={`mr-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
              blocking ? "bg-red-600 text-white" : "bg-amber-100 text-amber-900"
            }`}
          >
            {blocking ? "Must fix" : "Check"}
          </span>
          {item.message}
        </p>
        {item.link ? (
          <Link to={item.link.to} className="shrink-0 text-sm font-medium text-brand hover:underline">
            {item.link.label}
          </Link>
        ) : null}
      </div>
      <p className="mt-1 text-xs leading-5 text-slate-600">{item.fix}</p>
    </li>
  );
}

export function SubmissionReviewPanel({
  review,
  checking,
}: {
  review: SubmissionReview;
  checking: boolean;
}) {
  const status = checking
    ? { label: "Checking…", className: "bg-slate-100 text-slate-700" }
    : review.ready
      ? { label: "Ready to file", className: "bg-emerald-100 text-emerald-800" }
      : { label: "Not ready to file", className: "bg-red-100 text-red-800" };
  const summary = checking
    ? "Comparing the books with your saved invoices and evidence."
    : review.ready
      ? review.warnings.length === 0
        ? "Every check passed. Download the filing set, sign the declaration, and keep it with your records."
        : `No blocking issues. Read the ${review.warnings.length} item${review.warnings.length === 1 ? "" : "s"} below before you sign the declaration.`
      : `${review.blocking.length} item${review.blocking.length === 1 ? "" : "s"} must be fixed before these statements can support a Form B submission. Downloads are marked as drafts until then.`;

  return (
    <section
      aria-labelledby="submission-review-heading"
      className="no-print rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.className}`}>
            {status.label}
          </span>
          <h2 id="submission-review-heading" className="mt-2 text-base font-semibold text-slate-900">
            Submission review
          </h2>
          <p className="mt-1 text-sm text-slate-600">{summary}</p>
        </div>
        {!checking ? (
          <dl className="flex gap-3 text-center">
            <div className="rounded-xl bg-red-50 px-4 py-2">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-red-700">Must fix</dt>
              <dd className="text-xl font-bold tabular-nums text-red-800">{review.blocking.length}</dd>
            </div>
            <div className="rounded-xl bg-amber-50 px-4 py-2">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-amber-800">To check</dt>
              <dd className="text-xl font-bold tabular-nums text-amber-900">{review.warnings.length}</dd>
            </div>
          </dl>
        ) : null}
      </div>

      {!checking && review.blocking.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {review.blocking.map((item) => (
            <ReviewRow key={item.id} item={item} />
          ))}
        </ul>
      ) : null}

      {!checking && review.warnings.length > 0 ? (
        <details className="group mt-4" open={review.blocking.length === 0}>
          <summary className="cursor-pointer text-sm font-medium text-slate-700 hover:text-slate-900">
            {review.warnings.length} item{review.warnings.length === 1 ? "" : "s"} to check
          </summary>
          <ul className="mt-2 space-y-2">
            {review.warnings.map((item) => (
              <ReviewRow key={item.id} item={item} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
