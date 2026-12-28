import type { PdfTextItem } from "../types";

/**
 * Builds synthetic Hong Leong Pay&Save statement text items using the layout
 * measured from real statements. Names and numbers are fictitious.
 */
export type FixtureRow = {
  date: string;
  type: string;
  details: string[];
  deposit?: number;
  withdrawal?: number;
  /** Print the running balance on this row (defaults to the last row of each date). */
  showBalance?: boolean;
};

export type FixtureOptions = {
  name?: string;
  account?: string;
  statementDate?: string;
  period?: [string, string];
  opening: number;
  rows: FixtureRow[];
  /** Insert the mailing marker after this many rows. */
  markerAfterRow?: number;
  /** Continue on page 2 after this many rows. */
  pageBreakAfterRow?: number;
  /** Repeat the column header on the continuation page. */
  repeatColumnHeader?: boolean;
  /** Omit the Deposit / Withdrawal / Balance column header (forces balance-based direction). */
  omitColumnHeader?: boolean;
  footerOverride?: Partial<{
    withdrawalCount: number;
    withdrawalTotal: number;
    depositCount: number;
    depositTotal: number;
    closing: number;
  }>;
};

const DEPOSIT_RIGHT = 398;
const WITHDRAWAL_RIGHT = 478;
const BALANCE_RIGHT = 557;
const ROW = 8;

