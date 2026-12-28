import {
  buildFieldMap,
  type FieldMapRow,
  type StatementResult,
  type TaxCreditsInput,
  type TaxComputationResult,
  type TaxForm,
} from "@easy-invoice/tax";
import { DEFAULT_YA } from "./taxProfileDefaults";
import {
  buildDashboard,
  buildYaTaxContext,
  reliefLabel,
  type DashboardReliefRow,
  type YaTaxContext,
} from "./taxDashboard";
import type {
  BusinessComputationFigures,
  CapitalAllowanceSource,
} from "./taxBusinessYear";
import { buildStatementsPage } from "./taxStatements";
import type { TaxLedgerLine, TaxState, TaxVaultFile } from "./taxStorage";

export const RETENTION_NOTE = "Keep this file for 7 years.";
export const WORKING_PAPER_NOTE =
  "This is a working-paper file. It is not a statutory audit opinion.";
export const PACK_PAGE_COPY =
  "Log in to MyTax, open e-Filing, and enter the mapped figures. This app does not submit the return.";
export const REFUND_BANK_UNSET = "Refund bank details are not set.";

export type EvidenceGroupKey = "income" | "expenses" | "reliefs" | "supporting";

export type EvidenceFileRow = {
  number: number;
  id: string;
  filename: string;
  description: string;
  category: string;
  amount: number | null;
};

export type EvidenceGroup = {
  key: EvidenceGroupKey;
  label: string;
  files: EvidenceFileRow[];
};

export type EvidenceLedgerRow = {
  id: string;
  date: string;
  description: string;
  kind: TaxLedgerLine["kind"];
  amount: number;
  fileNumber: number | null;
  fileId: string | null;
  evidence: string;
};

export type EvidenceIndex = {
  groups: EvidenceGroup[];
  ledgerLines: EvidenceLedgerRow[];
};

export type PackCoverSheet = {
  taxpayerName: string;
  tin: string;
  identityNumber: string;
  ya: number;
  form: TaxForm;
  employmentIncome: number;
  businessIncome: number;
  otherIncome: number;
  chargeableIncome: number | null;
  taxPayable: number | null;
  taxRefund: number | null;
  reliefTotal: number;
  bankName: string;
  bankAccount: string;
  refundBankNote: string | null;
  checklist: { missing: string[]; warnings: string[] };
  retentionNote: string;
  workingPaperNote: string;
};

export type PcbRebateZakatSummary = {
  pcb: number;
  rebate: number;
  zakat: number;
  tax_payable: number;
  tax_refund: number;
};

export type TaxSummaryBusiness = {
  figures: BusinessComputationFigures;
  incomeLines: number;
  expenseLines: number;
  expensesGross: number;
  privateShare: number;
  hpInterest: number;
  capitalAllowanceSource: CapitalAllowanceSource;
  assetAllowances: { name: string; amount: number }[];
};

export type TaxSummary = {
  ya: number;
  /** True while the YA file is incomplete and figures may still change. */
  isEstimate: boolean;
  result: TaxComputationResult;
  employmentIncome: number;
  businessIncome: number;
  otherIncome: number;
  business: TaxSummaryBusiness | null;
  reliefs: { key: string; label: string; amount: number }[];
  donationsApproved: number;
  /** Credits held fixed when simulating a different chargeable income. */
  credits: Omit<TaxCreditsInput, "chargeable_income">;
  unusedReliefRoom: number;
};

export type TaxPackModel = {
  ya: number;
  form: TaxForm;
  taxpayerName: string;
  ready: boolean;
  missing: string[];
  warnings: string[];
  employmentIncome: number;
  reliefTotal: number;
  reliefRows: DashboardReliefRow[];
  bankName: string;
  bankAccount: string;
  refundBankNote: string | null;
  donationsApproved: number;
  donationsAllowed: number;
  donationExcess: number;
  dividendIncome: number;
  dividendExempt: number;
  dividendExcess: number;
  computation: TaxComputationResult | null;
  summary: TaxSummary | null;
  fieldMap: FieldMapRow[];
  pcbRebateZakat: PcbRebateZakatSummary | null;
  showStatements: boolean;
  statements: StatementResult | null;
  expenseCategories: { category: string; amount: number }[];
  evidenceIndex: EvidenceIndex;
  coverSheet: PackCoverSheet;
};

