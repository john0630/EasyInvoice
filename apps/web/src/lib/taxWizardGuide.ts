import { YA2026_RELIEF_CAPS } from "@easy-invoice/tax";
import { RELIEF_SPEND_FIELDS } from "./taxProfileDefaults";

export const WIZARD_STEP_COUNT = 7;

export type WizardStepId = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type WizardStep = {
  id: WizardStepId;
  shortLabel: string;
  title: string;
  summary: string;
  why: string;
  need: string[];
};

export const WIZARD_STEPS: WizardStep[] = [
  {
    id: 1,
    shortLabel: "About you",
    title: "About you",
    summary: "Tell us who is filing, so the tax pack uses the right name and tax number.",
    why: "LHDN needs your identity, tax number, and family details before it can work out reliefs and refunds.",
    need: [
      "MyKad or passport",
      "TIN from MyTax, Form EA, or an old tax return",
      "Bank account if you expect a refund",
    ],
  },
  {
    id: 2,
    shortLabel: "Income",
    title: "How you earned money",
    summary: "Tick every way you received money in 2026. This chooses Form BE or Form B.",
    why: "Salaried people with no business usually file Form BE. Anyone with business or freelance income files Form B.",
    need: [
      "Whether you had a job",
      "Whether you ran a business, freelance work, or side hustle",
      "Whether you had rent, interest, or other income",
    ],
  },
  {
    id: 3,
    shortLabel: "Salary",
    title: "Salary from your job",
    summary: "Copy the yearly figures from Form EA. Your employer usually gives this after year-end.",
    why: "Gross pay is what you earned. PCB is tax your employer already deducted, so it is credited against your tax.",
    need: [
      "Form EA or EC from your employer",
      "Gross salary for the year",
      "PCB, EPF, and SOCSO amounts from the same form",
    ],
  },
  {
    id: 4,
    shortLabel: "Business",
    title: "Business income",
    summary: "If you ran a business, record sales and costs, then fill in simple opening books.",
    why: "Form B taxes business profit, not every ringgit that came in. Income and expenses live on the ledger.",
    need: [
      "Sales invoices, receipts, or bank deposits",
      "Business expense receipts",
      "Opening cash and balances if this is not your first year",
    ],
  },
  {
    id: 5,
    shortLabel: "Other income",
    title: "Other income",
    summary: "Add rent, interest, royalties, and dividends. Leave a box at 0 if it does not apply.",
    why: "Some income is taxed with your salary. Resident-company dividends have a special exemption.",
    need: [
      "Rental statements or tenancy records",
      "Bank interest or other income slips",
      "Dividend vouchers from Malaysian companies",
    ],
  },
  {
    id: 6,
    shortLabel: "Reliefs",
    title: "Tax reliefs",
    summary: "Reliefs reduce the income you are taxed on. Claim only what you spent, and keep receipts.",
    why: "Family details unlock automatic reliefs. Spending reliefs need the amount you paid in 2026.",
    need: [
      "Dependent names and dates of birth",
      "Receipts for lifestyle, medical, education, and insurance",
      "EPF, SSPN, housing loan, donation, and zakat records",
    ],
  },
  {
    id: 7,
    shortLabel: "Review",
    title: "Review and next steps",
    summary: "Check what is still missing, then prepare the MyTax pack. This app does not submit the return.",
    why: "A complete file is easier to copy into MyTax e-Filing, and easier to keep for 7 years.",
    need: [
      "Any missing identity or income figures",
      "Classified receipts in the vault",
      "A final look at estimated tax payable or refund",
    ],
  },
];

export const WIZARD_INTRO_KEY = "easyinvoice-tax-wizard-intro-dismissed";

export type ReliefGuideGroup = {
  id: string;
  title: string;
  hint: string;
  keys: string[];
};

