import type { ReactNode } from "react";
import {
  formatStatementAmount,
  type AccountNote,
  type SelfBilledExpenseScheduleRow,
  type StatementLine,
  type StatementPack,
  type TrialBalance,
} from "@/lib/taxStatements";

function amountClass(kind: StatementLine["kind"]): string {
  if (kind === "grand") {
    return "border-t border-b-4 border-double border-slate-900 font-semibold";
  }
  if (kind === "total") {
    return "border-t border-b-2 border-slate-900 font-semibold";
  }
  if (kind === "subtotal") {
    return "border-t border-slate-900 font-semibold";
  }
  return "";
}

export const DRAFT_BANNER = "DRAFT – NOT FOR SUBMISSION";

export function StatementSheet({
  children,
  draft = false,
}: {
  children: ReactNode;
  draft?: boolean;
}) {
  return (
    <article className="statement-sheet bg-white text-slate-900 shadow-sm border border-slate-200 px-8 py-10 print:shadow-none print:border-0 print:px-0">
      {draft ? (
        <p className="mb-6 border border-red-300 bg-red-50 py-1 text-center text-[11px] font-bold tracking-[0.2em] text-red-700">
          {DRAFT_BANNER}
        </p>
      ) : null}
      {children}
    </article>
  );
}

export function StatementHeader({
  pack,
  title,
  subtitle,
}: {
  pack: StatementPack;
  title: string;
  subtitle?: string;
}) {
  return (
    <header className="text-center mb-8">
      <p className="text-sm font-bold tracking-wide uppercase">
        {pack.entityName}
      </p>
      {pack.tradingName ? (
        <p className="text-xs font-semibold uppercase mt-0.5">
          Trading as {pack.tradingName}
        </p>
      ) : null}
      {pack.tin ? (
        <p className="text-xs mt-1">TAX FILE NO: {pack.tin}</p>
      ) : null}
      <h2 className="text-base font-bold tracking-wide uppercase mt-2">
        {title}
      </h2>
      {subtitle ? (
        <p className="text-xs font-semibold uppercase mt-1">{subtitle}</p>
      ) : null}
    </header>
  );
}