const GROUP_ORDER: { key: EvidenceGroupKey; label: string }[] = [
  { key: "income", label: "Income" },
  { key: "expenses", label: "Expenses" },
  { key: "reliefs", label: "Reliefs" },
  { key: "supporting", label: "Supporting documents" },
];

function groupForCategory(category: string): EvidenceGroupKey {
  if (category === "business-income") return "income";
  if (category === "business-expense") return "expenses";
  if (category === "tax-relief") return "reliefs";
  return "supporting";
}

function yaVault(state: TaxState): TaxVaultFile[] {
  return state.vault.filter((file) => file.ya === DEFAULT_YA);
}

function yaLedger(state: TaxState): TaxLedgerLine[] {
  return state.ledger.filter((line) => line.ya === DEFAULT_YA);
}

export function buildEvidenceIndex(state: TaxState): EvidenceIndex {
  const grouped: Record<EvidenceGroupKey, TaxVaultFile[]> = {
    income: [],
    expenses: [],
    reliefs: [],
    supporting: [],
  };
  for (const file of yaVault(state)) {
    grouped[groupForCategory(file.category)].push(file);
  }

  let nextNumber = 1;
  const numberById = new Map<string, number>();
  const groups: EvidenceGroup[] = GROUP_ORDER.map((group) => {
    const files = grouped[group.key].map((file) => {
      const number = nextNumber;
      nextNumber += 1;
      numberById.set(file.id, number);
      return {
        number,
        id: file.id,
        filename: file.original_filename,
        description: file.description,
        category: file.category,
        amount: file.amount,
      };
    });
    return { key: group.key, label: group.label, files };
  });

  const ledgerLines: EvidenceLedgerRow[] = yaLedger(state).map((line) => {
    const fileNumber = line.vault_file_id
      ? (numberById.get(line.vault_file_id) ?? null)
      : null;
    return {
      id: line.id,
      date: line.date,
      description: line.description,
      kind: line.kind,
      amount: line.amount,
      fileNumber,
      fileId: fileNumber == null ? null : (line.vault_file_id ?? null),
      evidence: fileNumber == null ? "evidence missing" : `File ${fileNumber}`,
    };
  });

  return { groups, ledgerLines };
}

function buildSummaryBusiness(
  state: TaxState,
  context: YaTaxContext,
): TaxSummaryBusiness | null {
  if (context.form !== "B") return null;
  const { businessYear } = context;
  const countLines = (kind: TaxLedgerLine["kind"]) =>
    yaLedger(state).filter((line) => line.kind === kind).length;
  return {
    figures: businessYear.computation,
    incomeLines: countLines("business_income"),
    expenseLines: countLines("business_expense"),
    expensesGross: businessYear.totals.expenses_gross,
    privateShare: businessYear.totals.private_share,
    hpInterest: businessYear.assets.hp_interest_business,
    capitalAllowanceSource: businessYear.capitalAllowanceSource,
    assetAllowances:
      businessYear.capitalAllowanceSource === "register"
        ? businessYear.assets.rows
            .filter((row) => (row.capital_allowance?.claimable ?? 0) > 0)
            .map((row) => ({
              name: row.asset.name,
              amount: row.capital_allowance!.claimable,
            }))
        : [],
  };
}

