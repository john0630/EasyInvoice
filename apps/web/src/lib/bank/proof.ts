import { round2 } from "./parsers/common";
import type { ParsedStatement } from "./types";

export type ProofIssue = {
  code: "closing" | "running_balance" | "footer_count" | "footer_total" | "no_footer";
  message: string;
  date?: string;
  expected?: number;
  actual?: number;
};

export type StatementProof = {
  ok: boolean;
  computed_closing: number;
  issues: ProofIssue[];
};

const TOLERANCE = 0.005;

function differs(a: number, b: number): boolean {
  return Math.abs(a - b) > TOLERANCE;
}

function rm(value: number): string {
  return `RM${value.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Proves the statement adds up: running balances, closing balance and footer totals. */
export function proveStatement(statement: ParsedStatement): StatementProof {
  const issues: ProofIssue[] = [];
  let running = statement.opening_balance;
  let firstBadDate: string | null = null;
  for (const line of statement.lines) {
    running = round2(running + (line.direction === "in" ? line.amount : -line.amount));
    if (line.balance != null && differs(running, line.balance) && !firstBadDate) {
      firstBadDate = line.date;
      issues.push({
        code: "running_balance",
        date: line.date,
        expected: line.balance,
        actual: running,
        message: `On ${line.date} the statement shows ${rm(line.balance)} but the lines add up to ${rm(running)}.`,
      });
    }
  }
  if (differs(running, statement.closing_balance)) {
    issues.push({
      code: "closing",
      expected: statement.closing_balance,
      actual: running,
      message: `Opening ${rm(statement.opening_balance)} plus deposits less withdrawals is ${rm(running)}, but the closing balance is ${rm(statement.closing_balance)} (difference ${rm(round2(statement.closing_balance - running))}).`,
    });
  }
  const footer = statement.footer;
  if (!footer) {
    issues.push({ code: "no_footer", message: "The statement totals could not be read." });
  } else {
    const deposits = statement.lines.filter((line) => line.direction === "in");
    const withdrawals = statement.lines.filter((line) => line.direction === "out");
    const sum = (list: typeof deposits) => round2(list.reduce((total, line) => total + line.amount, 0));
    if (deposits.length !== footer.deposit_count || withdrawals.length !== footer.withdrawal_count) {
      issues.push({
        code: "footer_count",
        message: `The statement lists ${footer.deposit_count} deposits and ${footer.withdrawal_count} withdrawals; ${deposits.length} and ${withdrawals.length} were read.`,
      });
    }
    if (differs(sum(deposits), footer.deposit_total) || differs(sum(withdrawals), footer.withdrawal_total)) {
      issues.push({
        code: "footer_total",
        message: `Statement totals are ${rm(footer.deposit_total)} in and ${rm(footer.withdrawal_total)} out; the lines read add up to ${rm(sum(deposits))} in and ${rm(sum(withdrawals))} out.`,
      });
    }
  }
  const blocking = issues.filter((issue) => issue.code !== "no_footer");
  return { ok: blocking.length === 0, computed_closing: running, issues };
}

export type ContinuityStatement = {
  id: string;
  account_number: string;
  period_start: string;
  period_end: string;
  opening_balance: number;
  closing_balance: number;
};

export type ContinuityIssue = {
  statement_id: string;
  kind: "gap" | "overlap" | "balance";
  message: string;
};

function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dmy(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

/** Warnings when consecutive statements of one account leave gaps, overlap, or do not carry the balance forward. */
export function continuityIssues(statements: ContinuityStatement[]): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  const byAccount = new Map<string, ContinuityStatement[]>();
  for (const statement of statements) {
    const list = byAccount.get(statement.account_number) ?? [];
    list.push(statement);
    byAccount.set(statement.account_number, list);
  }
  for (const list of byAccount.values()) {
    const sorted = [...list].sort((a, b) => a.period_start.localeCompare(b.period_start));
    for (let index = 1; index < sorted.length; index += 1) {
      const previous = sorted[index - 1];
      const current = sorted[index];
      const expectedStart = addDays(previous.period_end, 1);
      if (current.period_start > expectedStart) {
        issues.push({
          statement_id: current.id,
          kind: "gap",
          message: `No statement covers ${dmy(expectedStart)}–${dmy(addDays(current.period_start, -1))}.`,
        });
      } else if (current.period_start < expectedStart) {
        issues.push({
          statement_id: current.id,
          kind: "overlap",
          message: `This statement overlaps the previous one (${dmy(previous.period_start)}–${dmy(previous.period_end)}).`,
        });
      }
      if (differs(previous.closing_balance, current.opening_balance)) {
        issues.push({
          statement_id: current.id,
          kind: "balance",
          message: `Opening balance ${rm(current.opening_balance)} does not match the previous closing balance ${rm(previous.closing_balance)}.`,
        });
      }
    }
  }
  return issues;
}