export const RELIEF_GUIDE_GROUPS: ReliefGuideGroup[] = [
  {
    id: "lifestyle",
    title: "Lifestyle and daily spending",
    hint: "Books, devices, internet, sports, EV charging, compost, CCTV, and local tourism tickets.",
    keys: [
      "lifestyle",
      "lifestyle_sports",
      "lifestyle_ev_compost_cctv",
      "tourism_culture",
    ],
  },
  {
    id: "medical",
    title: "Medical costs",
    hint: "Vaccination, dental, check-up, serious illness, learning disability, and parents' medical costs. Self medical items share one RM10,000 cap.",
    keys: [
      "medical_vaccination",
      "medical_dental",
      "medical_checkup",
      "medical_serious",
      "medical_learning_disability",
      "parents_medical",
      "parents_checkup",
      "disabled_equipment",
    ],
  },
  {
    id: "family",
    title: "Children and family care",
    hint: "Breastfeeding equipment, registered childcare, and SSPN deposits for a child's education savings.",
    keys: ["breastfeeding", "childcare", "sspn"],
  },
  {
    id: "education",
    title: "Your own education",
    hint: "Approved courses for yourself, including upskilling. Upskilling has its own RM2,000 sub-limit.",
    keys: ["education_self", "education_upskilling"],
  },
  {
    id: "savings",
    title: "Savings and insurance",
    hint: "EPF, life insurance, PRS, education or medical insurance, and SOCSO/EIS. EPF and life insurance share a combined cap.",
    keys: [
      "epf",
      "life_insurance",
      "prs_annuity",
      "education_medical_insurance",
      "socso_eis",
    ],
  },
  {
    id: "housing",
    title: "First-home housing loan",
    hint: "Interest on a qualifying first home. Enter the property price so the right interest cap can be applied.",
    keys: ["housing_loan_interest", "housing_property_price"],
  },
];

export const RELIEF_FIELD_HINTS: Record<string, string> = {
  lifestyle: "Books, journals, devices, internet bills, or self-improvement courses.",
  lifestyle_sports: "Sports equipment, gym membership, or training fees.",
  lifestyle_ev_compost_cctv: "Home EV charger, food-waste machine, or CCTV.",
  tourism_culture: "Entrance fees for Malaysian tourist attractions or cultural programmes.",
  medical_vaccination: "Vaccines for you, your spouse, or your child.",
  medical_dental: "Dental examination or treatment.",
  medical_checkup: "Full medical check-up, including mental health screening.",
  medical_serious: "Serious disease treatment for you, your spouse, or your child.",
  medical_learning_disability: "Assessment or treatment for a child's learning disability.",
  parents_medical: "Medical treatment for your parents or grandparents.",
  parents_checkup: "Check-up, vaccination, or dental costs for parents.",
  disabled_equipment: "Supporting equipment for a disabled person in the family.",
  education_self: "Fees for an approved course, other than upskilling.",
  education_upskilling: "Approved upskilling or self-enhancement course fees.",
  breastfeeding: "Breastfeeding equipment for a child aged 2 or below.",
  childcare: "Registered childcare, kindergarten, or after-school care.",
  sspn: "Net deposits into an SSPN account this year.",
  epf: "Your employee EPF contributions. Form EA often already shows this.",
  life_insurance: "Life insurance or takaful premiums you paid.",
  prs_annuity: "Private Retirement Scheme or deferred annuity payments.",
  education_medical_insurance: "Education or medical insurance premiums.",
  socso_eis: "SOCSO and EIS contributions. Form EA often already shows this.",
  housing_loan_interest: "Interest paid on a qualifying first-home loan.",
  housing_property_price: "Purchase price of the home, used to pick the interest cap.",
};

const RELIEF_CAP_BY_KEY: Record<string, number | undefined> = {
  lifestyle: YA2026_RELIEF_CAPS.lifestyle,
  lifestyle_sports: YA2026_RELIEF_CAPS.lifestyle_sports,
  lifestyle_ev_compost_cctv: YA2026_RELIEF_CAPS.lifestyle_ev_compost_cctv,
  tourism_culture: YA2026_RELIEF_CAPS.tourism_culture,
  medical_vaccination: YA2026_RELIEF_CAPS.medical_vaccination,
  medical_dental: YA2026_RELIEF_CAPS.medical_dental,
  medical_checkup: YA2026_RELIEF_CAPS.medical_checkup,
  parents_medical: YA2026_RELIEF_CAPS.parents_medical,
  parents_checkup: YA2026_RELIEF_CAPS.parents_checkup,
  disabled_equipment: YA2026_RELIEF_CAPS.disabled_equipment,
  education_self: YA2026_RELIEF_CAPS.education_self,
  education_upskilling: YA2026_RELIEF_CAPS.education_upskilling,
  breastfeeding: YA2026_RELIEF_CAPS.breastfeeding,
  childcare: YA2026_RELIEF_CAPS.childcare,
  sspn: YA2026_RELIEF_CAPS.sspn,
  epf: YA2026_RELIEF_CAPS.epf,
  life_insurance: YA2026_RELIEF_CAPS.life_insurance,
  prs_annuity: YA2026_RELIEF_CAPS.prs_annuity,
  education_medical_insurance: YA2026_RELIEF_CAPS.education_medical_insurance,
  socso_eis: YA2026_RELIEF_CAPS.socso_eis,
};