function buildTaxSummary(
  state: TaxState,
  context: YaTaxContext,
): TaxSummary | null {
  const result = context.computation ?? context.estimate;
  if (!result) return null;
  const isEstimate = context.computation == null;
  if (isEstimate && result.aggregate_income <= 0 && result.tax_charged <= 0) {
    return null;
  }
  return {
    ya: DEFAULT_YA,
    isEstimate,
    result,
    employmentIncome: context.employmentIncome,
    businessIncome: context.businessIncome,
    otherIncome: round2(
      result.aggregate_income - context.employmentIncome - result.business_profit,
    ),
    business: buildSummaryBusiness(state, context),
    reliefs: Object.entries(result.reliefs.claimed)
      .filter(([, amount]) => amount > 0)
      .map(([key, amount]) => ({ key, label: reliefLabel(key), amount })),
    donationsApproved: context.year.approved_donations,
    credits: {
      dividend_tax: result.dividend_tax,
      zakat_fitrah: context.year.zakat_fitrah,
      pcb: result.pcb,
    },
    unusedReliefRoom: context.unusedReliefRoom,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildTaxPack(state: TaxState): TaxPackModel {
  const dashboard = buildDashboard(state);
  const context = buildYaTaxContext(state);
  const evidenceIndex = buildEvidenceIndex(state);
  const statementsPage = buildStatementsPage(state);
  const computation = context.computation;
  const reliefs = computation?.reliefs ?? context.reliefs;
  const fieldMap =
    computation && reliefs
      ? buildFieldMap(
          {
            full_name: state.profile?.full_name ?? "",
            tin: state.profile?.tin ?? "",
          },
          {
            ya: DEFAULT_YA,
            ea_gross: context.year.ea_gross,
            other_income: context.year.other_income,
            rental_income: context.year.rental_income,
            dividend_from_resident_companies:
              context.year.dividend_from_resident_companies,
          },
          computation,
          reliefs,
        )
      : [];

  const pcbRebateZakat = computation
    ? {
        pcb: computation.pcb,
        rebate: computation.rebate,
        zakat: computation.zakat,
        tax_payable: computation.tax_payable,
        tax_refund: computation.tax_refund,
      }
    : null;

  const bankName = state.profile?.bank_name?.trim() ?? "";
  const bankAccount = state.profile?.bank_account?.trim() ?? "";
  const refundBankNote =
    bankName === "" && bankAccount === "" ? REFUND_BANK_UNSET : null;
  const donationsApproved = context.year.approved_donations;
  const donationsAllowed = computation?.donations_allowed ?? 0;
  const donationExcess = computation
    ? Math.max(donationsApproved - donationsAllowed, 0)
    : context.donationExcess;
  const dividendIncome = Math.max(
    context.year.dividend_from_resident_companies,
    0,
  );
  const dividendExempt = computation?.exempt_income ?? 0;
  const dividendExcess = Math.max(dividendIncome - dividendExempt, 0);

  return {
    ya: DEFAULT_YA,
    form: context.form,
    taxpayerName: state.profile?.full_name ?? "",
    ready: context.readiness.ready,
    missing: context.readiness.missing,
    warnings: context.readiness.warnings,
    employmentIncome: context.employmentIncome,
    reliefTotal: dashboard.reliefTotal,
    reliefRows: dashboard.reliefs,
    bankName,
    bankAccount,
    refundBankNote,
    donationsApproved,
    donationsAllowed,
    donationExcess,
    dividendIncome,
    dividendExempt,
    dividendExcess,
    computation,
    summary: buildTaxSummary(state, context),
    fieldMap,
    pcbRebateZakat,
    showStatements: context.form === "B",
    statements: statementsPage.statements,
    expenseCategories: statementsPage.expenseCategories,
    evidenceIndex,
    coverSheet: {
      taxpayerName: state.profile?.full_name ?? "",
      tin: state.profile?.tin ?? "",
      identityNumber: state.profile?.mykad_or_passport ?? "",
      ya: DEFAULT_YA,
      form: context.form,
      employmentIncome: context.employmentIncome,
      businessIncome: context.businessIncome,
      otherIncome: context.otherIncome,
      chargeableIncome: computation?.chargeable_income ?? null,
      taxPayable: computation?.tax_payable ?? null,
      taxRefund: computation?.tax_refund ?? null,
      reliefTotal: dashboard.reliefTotal,
      bankName,
      bankAccount,
      refundBankNote,
      checklist: {
        missing: context.readiness.missing,
        warnings: context.readiness.warnings,
      },
      retentionNote: RETENTION_NOTE,
      workingPaperNote: WORKING_PAPER_NOTE,
    },
  };
}