export function money(value: number): string {
  const fixed = Math.abs(value).toFixed(2);
  const [whole, cents] = fixed.split(".");
  const grouped = whole === "0" ? "" : whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${value < 0 ? "-" : ""}${grouped}.${cents}`;
}

function width(str: string): number {
  return Math.round(str.length * 4.3);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildHongLeongItems(options: FixtureOptions): PdfTextItem[] {
  const name = options.name ?? "ACME TECH SOLUTIONS";
  const account = options.account ?? "12345678901";
  const statementDate = options.statementDate ?? "13-10-2026";
  const [periodStart, periodEnd] = options.period ?? ["14/09/26", "13/10/26"];
  const items: PdfTextItem[] = [];
  let page = 1;
  const at = (x: number, y: number, str: string) =>
    items.push({ page, x, y, width: width(str), str });
  const right = (edge: number, y: number, str: string) =>
    items.push({ page, x: edge - width(str), y, width: width(str), str });

  const pageHeader = (pageNo: number, pages: number) => {
    at(439, 834, "0f00ba11fixture000000000000000000");
    at(359, 751, "HONG LEONG PAY&SAVE ACCOUNT");
    at(333, 738, "Protected by PIDM up to RM250,000 for each depositor.");
    at(227, 724, "DSC");
    at(340, 703, "Page No /");
    at(380, 703, "No Mukasurat");
    at(429, 703, ":");
    at(446, 703, String(pageNo));
    at(463, 703, "of");
    at(483, 703, String(pages));
    at(69, 697, name);
    at(340, 693, "Date /");
    at(368, 693, "Tarikh");
    at(429, 693, ":");
    at(437, 693, statementDate);
    at(69, 685, "1-2-3, JALAN CONTOH");
    at(340, 683, "A/C No /");
    at(376, 683, "No Akaun");
    at(429, 683, ":");
    at(437, 683, account);
    at(519, 683, "MYR");
    at(340, 673, "Statement Period /");
    at(429, 673, ":");
    at(437, 673, `${periodStart} - ${periodEnd}`);
    at(69, 673, "TAMAN CONTOH");
    at(340, 663, "Tempoh Penyataan");
    at(69, 662, "50000 KUALA LUMPUR");
    at(340, 648, "Branch /");
    at(437, 648, "SAMPLE BRANCH");
    at(340, 639, "Tel No /");
    at(437, 639, "03-00000000");
  };
  const columnHeader = () => {
    at(67, 591, "Date");
    at(111, 591, "Transaction Description");
    if (!options.omitColumnHeader) {
      items.push({ page, x: 351, y: 591, width: 26, str: "Deposit" });
      items.push({ page, x: 423, y: 591, width: 41, str: "Withdrawal" });
      items.push({ page, x: 509, y: 591, width: 28, str: "Balance" });
    }
    at(64, 582, "Tarikh");
    at(111, 582, "Deskripsi Transaksi");
    items.push({ page, x: 346, y: 582, width: 35, str: "Simpanan" });
    items.push({ page, x: 421, y: 582, width: 45, str: "Pengeluaran" });
    items.push({ page, x: 515, y: 582, width: 16, str: "Baki" });
  };

  const pages = options.pageBreakAfterRow != null ? 2 : 1;
  pageHeader(1, pages);
  columnHeader();
  let y = 565;
  at(102, y, "Balance from previous statement");
  right(BALANCE_RIGHT, y, money(options.opening));

  let balance = options.opening;
  let depositCount = 0;
  let depositTotal = 0;
  let withdrawalCount = 0;
  let withdrawalTotal = 0;

  options.rows.forEach((row, index) => {
    if (options.pageBreakAfterRow === index) {
      page = 2;
      pageHeader(2, 2);
      if (options.repeatColumnHeader) {
        columnHeader();
        y = 575;
      } else {
        y = 625;
      }
    }
    y -= 10;
    const nextDate = options.rows[index + 1]?.date;
    const showBalance = row.showBalance ?? nextDate !== row.date;
    at(58, y, row.date);
    at(102, y, row.type);
    if (row.deposit != null) {
      balance = round2(balance + row.deposit);
      depositCount += 1;
      depositTotal = round2(depositTotal + row.deposit);
      right(DEPOSIT_RIGHT, y, money(row.deposit));
    } else if (row.withdrawal != null) {
      balance = round2(balance - row.withdrawal);
      withdrawalCount += 1;
      withdrawalTotal = round2(withdrawalTotal + row.withdrawal);
      right(WITHDRAWAL_RIGHT, y, money(row.withdrawal));
    }
    if (showBalance) right(BALANCE_RIGHT, y, money(balance));
    for (const detail of row.details) {
      y -= ROW;
      at(102, y, detail);
    }
    if (options.markerAfterRow === index + 1) {
      at(581, y - 6, `${account}_1 1`);
    }
  });

  const footer = options.footerOverride ?? {};
  y = Math.min(y - 20, 271);
  at(58, y, "Total Withdrawals /");
  at(125, y, "Jumlah Pengeluaran");
  at(193, y, ":");
  at(229, y, String(footer.withdrawalCount ?? withdrawalCount));
  right(320, y, money(footer.withdrawalTotal ?? withdrawalTotal));
  at(368, y, "Date /");
  at(395, y, "Tarikh");
  at(463, y, ":");
  at(519, y, statementDate);
  y -= 13;
  at(58, y, "Total Deposits /");
  at(113, y, "Jumlah Simpanan");
  at(193, y, ":");
  at(229, y, String(footer.depositCount ?? depositCount));
  right(320, y, money(footer.depositTotal ?? depositTotal));
  at(368, y, "Closing Balance /");
  at(428, y, "Baki Akhir");
  at(463, y, ":");
  right(554, y, money(footer.closing ?? balance));
  y -= 20;
  at(58, y, "Important Notices / Notis Penting:");
  at(58, y - 8, "1) Effective 14 July 2025, the Bank's Base Rate is 3.63% p.a.");
  return items;
}

/** A fictitious October statement shaped like the real samples. */
export const OCTOBER_ROWS: FixtureRow[] = [
  { date: "29-09-2026", type: "DuitNow QR", details: ["QR Payment", "SPEEDY MOTORSPORTS", "20260929HLBBMYKL030OQR00000001"], withdrawal: 38.4 },
  { date: "01-10-2026", type: "DuitNow QR", details: ["QR Payment", "SPEEDY MOTORSPORTS", "20261001HLBBMYKL030OQR00000002"], withdrawal: 6.5 },
  { date: "01-10-2026", type: "DuitNow QR", details: ["QR Payment", "ALI BIN ABU", "20261001HLBBMYKL040OQR00000003"], withdrawal: 100 },
  { date: "01-10-2026", type: "Interest", details: [], deposit: 11.63 },
  { date: "09-10-2026", type: "Cr Adv-Interbank GIRO at KLM", details: ["Sept 2026", "INV-0006", "GLOBEX DIGITAL HOLDING"], deposit: 2800 },
  { date: "13-10-2026", type: "FPX Payment fr CA via Internet", details: ["4100000007", "BADAN PENGURUSAN BERSAMA CONTOH", "2610130954360000"], withdrawal: 140.8 },
];