export function StatementTable({
  lines,
  currentLabel,
  comparativeLabel,
}: {
  lines: StatementLine[];
  currentLabel: string;
  comparativeLabel?: string;
}) {
  const showComparative = Boolean(comparativeLabel);
  return (
    <table className="w-full text-[13px] leading-6">
      <thead>
        <tr className="text-xs font-semibold">
          <th className="text-left font-semibold pb-2" />
          <th className="text-right font-semibold pb-2 w-32 whitespace-pre-line">
            {currentLabel}
          </th>
          {showComparative ? (
            <th className="text-right font-semibold pb-2 w-32 whitespace-pre-line">
              {comparativeLabel}
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {lines.map((row, index) => {
          if (row.kind === "note") {
            return (
              <tr key={`${row.label}-${index}`}>
                <td
                  colSpan={showComparative ? 3 : 2}
                  className="pt-4 text-xs text-slate-600"
                >
                  {row.label}
                </td>
              </tr>
            );
          }
          if (row.kind === "section") {
            return (
              <tr key={`${row.label}-${index}`}>
                <td
                  colSpan={showComparative ? 3 : 2}
                  className="pt-4 pb-1 text-xs font-bold tracking-wide"
                >
                  {row.label}
                </td>
              </tr>
            );
          }
          return (
            <tr key={`${row.label}-${index}`}>
              <td
                className={`py-0.5 ${row.indent === 1 ? "pl-6" : row.indent ? "pl-12" : ""} ${
                  row.kind === "item" ? "" : "font-semibold"
                }`}
              >
                {row.label}
              </td>
              <td
                className={`py-0.5 text-right tabular-nums ${amountClass(row.kind)}`}
              >
                {formatStatementAmount(row.current)}
              </td>
              {showComparative ? (
                <td
                  className={`py-0.5 text-right tabular-nums ${amountClass(row.kind)}`}
                >
                  {formatStatementAmount(row.comparative)}
                </td>
              ) : null}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function TrialBalanceTable({ trialBalance }: { trialBalance: TrialBalance }) {
  return (
    <table className="w-full text-[12px] leading-5">
      <thead>
        <tr className="border-b-2 border-slate-900 text-xs">
          <th className="text-left font-semibold py-1">A/C No.</th>
          <th className="text-left font-semibold py-1">Description</th>
          <th className="text-right font-semibold py-1">YTD-Debit</th>
          <th className="text-right font-semibold py-1">YTD-Credit</th>
          <th className="text-right font-semibold py-1">MTD-Debit</th>
          <th className="text-right font-semibold py-1">MTD-Credit</th>
        </tr>
      </thead>
      <tbody>
        {trialBalance.rows.map((row) => (
          <tr key={`${row.code}-${row.description}`}>
            <td className="py-0.5 pr-2 whitespace-nowrap">{row.code}</td>
            <td className="py-0.5 pr-2">{row.description}</td>
            <td className="py-0.5 text-right tabular-nums">
              {formatStatementAmount(row.ytdDebit, true)}
            </td>
            <td className="py-0.5 text-right tabular-nums">
              {formatStatementAmount(row.ytdCredit, true)}
            </td>
            <td className="py-0.5 text-right tabular-nums">
              {formatStatementAmount(row.mtdDebit, true)}
            </td>
            <td className="py-0.5 text-right tabular-nums">
              {formatStatementAmount(row.mtdCredit, true)}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t border-b-4 border-double border-slate-900 font-semibold">
          <td className="py-1" />
          <td className="py-1">TOTAL</td>
          <td className="py-1 text-right tabular-nums">
            {formatStatementAmount(trialBalance.ytdDebit)}
          </td>
          <td className="py-1 text-right tabular-nums">
            {formatStatementAmount(trialBalance.ytdCredit)}
          </td>
          <td className="py-1 text-right tabular-nums">
            {formatStatementAmount(trialBalance.mtdDebit)}
          </td>
          <td className="py-1 text-right tabular-nums">
            {formatStatementAmount(trialBalance.mtdCredit)}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

export function SelfBilledScheduleTable({
  rows,
}: {
  rows: SelfBilledExpenseScheduleRow[];
}) {
  return (
    <table className="w-full text-[12px] leading-5">
      <thead>
        <tr className="border-b-2 border-slate-900 text-xs">
          <th className="text-left font-semibold py-1">Date</th>
          <th className="text-left font-semibold py-1">Reference</th>
          <th className="text-left font-semibold py-1">Supplier</th>
          <th className="text-left font-semibold py-1">Description</th>
          <th className="text-right font-semibold py-1">RM</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={`${row.reference}-${row.date}-${row.amount}`}>
            <td className="py-0.5 pr-2 whitespace-nowrap">{row.date}</td>
            <td className="py-0.5 pr-2 whitespace-nowrap">{row.reference}</td>
            <td className="py-0.5 pr-2">{row.supplier || "—"}</td>
            <td className="py-0.5 pr-2">{row.description}</td>
            <td className="py-0.5 text-right tabular-nums">
              {formatStatementAmount(row.amount)}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t border-b-4 border-double border-slate-900 font-semibold">
          <td className="py-1" colSpan={4}>
            TOTAL
          </td>
          <td className="py-1 text-right tabular-nums">
            {formatStatementAmount(rows.reduce((sum, row) => sum + row.amount, 0))}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

export function StatementFootnote({ children }: { children: ReactNode }) {
  return <p className="mt-8 text-[11px] text-slate-600">{children}</p>;
}

export function AccountNotesList({ notes }: { notes: AccountNote[] }) {
  return (
    <ol className="space-y-6 text-[13px] leading-6">
      {notes.map((note, index) => (
        <li key={note.title}>
          <h3 className="text-xs font-bold uppercase tracking-wide">
            {index + 1}. {note.title}
          </h3>
          {note.paragraphs.map((paragraph) => (
            <p key={paragraph} className="mt-1">
              {paragraph}
            </p>
          ))}
          {note.items && note.items.length > 0 ? (
            <ul className="mt-1 list-disc pl-6">
              {note.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function DeclarationBlock({
  paragraphs,
  name,
}: {
  paragraphs: string[];
  name: string;
}) {
  return (
    <div className="text-[13px] leading-6">
      {paragraphs.map((paragraph) => (
        <p key={paragraph} className="mt-3 first:mt-0">
          {paragraph}
        </p>
      ))}
      <div className="mt-16 grid grid-cols-2 gap-12 text-xs">
        <div>
          <div className="h-12 border-b border-slate-900" />
          <p className="mt-1 font-semibold uppercase">{name || "Proprietor"}</p>
          <p>Sole proprietor</p>
        </div>
        <div>
          <div className="h-12 border-b border-slate-900" />
          <p className="mt-1 font-semibold uppercase">Date</p>
        </div>
      </div>
    </div>
  );
}