export function reliefFieldLabel(key: string): string {
  return RELIEF_SPEND_FIELDS.find((field) => field.key === key)?.label ?? key;
}

export function reliefFieldCap(key: string): number | null {
  return RELIEF_CAP_BY_KEY[key] ?? null;
}

export type GapTarget =
  | { kind: "step"; step: WizardStepId }
  | { kind: "vault" }
  | { kind: "ledger" };

const GAP_TARGETS: Record<string, GapTarget> = {
  "Full name": { kind: "step", step: 1 },
  "Identity number": { kind: "step", step: 1 },
  TIN: { kind: "step", step: 1 },
  "Resident status": { kind: "step", step: 1 },
  "Income sources": { kind: "step", step: 2 },
  "EA gross and PCB": { kind: "step", step: 3 },
  "Business income or zero-business confirmation": { kind: "step", step: 4 },
  "Dependent date of birth": { kind: "step", step: 6 },
  "Breastfeeding relief eligibility": { kind: "step", step: 6 },
  "Childcare relief eligibility": { kind: "step", step: 6 },
  "Housing loan interest eligibility": { kind: "step", step: 6 },
  "Unclassified vault files": { kind: "vault" },
  Computation: { kind: "step", step: 2 },
  "Ledger lines missing receipts": { kind: "ledger" },
  "Balance sheet does not balance": { kind: "step", step: 4 },
  "Unused relief room": { kind: "step", step: 6 },
  "Donation excess over the 10% limit": { kind: "step", step: 6 },
};

export function targetForGap(item: string): GapTarget | null {
  return GAP_TARGETS[item] ?? null;
}

export function friendlyGapLabel(item: string): string {
  switch (item) {
    case "Full name":
      return "Add your full name as it appears on MyKad or your passport.";
    case "Identity number":
      return "Add your MyKad or passport number.";
    case "TIN":
      return "Add your Tax Identification Number (TIN).";
    case "Resident status":
      return "Confirm that you are a resident individual.";
    case "Income sources":
      return "Tick at least one income source: job, business, or other income.";
    case "EA gross and PCB":
      return "Enter gross salary and PCB from Form EA.";
    case "Business income or zero-business confirmation":
      return "Add business income on the ledger, or confirm the business had no income.";
    case "Dependent date of birth":
      return "Add a valid date of birth for each dependent.";
    case "Breastfeeding relief eligibility":
      return "Confirm the breastfeeding equipment is for a child aged 2 or below.";
    case "Childcare relief eligibility":
      return "Confirm the childcare is registered care for an eligible child.";
    case "Housing loan interest eligibility":
      return "Confirm the housing loan is for a qualifying first home.";
    case "Unclassified vault files":
      return "Classify uploaded files in the vault so they can support the pack.";
    case "Computation":
      return "Finish income sources and required figures so tax can be estimated.";
    case "Ledger lines missing receipts":
      return "Some ledger lines have no receipt. Upload evidence if you have it.";
    case "Balance sheet does not balance":
      return "Opening and closing business books do not balance yet.";
    case "Unused relief room":
      return "Some relief caps are unused. Claim only if you actually spent the money.";
    case "Donation excess over the 10% limit":
      return "Donations above 10% of income will not all be allowed.";
    default:
      return item;
  }
}

export function formExplanation(form: "BE" | "B"): string {
  if (form === "B") {
    return "You selected business income, so this year uses Form B. You will also keep simple business books.";
  }
  return "You have no business income, so this year uses Form BE. That is the usual form for salaried residents.";
}

export function isWizardStepId(value: number): value is WizardStepId {
  return Number.isInteger(value) && value >= 1 && value <= WIZARD_STEP_COUNT;
}
