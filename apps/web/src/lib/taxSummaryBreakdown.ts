import {
  YA2026_DIVIDEND_EXEMPTION,
  YA2026_DIVIDEND_TAX_RATE,
  YA2026_DONATION_LIMIT_RATE,
  YA2026_REBATE,
  YA2026_REBATE_CHARGEABLE_LIMIT,
  taxBrackets,
} from "@easy-invoice/tax";
import { formatRm } from "./taxDashboard";
import type { TaxSummary, TaxSummaryBusiness } from "./taxPack";

export type BreakdownRow = {
  key: string;
  label: string;
  amount: number;
  total?: boolean;
  explanation: string[];
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function percent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

function equation(
  start: string,
  steps: { sign: "+" | "−"; text: string }[],
  result: string,
): string {
  return `${start} ${steps.map((step) => `${step.sign} ${step.text}`).join(" ")} = ${result}.`;
}

function businessRows(summary: TaxSummary, business: TaxSummaryBusiness): BreakdownRow[] {
  const { figures: f } = business;
  const r = summary.result;
  const expensesBusinessShare = round2(f.business_expenses - business.hpInterest);
  const rows: BreakdownRow[] = [
    {
      key: "business_income",
      label: "Business income",
      amount: f.business_income,
      explanation: [
        `Total of ${plural(business.incomeLines, "business income line")} in your ledger for YA ${summary.ya}, such as invoices and other business receipts.`,
        `This is gross income before any costs: ${formatRm(f.business_income)}.`,
      ],
    },
  ];

  const expenseText = [
    `You recorded ${plural(business.expenseLines, "business expense line")} totalling ${formatRm(business.expensesGross)}.`,
  ];
  if (business.privateShare > 0) {
    expenseText.push(
      `The private-use share of mixed-use costs (${formatRm(business.privateShare)}) is left out, so the business share is ${formatRm(expensesBusinessShare)}.`,
    );
  }
  if (business.hpInterest > 0) {
    expenseText.push(
      `Hire-purchase interest on business assets (${formatRm(business.hpInterest)}) is added, giving ${formatRm(f.business_expenses)}.`,
    );
  }
  expenseText.push(
    "Asset purchases such as a vehicle or laptop are not expenses. They are claimed through capital allowance further down.",
  );
  rows.push({
    key: "business_expenses",
    label: "Less business expenses",
    amount: -f.business_expenses,
    explanation: expenseText,
  });

  const adjustments: { sign: "+" | "−"; text: string }[] = [
    { sign: "−", text: `${formatRm(f.business_expenses)} expenses` },
  ];
  if (f.non_deductible > 0) {
    adjustments.push({ sign: "+", text: `${formatRm(f.non_deductible)} not deductible` });
    rows.push({
      key: "non_deductible",
      label: "Add back non-deductible expenses",
      amount: f.non_deductible,
      explanation: [
        `Expenses you marked as not deductible, such as fines or private items, are added back: ${formatRm(f.non_deductible)}.`,
      ],
    });
  }
  if (f.balancing_charge > 0) {
    adjustments.push({ sign: "+", text: `${formatRm(f.balancing_charge)} balancing charge` });
    rows.push({
      key: "balancing_charge",
      label: "Add balancing charge",
      amount: f.balancing_charge,
      explanation: [
        `An asset was sold or disposed of for more than its tax written-down value. Allowances already claimed are taxed back: ${formatRm(f.balancing_charge)}.`,
      ],
    });
  }
  if (f.balancing_allowance > 0) {
    adjustments.push({ sign: "−", text: `${formatRm(f.balancing_allowance)} balancing allowance` });
    rows.push({
      key: "balancing_allowance",
      label: "Less balancing allowance",
      amount: -f.balancing_allowance,
      explanation: [
        `An asset was disposed of for less than its tax written-down value. The shortfall is an extra deduction: ${formatRm(f.balancing_allowance)}.`,
      ],
    });
  }

  const adjustedText = [
    equation(
      `${formatRm(f.business_income)} income`,
      adjustments,
      formatRm(r.adjusted_income),
    ),
    "This is the business profit for tax purposes before capital allowance.",
  ];
  if (r.adjusted_income < 0) {
    adjustedText.push(
      "A negative figure is a business loss. It reduces your other income for this year.",
    );
  }
  rows.push({
    key: "adjusted_income",
    label: "Adjusted business income",
    amount: r.adjusted_income,
    total: true,
    explanation: adjustedText,
  });

  const caText = [
    "Capital allowance is the tax deduction for business assets such as vehicles, computers, and equipment. It replaces accounting depreciation.",
  ];
  if (business.capitalAllowanceSource === "register") {
    const assets = business.assetAllowances
      .map((asset) => `${asset.name} ${formatRm(asset.amount)}`)
      .join("; ");
    caText.push(
      `This year's allowance from your asset register is ${formatRm(f.capital_allowance)}${assets ? ` (${assets})` : ""}.`,
    );
  } else if (business.capitalAllowanceSource === "manual_override") {
    caText.push(
      `This year's allowance is the figure you entered in the wizard: ${formatRm(f.capital_allowance)}.`,
    );
  } else {
    caText.push("There is no capital allowance for this year.");
  }
  if (f.unabsorbed_ca_brought_forward > 0) {
    caText.push(
      `Unused allowance brought forward from earlier years adds ${formatRm(f.unabsorbed_ca_brought_forward)}, so ${formatRm(r.ca_available)} is available.`,
    );
  }
  if (r.ca_available > r.ca_used) {
    caText.push(
      `Capital allowance can only reduce business income to zero, so ${formatRm(r.ca_used)} of the ${formatRm(r.ca_available)} available is used this year.`,
      `The unused ${formatRm(r.unabsorbed_ca_carried_forward)} is carried forward to YA ${summary.ya + 1}, where it can reduce future business income.`,
    );
  } else if (r.ca_used > 0) {
    caText.push(`All of it is used this year: ${formatRm(r.ca_used)}.`);
  }
  rows.push({
    key: "capital_allowance",
    label: "Less capital allowance used",
    amount: -r.ca_used,
    explanation: caText,
  });

  rows.push({
    key: "business_profit",
    label: "Business profit",
    amount: r.business_profit,
    total: true,
    explanation: [
      equation(
        `${formatRm(r.adjusted_income)} adjusted income`,
        [{ sign: "−", text: `${formatRm(r.ca_used)} capital allowance` }],
        formatRm(r.business_profit),
      ),
      "This statutory business income is the business figure that goes into aggregate income.",
    ],
  });
  return rows;
}

export function buildSummaryBreakdown(summary: TaxSummary): BreakdownRow[] {
  const r = summary.result;
  const rows: BreakdownRow[] = [];

  if (summary.employmentIncome !== 0) {
    rows.push({
      key: "employment_income",
      label: "Employment income",
      amount: summary.employmentIncome,
      explanation: [
        `Gross employment income from your EA form, entered in the tax wizard: ${formatRm(summary.employmentIncome)}.`,
        "It includes salary, bonus, allowances, and taxable benefits before EPF and PCB are deducted. EPF and SOCSO are claimed as reliefs instead.",
      ],
    });
  }

  if (summary.business) rows.push(...businessRows(summary, summary.business));

  if (summary.otherIncome !== 0) {
    rows.push({
      key: "other_income",
      label: "Other income",
      amount: summary.otherIncome,
      explanation: [
        `Rental, interest, and other non-business income entered in the wizard: ${formatRm(summary.otherIncome)}.`,
        `Resident-company dividends up to ${formatRm(YA2026_DIVIDEND_EXEMPTION)} are exempt and are not included here.`,
      ],
    });
  }

  const parts: string[] = [];
  if (summary.employmentIncome !== 0) {
    parts.push(`${formatRm(summary.employmentIncome)} employment`);
  }
  if (summary.business) parts.push(`${formatRm(r.business_profit)} business profit`);
  if (summary.otherIncome !== 0) parts.push(`${formatRm(summary.otherIncome)} other`);
  rows.push({
    key: "aggregate_income",
    label: "Aggregate income",
    amount: r.aggregate_income,
    total: true,
    explanation: [
      `${parts.length > 0 ? parts.join(" + ") : formatRm(0)} = ${formatRm(r.aggregate_income)}.`,
      "This is all your taxable income for the year added together, before donations and reliefs.",
    ],
  });

  if (r.donations_allowed > 0) {
    const limit = round2(Math.max(r.aggregate_income, 0) * YA2026_DONATION_LIMIT_RATE);
    rows.push({
      key: "donations",
      label: "Less approved donations",
      amount: -r.donations_allowed,
      explanation: [
        `Approved donations entered: ${formatRm(summary.donationsApproved)}.`,
        `The deduction is limited to ${percent(YA2026_DONATION_LIMIT_RATE)} of aggregate income (${formatRm(limit)}), so ${formatRm(r.donations_allowed)} is deducted.`,
      ],
    });
  }

  rows.push({
    key: "reliefs",
    label: "Less reliefs",
    amount: -r.relief_total,
    explanation: [
      `Reliefs claimed for YA ${summary.ya}:`,
      ...summary.reliefs.map((relief) => `• ${relief.label}: ${formatRm(relief.amount)}`),
      `Total: ${formatRm(r.relief_total)}. Each relief is capped at its YA ${summary.ya} limit, so the amount claimed can be lower than what you spent.`,
    ],
  });

  const chargeableSteps: { sign: "+" | "−"; text: string }[] = [];
  if (r.donations_allowed > 0) {
    chargeableSteps.push({ sign: "−", text: `${formatRm(r.donations_allowed)} donations` });
  }
  chargeableSteps.push({ sign: "−", text: `${formatRm(r.relief_total)} reliefs` });
  rows.push({
    key: "chargeable_income",
    label: "Chargeable income",
    amount: r.chargeable_income,
    total: true,
    explanation: [
      equation(
        `${formatRm(r.aggregate_income)} aggregate income`,
        chargeableSteps,
        formatRm(r.chargeable_income),
      ),
      "A result below zero counts as zero. The tax rates apply to this figure.",
    ],
  });

  const progressive = round2(r.tax_charged - r.dividend_tax);
  const bandLines = taxBrackets()
    .map((bracket) => {
      const slice = Math.max(Math.min(r.chargeable_income, bracket.upTo) - bracket.from, 0);
      return { bracket, slice };
    })
    .filter(({ slice }) => slice > 0)
    .map(
      ({ bracket, slice }) =>
        `• ${formatRm(slice)} at ${percent(bracket.rate)} = ${formatRm(round2(slice * bracket.rate))}`,
    );
  rows.push({
    key: "progressive_tax",
    label: "Income tax at progressive rates",
    amount: progressive,
    explanation: [
      "Chargeable income is split into bands, and each band is taxed at its own rate:",
      ...bandLines,
      `Total: ${formatRm(progressive)}.`,
    ],
  });

  if (r.dividend_tax > 0) {
    const excess = round2(r.dividend_tax / YA2026_DIVIDEND_TAX_RATE);
    rows.push({
      key: "dividend_tax",
      label: `Tax on dividends above ${formatRm(YA2026_DIVIDEND_EXEMPTION)}`,
      amount: r.dividend_tax,
      explanation: [
        `Resident-company dividends above ${formatRm(YA2026_DIVIDEND_EXEMPTION)} (${formatRm(excess)}) are taxed at ${percent(YA2026_DIVIDEND_TAX_RATE)}: ${formatRm(r.dividend_tax)}.`,
      ],
    });
  }

  const rebateApplied = Math.min(r.rebate, r.tax_charged);
  if (rebateApplied > 0) {
    rows.push({
      key: "rebate",
      label: "Less rebate",
      amount: -rebateApplied,
      explanation: [
        `A ${formatRm(YA2026_REBATE)} rebate applies when chargeable income is ${formatRm(YA2026_REBATE_CHARGEABLE_LIMIT)} or less. Yours is ${formatRm(r.chargeable_income)}.`,
        rebateApplied < r.rebate
          ? `The rebate cannot exceed the tax charged, so ${formatRm(rebateApplied)} is deducted.`
          : `${formatRm(rebateApplied)} is deducted.`,
      ],
    });
  }

  if (r.zakat > 0) {
    rows.push({
      key: "zakat",
      label: "Less zakat",
      amount: -r.zakat,
      explanation: [
        `Zakat or fitrah paid: ${formatRm(summary.credits.zakat_fitrah)}.`,
        `It reduces tax ringgit for ringgit, up to the tax left after the rebate, so ${formatRm(r.zakat)} is deducted.`,
      ],
    });
  }

  const taxForYear = round2(r.tax_charged - rebateApplied - r.zakat);
  const taxSteps: { sign: "+" | "−"; text: string }[] = [];
  if (rebateApplied > 0) taxSteps.push({ sign: "−", text: `${formatRm(rebateApplied)} rebate` });
  if (r.zakat > 0) taxSteps.push({ sign: "−", text: `${formatRm(r.zakat)} zakat` });
  rows.push({
    key: "tax_for_year",
    label: "Tax for the year",
    amount: taxForYear,
    total: true,
    explanation: [
      taxSteps.length > 0
        ? equation(`${formatRm(r.tax_charged)} tax charged`, taxSteps, formatRm(taxForYear))
        : `Tax charged with no rebate or zakat to deduct: ${formatRm(taxForYear)}.`,
      "This is your full tax for the year, before what your employer already paid.",
    ],
  });

  if (r.pcb > 0) {
    rows.push({
      key: "pcb",
      label: "Less PCB already deducted",
      amount: -r.pcb,
      explanation: [
        `Monthly tax deductions (PCB) your employer already paid to LHDN, from your EA form: ${formatRm(r.pcb)}.`,
      ],
    });
  }

  const refund = r.tax_refund > 0;
  const net = round2(taxForYear - r.pcb);
  rows.push({
    key: "balance",
    label: refund ? "Refund due" : "Balance to pay",
    amount: refund ? r.tax_refund : r.tax_payable,
    total: true,
    explanation: [
      `${formatRm(taxForYear)} tax for the year − ${formatRm(r.pcb)} PCB = ${formatRm(net)}.`,
      refund
        ? `You paid more than you owe, so LHDN should refund ${formatRm(r.tax_refund)} to your bank account.`
        : r.tax_payable > 0
          ? `PCB does not cover the full tax, so ${formatRm(r.tax_payable)} is still to pay to LHDN.`
          : "Your PCB exactly covers the tax for the year.",
    ],
  });

  return rows;
}
