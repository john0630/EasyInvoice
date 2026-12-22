# Malaysia Individual Tax and Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Malaysia resident tax module so a salaried individual, sole proprietor, or salaried person with sole-prop side income can keep YA records, see a tax dashboard, produce Form B statements, and download a MyTax pack for portal filing.

**Architecture:** `packages/tax` owns YA 2026 rules, form routing, relief caps, computation, statement totals, and the Form BE/B field map. The web app owns the dashboard homepage, wizard, vault, ledger, statements, pack, and storage. Uploads live under `data/tax-uploads/` in local mode and Supabase Storage in cloud mode. Existing invoicing and self-billed flows stay in place. The user keys pack figures into MyTax.

**Tech Stack:** TypeScript, Zod, Vitest, React 19, React Router, `@react-pdf/renderer`, Supabase, pnpm workspaces.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-22-malaysia-individual-tax-design.md`
- Resident Form BE and Form B only. Separate assessment only. Default YA `2026`. YA selector offers `2026` only.
- Form BE: salaried resident, no business. Form B: sole proprietor, or salaried resident with sole-proprietor side income.
- Filing output is a MyTax pack. No MyTax login or LHDN filing API.
- Books: cash records plus simple P&L, balance sheet, and capital account. No double-entry.
- Upload types: PDF, JPG, JPEG, PNG, WEBP. Empty files rejected. Max 10 MB.
- Local upload path: `data/tax-uploads/{YA}/{category}/{id}-{originalFilename}`
- Categories: `business-income`, `business-expense`, `tax-relief`, `personal`, `supporting`
- Local JSON: `tax-profile.json`, `tax-years.json`, `tax-ledger.json`, `tax-vault.json`, `tax-books.json`
- Browser keys: `easy-invoice-tax-profile`, `easy-invoice-tax-years`, `easy-invoice-tax-ledger`, `easy-invoice-tax-vault`, `easy-invoice-tax-books`
- Currency MYR. Amounts `>= 0`.
- Do not change existing document editors, lists, or invoice PDF templates.
- Keep current self-billed routes and files if they are already in the workspace.
- Do not commit unless the user asks.
- Follow TDD for `packages/tax` and storage/import helpers.

## File structure

| Path | Responsibility |
|------|----------------|
| `packages/tax/package.json` | Workspace package `@easy-invoice/tax` |
| `packages/tax/src/types.ts` | Profile, YA file, ledger, vault, books, computation types |
| `packages/tax/src/ya2026.ts` | Relief caps, rate bands, constants |
| `packages/tax/src/routing.ts` | `resolveTaxForm` |
| `packages/tax/src/reliefs.ts` | `computeReliefs` |
| `packages/tax/src/computation.ts` | `computeTax` |
| `packages/tax/src/statements.ts` | `buildStatements` |
| `packages/tax/src/fieldMap.ts` | `buildFieldMap` |
| `packages/tax/src/readiness.ts` | `packReadiness` |
| `packages/tax/src/index.ts` | Public exports |
| `apps/web/src/lib/taxStorage.ts` | Local and cloud tax persistence |
| `apps/web/src/lib/taxUploads.ts` | Upload, fetch, delete files |
| `apps/web/src/lib/taxImport.ts` | Invoice/receipt import rules |
| `apps/web/src/pages/TaxDashboardPage.tsx` | Homepage dashboard |
| `apps/web/src/pages/TaxWizardPage.tsx` | Guided YA wizard |
| `apps/web/src/pages/TaxVaultPage.tsx` | Upload and classify |
| `apps/web/src/pages/TaxLedgerPage.tsx` | Ledger and invoice import |
| `apps/web/src/pages/TaxStatementsPage.tsx` | Form B statements |
| `apps/web/src/pages/TaxPackPage.tsx` | Pack checklist and downloads |
| `packages/pdf/src/templates/TaxPack.tsx` | Computation, statements, index PDFs |
| `supabase/migrations/20261222120000_tax_module.sql` | Cloud tables, RLS, storage bucket notes |

---

### Task 1: Scaffold `@easy-invoice/tax` and form routing

**Files:**
- Create: `packages/tax/package.json`
- Create: `packages/tax/tsconfig.json`
- Create: `packages/tax/src/types.ts`
- Create: `packages/tax/src/routing.ts`
- Create: `packages/tax/src/routing.test.ts`
- Create: `packages/tax/src/index.ts`
- Modify: `apps/web/package.json` (add `"@easy-invoice/tax": "workspace:*"`)

**Interfaces:**
- Produces: `TaxForm`, `IncomeSources`, `resolveTaxForm(sources: IncomeSources): TaxForm`

- [ ] **Step 1: Write the failing test**

Create `packages/tax/src/routing.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { resolveTaxForm } from "./routing";

describe("resolveTaxForm", () => {
  it("returns BE for employment only", () => {
    expect(
      resolveTaxForm({
        has_employment: true,
        has_business: false,
        has_other_income: false,
      }),
    ).toBe("BE");
  });

  it("returns B for business only", () => {
    expect(
      resolveTaxForm({
        has_employment: false,
        has_business: true,
        has_other_income: false,
      }),
    ).toBe("B");
  });

  it("returns B for employment plus business", () => {
    expect(
      resolveTaxForm({
        has_employment: true,
        has_business: true,
        has_other_income: true,
      }),
    ).toBe("B");
  });

  it("returns BE for other income without business", () => {
    expect(
      resolveTaxForm({
        has_employment: false,
        has_business: false,
        has_other_income: true,
      }),
    ).toBe("BE");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @easy-invoice/tax test`

If the package does not exist yet, create the scaffold in Step 3 first only enough to run Vitest, then confirm FAIL with `resolveTaxForm` missing. Expected: FAIL.

- [ ] **Step 3: Write minimal implementation**

`packages/tax/package.json`:

```json
{
  "name": "@easy-invoice/tax",
  "version": "0.0.1",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "test": "vitest run",
    "build": "tsc --noEmit"
  },
  "devDependencies": {
    "typescript": "^5.7.3",
    "vitest": "^3.0.5"
  }
}
```

`packages/tax/tsconfig.json`: copy `packages/shared/tsconfig.json`.

`packages/tax/src/types.ts`:

```ts
export type TaxForm = "BE" | "B";

export type IncomeSources = {
  has_employment: boolean;
  has_business: boolean;
  has_other_income: boolean;
};
```

`packages/tax/src/routing.ts`:

```ts
import type { IncomeSources, TaxForm } from "./types";

export function resolveTaxForm(sources: IncomeSources): TaxForm {
  return sources.has_business ? "B" : "BE";
}
```

`packages/tax/src/index.ts`:

```ts
export * from "./types";
export * from "./routing";
```

Add `@easy-invoice/tax` to `apps/web/package.json` dependencies. Run `pnpm install`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @easy-invoice/tax test`  
Expected: PASS, 4 tests.

---

### Task 2: YA 2026 relief engine

**Files:**
- Create: `packages/tax/src/ya2026.ts`
- Create: `packages/tax/src/reliefs.ts`
- Create: `packages/tax/src/reliefs.test.ts`
- Modify: `packages/tax/src/types.ts`
- Modify: `packages/tax/src/index.ts`

**Interfaces:**
- Consumes: profile flags from Task 1 types (extend `types.ts`)
- Produces: `ReliefType`, `ReliefClaimInput`, `ReliefResult`, `computeReliefs(input: ReliefInput): ReliefResult`, `YA2026_RELIEF_CAPS`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { computeReliefs } from "./reliefs";

const baseProfile = {
  disabled_self: false,
  marital_status: "single" as const,
  spouse_has_income: true,
  spouse_disabled: false,
  alimony_paid: 0,
  dependents: [] as {
    relationship: "child" | "parent" | "grandparent";
    age: number;
    unmarried: boolean;
    studying: boolean;
    study_level: "none" | "pre_u" | "tertiary";
    disabled: boolean;
  }[],
};

describe("computeReliefs", () => {
  it("applies automatic individual relief of 9000", () => {
    const result = computeReliefs({
      profile: baseProfile,
      spend: {},
    });
    expect(result.claimed.individual).toBe(9000);
    expect(result.total).toBe(9000);
  });

  it("caps lifestyle at 2500 and keeps overspend visible", () => {
    const result = computeReliefs({
      profile: baseProfile,
      spend: { lifestyle: 3000 },
    });
    expect(result.claimed.lifestyle).toBe(2500);
    expect(result.remaining.lifestyle).toBe(0);
    expect(result.spent.lifestyle).toBe(3000);
  });

  it("applies medical sub-caps inside the 10000 total", () => {
    const result = computeReliefs({
      profile: baseProfile,
      spend: {
        medical_vaccination: 1500,
        medical_dental: 1500,
        medical_checkup: 1500,
        medical_serious: 9000,
      },
    });
    expect(result.claimed.medical_self).toBe(10000);
  });

  it("caps EPF at 4000, life at 3000, combined at 7000", () => {
    const result = computeReliefs({
      profile: baseProfile,
      spend: { epf: 5000, life_insurance: 4000 },
    });
    expect(result.claimed.epf).toBe(4000);
    expect(result.claimed.life_insurance).toBe(3000);
    expect(result.claimed.epf + result.claimed.life_insurance).toBe(7000);
  });

  it("adds child relief from dependents", () => {
    const result = computeReliefs({
      profile: {
        ...baseProfile,
        dependents: [
          {
            relationship: "child",
            age: 10,
            unmarried: true,
            studying: false,
            study_level: "none",
            disabled: false,
          },
        ],
      },
      spend: {},
    });
    expect(result.claimed.child_under_18).toBe(2000);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @easy-invoice/tax test`  
Expected: FAIL with `computeReliefs` not defined.

- [ ] **Step 3: Write minimal implementation**

Create `packages/tax/src/ya2026.ts`:

```ts
export const YA2026_RELIEF_CAPS = {
  individual: 9000,
  disabled_individual: 7000,
  spouse: 4000,
  disabled_spouse: 6000,
  child_under_18: 2000,
  child_18_pre_u: 2000,
  child_18_tertiary: 8000,
  disabled_child: 8000,
  disabled_child_tertiary_extra: 8000,
  parents_medical: 8000,
  parents_checkup: 1000,
  disabled_equipment: 6000,
  education_self: 7000,
  education_upskilling: 2000,
  medical_self: 10000,
  medical_vaccination: 1000,
  medical_dental: 1000,
  medical_checkup: 1000,
  lifestyle: 2500,
  lifestyle_sports: 1000,
  lifestyle_ev_compost_cctv: 2500,
  tourism_culture: 1000,
  breastfeeding: 1000,
  childcare: 3000,
  sspn: 8000,
  epf: 4000,
  life_insurance: 3000,
  epf_life_combined: 7000,
  prs_annuity: 3000,
  education_medical_insurance: 4000,
  socso_eis: 350,
  housing_loan_low: 7000,
  housing_loan_mid: 5000,
} as const;
```

Create `packages/tax/src/reliefs.ts` with this behaviour:

```ts
import { YA2026_RELIEF_CAPS as C } from "./ya2026";

function cap(spend: number, limit: number): number {
  return Math.min(Math.max(spend, 0), limit);
}

export function computeReliefs(input: {
  profile: {
    disabled_self: boolean;
    marital_status: "single" | "married" | "divorced" | "widowed";
    spouse_has_income: boolean;
    spouse_disabled: boolean;
    alimony_paid: number;
    dependents: {
      relationship: "child" | "parent" | "grandparent";
      age: number;
      unmarried: boolean;
      studying: boolean;
      study_level: "none" | "pre_u" | "tertiary";
      disabled: boolean;
    }[];
  };
  spend: Record<string, number>;
}) {
  const spent = { ...input.spend };
  const claimed: Record<string, number> = { individual: C.individual };

  if (input.profile.disabled_self) claimed.disabled_individual = C.disabled_individual;

  const spouseEligible =
    (input.profile.marital_status === "married" && !input.profile.spouse_has_income) ||
    input.profile.alimony_paid > 0;
  if (spouseEligible) claimed.spouse = C.spouse;
  if (input.profile.marital_status === "married" && input.profile.spouse_disabled) {
    claimed.disabled_spouse = C.disabled_spouse;
  }

  let childUnder18 = 0;
  let childPreU = 0;
  let childTertiary = 0;
  let disabledChild = 0;
  for (const dep of input.profile.dependents) {
    if (dep.relationship !== "child" || !dep.unmarried) continue;
    if (dep.disabled) {
      disabledChild += C.disabled_child;
      if (dep.age >= 18 && dep.study_level === "tertiary") {
        disabledChild += C.disabled_child_tertiary_extra;
      }
    } else if (dep.age < 18) childUnder18 += C.child_under_18;
    else if (dep.study_level === "pre_u") childPreU += C.child_18_pre_u;
    else if (dep.study_level === "tertiary") childTertiary += C.child_18_tertiary;
  }
  claimed.child_under_18 = childUnder18;
  claimed.child_18_pre_u = childPreU;
  claimed.child_18_tertiary = childTertiary;
  claimed.disabled_child = disabledChild;

  const vaccination = cap(spent.medical_vaccination ?? 0, C.medical_vaccination);
  const dental = cap(spent.medical_dental ?? 0, C.medical_dental);
  const checkup = cap(spent.medical_checkup ?? 0, C.medical_checkup);
  const serious = Math.max(spent.medical_serious ?? 0, 0);
  const learning = Math.max(spent.medical_learning_disability ?? 0, 0);
  claimed.medical_self = cap(vaccination + dental + checkup + serious + learning, C.medical_self);

  claimed.parents_medical = cap(
    (spent.parents_medical ?? 0) + cap(spent.parents_checkup ?? 0, C.parents_checkup),
    C.parents_medical,
  );
  claimed.lifestyle = cap(spent.lifestyle ?? 0, C.lifestyle);
  claimed.lifestyle_sports = cap(spent.lifestyle_sports ?? 0, C.lifestyle_sports);
  claimed.lifestyle_ev_compost_cctv = cap(spent.lifestyle_ev_compost_cctv ?? 0, C.lifestyle_ev_compost_cctv);
  claimed.tourism_culture = cap(spent.tourism_culture ?? 0, C.tourism_culture);
  claimed.disabled_equipment = cap(spent.disabled_equipment ?? 0, C.disabled_equipment);
  claimed.education_self = cap(
    (spent.education_self ?? 0) + cap(spent.education_upskilling ?? 0, C.education_upskilling),
    C.education_self,
  );
  claimed.breastfeeding = cap(spent.breastfeeding ?? 0, C.breastfeeding);
  claimed.childcare = cap(spent.childcare ?? 0, C.childcare);
  claimed.sspn = cap(spent.sspn ?? 0, C.sspn);
  claimed.epf = cap(spent.epf ?? 0, C.epf);
  claimed.life_insurance = cap(spent.life_insurance ?? 0, C.life_insurance);
  claimed.prs_annuity = cap(spent.prs_annuity ?? 0, C.prs_annuity);
  claimed.education_medical_insurance = cap(
    spent.education_medical_insurance ?? 0,
    C.education_medical_insurance,
  );
  claimed.socso_eis = cap(spent.socso_eis ?? 0, C.socso_eis);

  const price = spent.housing_property_price ?? 0;
  const housingCap = price > 0 && price <= 500000 ? C.housing_loan_low : price <= 750000 && price > 500000 ? C.housing_loan_mid : 0;
  claimed.housing_loan_interest = cap(spent.housing_loan_interest ?? 0, housingCap);

  const remaining: Record<string, number> = {
    lifestyle: C.lifestyle - claimed.lifestyle,
    medical_self: C.medical_self - claimed.medical_self,
  };
  const total = Object.values(claimed).reduce((sum, n) => sum + n, 0);
  return { claimed, spent, remaining, total };
}
```

Export `computeReliefs` and `YA2026_RELIEF_CAPS` from `index.ts`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @easy-invoice/tax test`  
Expected: PASS.

---

### Task 3: Tax computation

**Files:**
- Create: `packages/tax/src/computation.ts`
- Create: `packages/tax/src/computation.test.ts`
- Modify: `packages/tax/src/ya2026.ts`
- Modify: `packages/tax/src/index.ts`

**Interfaces:**
- Consumes: `computeReliefs`, `resolveTaxForm`
- Produces: `computeTax(input: TaxComputationInput): TaxComputationResult`, `taxOnChargeableIncome(amount: number): number`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { computeTax, taxOnChargeableIncome } from "./computation";

describe("taxOnChargeableIncome", () => {
  it("is 0 at 5000", () => {
    expect(taxOnChargeableIncome(5000)).toBe(0);
  });
  it("is 600 at 35000", () => {
    expect(taxOnChargeableIncome(35000)).toBe(600);
  });
  it("is 9400 at 100000", () => {
    expect(taxOnChargeableIncome(100000)).toBe(9400);
  });
});

describe("computeTax", () => {
  it("computes Form BE with PCB credit", () => {
    const result = computeTax({
      sources: { has_employment: true, has_business: false, has_other_income: false },
      employment_income: 60000,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 1000,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.form).toBe("BE");
    expect(result.relief_total).toBe(9000);
    expect(result.chargeable_income).toBe(51000);
    expect(result.tax_charged).toBe(1610);
    expect(result.tax_payable).toBe(610);
  });

  it("applies RM400 rebate when chargeable income is 35000 or less", () => {
    const result = computeTax({
      sources: { has_employment: true, has_business: false, has_other_income: false },
      employment_income: 44000,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.chargeable_income).toBe(35000);
    expect(result.rebate).toBe(400);
    expect(result.tax_payable).toBe(200);
  });

  it("computes Form B business profit", () => {
    const result = computeTax({
      sources: { has_employment: true, has_business: true, has_other_income: false },
      employment_income: 36000,
      business_income: 20000,
      business_expenses: 5000,
      capital_allowance: 1000,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.form).toBe("B");
    expect(result.business_profit).toBe(14000);
    expect(result.aggregate_income).toBe(50000);
    expect(result.chargeable_income).toBe(41000);
  });

  it("exempts first 100000 of resident dividends and taxes excess at 2 percent", () => {
    const result = computeTax({
      sources: { has_employment: false, has_business: false, has_other_income: true },
      employment_income: 0,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 100001,
      donations: 0,
      zakat_fitrah: 0,
      pcb: 0,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.exempt_income).toBe(100000);
    expect(result.dividend_tax).toBe(0.02);
    expect(result.aggregate_income).toBe(0);
  });

  it("limits donations to 10 percent of aggregate income", () => {
    const result = computeTax({
      sources: { has_employment: true, has_business: false, has_other_income: false },
      employment_income: 100000,
      business_income: 0,
      business_expenses: 0,
      capital_allowance: 0,
      other_income: 0,
      dividend_from_resident_companies: 0,
      donations: 20000,
      zakat_fitrah: 0,
      pcb: 0,
      relief: {
        profile: {
          disabled_self: false,
          marital_status: "single",
          spouse_has_income: true,
          spouse_disabled: false,
          alimony_paid: 0,
          dependents: [],
        },
        spend: {},
      },
    });
    expect(result.donations_allowed).toBe(10000);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @easy-invoice/tax test`  
Expected: FAIL with `computeTax` not defined.

- [ ] **Step 3: Write minimal implementation**

Add rate helper and computation to `packages/tax/src/computation.ts`:

```ts
import { computeReliefs } from "./reliefs";
import { resolveTaxForm } from "./routing";
import type { IncomeSources } from "./types";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function taxOnChargeableIncome(amount: number): number {
  const bands: { upTo: number; rate: number }[] = [
    { upTo: 5000, rate: 0 },
    { upTo: 20000, rate: 0.01 },
    { upTo: 35000, rate: 0.03 },
    { upTo: 50000, rate: 0.06 },
    { upTo: 70000, rate: 0.11 },
    { upTo: 100000, rate: 0.19 },
    { upTo: 400000, rate: 0.25 },
    { upTo: 600000, rate: 0.26 },
    { upTo: 2000000, rate: 0.28 },
    { upTo: Number.POSITIVE_INFINITY, rate: 0.3 },
  ];
  let remaining = Math.max(amount, 0);
  let last = 0;
  let tax = 0;
  for (const band of bands) {
    const width = band.upTo - last;
    const slice = Math.min(remaining, width);
    tax += slice * band.rate;
    remaining -= slice;
    last = band.upTo;
    if (remaining <= 0) break;
  }
  return round2(tax);
}

export function computeTax(input: {
  sources: IncomeSources;
  employment_income: number;
  business_income: number;
  business_expenses: number;
  capital_allowance: number;
  other_income: number;
  dividend_from_resident_companies: number;
  donations: number;
  zakat_fitrah: number;
  pcb: number;
  relief: Parameters<typeof computeReliefs>[0];
}) {
  const form = resolveTaxForm(input.sources);
  const rawProfit =
    input.business_income - input.business_expenses - input.capital_allowance;
  const business_profit = Math.max(rawProfit, 0);
  const business_loss = Math.max(-rawProfit, 0);
  const exempt_income = Math.min(input.dividend_from_resident_companies, 100000);
  const dividendExcess = Math.max(input.dividend_from_resident_companies - 100000, 0);
  const aggregate_income = round2(
    input.employment_income + business_profit + input.other_income,
  );
  const donations_allowed = round2(Math.min(input.donations, aggregate_income * 0.1));
  const relief = computeReliefs(input.relief);
  const chargeable_income = round2(
    Math.max(aggregate_income - donations_allowed - relief.total, 0),
  );
  const progressive = taxOnChargeableIncome(chargeable_income);
  const dividend_tax = round2(dividendExcess * 0.02);
  const tax_charged = round2(progressive + dividend_tax);
  const rebate = chargeable_income <= 35000 ? 400 : 0;
  const afterRebate = Math.max(tax_charged - rebate, 0);
  const zakat = Math.min(input.zakat_fitrah, afterRebate);
  const afterZakat = round2(afterRebate - zakat);
  const net = round2(afterZakat - input.pcb);
  return {
    form,
    business_profit,
    business_loss,
    exempt_income,
    aggregate_income,
    donations_allowed,
    relief_total: relief.total,
    reliefs: relief,
    chargeable_income,
    tax_charged,
    dividend_tax,
    rebate,
    zakat,
    pcb: input.pcb,
    tax_payable: Math.max(net, 0),
    tax_refund: Math.max(-net, 0),
  };
}
```

Export both functions from `index.ts`.  

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @easy-invoice/tax test`  
Expected: PASS.

---

### Task 4: Statements, field map, and pack readiness

**Files:**
- Create: `packages/tax/src/statements.ts`
- Create: `packages/tax/src/statements.test.ts`
- Create: `packages/tax/src/fieldMap.ts`
- Create: `packages/tax/src/fieldMap.test.ts`
- Create: `packages/tax/src/readiness.ts`
- Create: `packages/tax/src/readiness.test.ts`
- Modify: `packages/tax/src/index.ts`

**Interfaces:**
- Consumes: `computeTax` result
- Produces: `buildStatements(books, ledgerTotals): StatementResult`, `buildFieldMap(profile, ya, computation, reliefs): FieldMapRow[]`, `packReadiness(...): { ready: boolean; missing: string[]; warnings: string[] }`

- [ ] **Step 1: Write the failing tests**

`statements.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { buildStatements } from "./statements";

describe("buildStatements", () => {
  it("computes net profit and a balanced sheet", () => {
    const result = buildStatements({
      opening_cash: 1000,
      opening_receivables: 0,
      opening_payables: 0,
      opening_assets: 0,
      opening_capital: 1000,
      closing_receivables: 0,
      closing_payables: 0,
      business_income: 20000,
      business_expenses: 5000,
      capital_allowance: 0,
      capital_purchases: 0,
      drawings: 2000,
    });
    expect(result.profit_and_loss.net_profit).toBe(15000);
    expect(result.capital_account.closing_capital).toBe(14000);
    expect(result.balance_sheet.cash).toBe(14000);
    expect(result.balance_sheet.balanced).toBe(true);
  });
});
```

`fieldMap.test.ts`: assert Form BE map includes `B1` employment income, relief total, chargeable income, PCB, tax payable. Use stable keys: `employment_income`, `business_profit`, `aggregate_income`, `relief_total`, `chargeable_income`, `tax_charged`, `pcb`, `tax_payable`, `tax_refund`.

`readiness.test.ts`: missing TIN → not ready; unclassified vault count `> 0` → not ready; missing receipt → warning only.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @easy-invoice/tax test`  
Expected: FAIL.

- [ ] **Step 3: Implement the three modules**

`packages/tax/src/statements.ts`:

```ts
export function buildStatements(input: {
  opening_cash: number;
  opening_receivables: number;
  opening_payables: number;
  opening_assets: number;
  opening_capital: number;
  closing_receivables: number;
  closing_payables: number;
  business_income: number;
  business_expenses: number;
  capital_allowance: number;
  capital_purchases: number;
  drawings: number;
}) {
  const net_profit =
    input.business_income - input.business_expenses - input.capital_allowance;
  const cash =
    input.opening_cash +
    input.business_income -
    input.business_expenses -
    input.capital_purchases -
    input.drawings;
  const assets = input.opening_assets + input.capital_purchases;
  const closing_capital = input.opening_capital + net_profit - input.drawings;
  const left = cash + input.closing_receivables + assets;
  const right = input.closing_payables + closing_capital;
  return {
    profit_and_loss: {
      business_income: input.business_income,
      business_expenses: input.business_expenses,
      capital_allowance: input.capital_allowance,
      net_profit,
    },
    balance_sheet: {
      cash,
      receivables: input.closing_receivables,
      assets,
      payables: input.closing_payables,
      capital: closing_capital,
      difference: left - right,
      balanced: left === right,
    },
    capital_account: {
      opening_capital: input.opening_capital,
      net_profit,
      drawings: input.drawings,
      closing_capital,
    },
  };
}
```

`packages/tax/src/fieldMap.ts` returns rows in this order: `employment_income`, `business_profit`, `other_income`, `aggregate_income`, `donations_allowed`, `relief_total`, `chargeable_income`, `tax_charged`, `rebate`, `zakat`, `pcb`, `tax_payable`, `tax_refund`.

`packages/tax/src/readiness.ts`:

```ts
export function packReadiness(input: {
  tin: string;
  full_name: string;
  resident: boolean;
  form: "BE" | "B";
  has_employment: boolean;
  ea_gross: number | null;
  ea_pcb: number | null;
  business_income_lines: number;
  zero_business_confirmed: boolean;
  unclassified_files: number;
  missing_receipts: number;
  balance_difference: number;
}) {
  const missing: string[] = [];
  const warnings: string[] = [];
  if (!input.full_name) missing.push("Full name");
  if (!input.tin) missing.push("TIN");
  if (!input.resident) missing.push("Resident status");
  if (input.has_employment && (input.ea_gross == null || input.ea_pcb == null)) {
    missing.push("EA gross and PCB");
  }
  if (
    input.form === "B" &&
    input.business_income_lines === 0 &&
    !input.zero_business_confirmed
  ) {
    missing.push("Business income or zero-business confirmation");
  }
  if (input.unclassified_files > 0) missing.push("Unclassified vault files");
  if (input.missing_receipts > 0) warnings.push("Ledger lines missing receipts");
  if (input.form === "B" && input.balance_difference !== 0) {
    warnings.push("Balance sheet does not balance");
  }
  return { ready: missing.length === 0, missing, warnings };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @easy-invoice/tax test`  
Expected: PASS.

---

### Task 5: Local tax snapshot keys

**Files:**
- Modify: `apps/web/src/lib/localDataTypes.ts`
- Modify: `apps/web/src/lib/localDataTypes.test.ts`
- Modify: `apps/web/vite-plugin-local-data.ts`

**Interfaces:**
- Consumes: existing snapshot helpers
- Produces: snapshot fields `taxProfile`, `taxYears`, `taxLedger`, `taxVault`, `taxBooks`

- [ ] **Step 1: Write the failing test**

Add to `localDataTypes.test.ts`:

```ts
it("loads an older snapshot without tax keys as empty tax data", () => {
  const snap = emptySnapshot();
  expect(snap.taxProfile).toBeNull();
  expect(snap.taxYears).toEqual([]);
  expect(snap.taxLedger).toEqual([]);
  expect(snap.taxVault).toEqual([]);
  expect(snap.taxBooks).toEqual([]);
});

it("is not empty when a tax profile exists", () => {
  const snap = emptySnapshot();
  snap.taxProfile = { full_name: "Amina" };
  expect(isSnapshotEmpty(snap)).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @easy-invoice/web test`  
Expected: FAIL, `taxProfile` undefined.

- [ ] **Step 3: Extend snapshot, browser keys, and Vite JSON files**

Add the five tax fields to `LocalDataSnapshot`, `emptySnapshot`, `isSnapshotEmpty`, `isValidSnapshot`, `BROWSER_KEYS`, `snapshotFromBrowserStorage`, `applySnapshotToBrowserStorage`, and `normalizeSnapshot`.

In `vite-plugin-local-data.ts` add:

```
taxProfile: "tax-profile.json"
taxYears: "tax-years.json"
taxLedger: "tax-ledger.json"
taxVault: "tax-vault.json"
taxBooks: "tax-books.json"
```

Read and write them with the existing atomic JSON helpers. `tax-profile.json` stores `null` or an object.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @easy-invoice/web test`  
Expected: PASS.

---

### Task 6: Upload API and vault file helpers

**Files:**
- Modify: `apps/web/vite-plugin-local-data.ts`
- Create: `apps/web/src/lib/taxUploads.ts`
- Create: `apps/web/src/lib/taxUploads.test.ts`

**Interfaces:**
- Produces: `assertUploadAllowed(file: { name: string; type: string; size: number }): void`, `POST /api/tax-uploads`, `GET /api/tax-uploads/:id`, `DELETE /api/tax-uploads/:id`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { assertUploadAllowed } from "./taxUploads";

describe("assertUploadAllowed", () => {
  it("accepts a pdf under 10 MB", () => {
    expect(() =>
      assertUploadAllowed({ name: "ea.pdf", type: "application/pdf", size: 1200 }),
    ).not.toThrow();
  });

  it("rejects empty files", () => {
    expect(() =>
      assertUploadAllowed({ name: "ea.pdf", type: "application/pdf", size: 0 }),
    ).toThrow(/empty/i);
  });

  it("rejects unsupported types", () => {
    expect(() =>
      assertUploadAllowed({ name: "notes.txt", type: "text/plain", size: 12 }),
    ).toThrow(/PDF, JPG, PNG, or WEBP/i);
  });

  it("rejects files over 10 MB", () => {
    expect(() =>
      assertUploadAllowed({
        name: "scan.pdf",
        type: "application/pdf",
        size: 10 * 1024 * 1024 + 1,
      }),
    ).toThrow(/10 MB/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @easy-invoice/web test`  
Expected: FAIL.

- [ ] **Step 3: Implement helper and Vite endpoints**

Allowed MIME types: `application/pdf`, `image/jpeg`, `image/png`, `image/webp`.

`POST /api/tax-uploads` accepts multipart or raw body plus headers `x-file-name`, `x-ya`, `x-category`. Store at `data/tax-uploads/{ya}/{category}/{id}-{safeFilename}`. Return `{ id, relativePath }`. Unclassified uploads use category `supporting` on disk until classified, then move the file.

If the file API is missing, `taxUploads.ts` throws `Uploads need pnpm dev local files or cloud storage`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @easy-invoice/web test`  
Expected: PASS.

---

### Task 7: Tax storage and invoice import rules

**Files:**
- Create: `apps/web/src/lib/taxStorage.ts`
- Create: `apps/web/src/lib/taxImport.ts`
- Create: `apps/web/src/lib/taxImport.test.ts`

**Interfaces:**
- Consumes: snapshot keys from Task 5, `DbDocument`
- Produces: `loadTaxState`, `saveTaxProfile`, `saveTaxYear`, `saveLedgerLine`, `importDocumentAsBusinessIncome`, `canImportDocument`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { canImportDocument, importAmount } from "./taxImport";

describe("tax import", () => {
  it("imports invoice grand_total", () => {
    expect(
      importAmount({
        kind: "invoice",
        grand_total: 1500,
        amount_paid: null,
      }),
    ).toBe(1500);
  });

  it("imports receipt amount_paid when present", () => {
    expect(
      importAmount({
        kind: "receipt",
        grand_total: 1500,
        amount_paid: 1200,
      }),
    ).toBe(1200);
  });

  it("blocks proforma", () => {
    expect(
      canImportDocument({ kind: "proforma", id: "p1" }, []),
    ).toEqual({ ok: false, reason: "Proforma invoices cannot be imported" });
  });

  it("blocks duplicate import", () => {
    expect(
      canImportDocument({ kind: "invoice", id: "inv-1" }, [
        { source_document_id: "inv-1", id: "line-9" },
      ]),
    ).toEqual({
      ok: false,
      reason: "Already imported",
      existingLineId: "line-9",
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @easy-invoice/web test`  
Expected: FAIL.

- [ ] **Step 3: Implement import helpers and storage**

`taxStorage.ts` reads and writes the five tax browser keys and calls `schedulePersist()`. Cloud mode uses the Task 11 tables when Supabase is configured; until Task 11 lands, local helpers are enough for UI work.

Imported ledger line:

```ts
{
  kind: "business_income",
  tax_treatment: "taxable",
  source: "invoice_import",
  source_document_id: doc.id,
  amount: importAmount(doc),
  description: `${doc.kind} ${doc.number}`,
  date: doc.issue_date,
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @easy-invoice/web test`  
Expected: PASS.

---

### Task 8: Wizard and taxpayer profile

**Files:**
- Create: `apps/web/src/pages/TaxWizardPage.tsx`
- Create: `apps/web/src/lib/taxProfileDefaults.ts`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/pages/SettingsPage.tsx`

**Interfaces:**
- Consumes: `resolveTaxForm`, tax storage
- Produces: route `/tax/wizard`

- [ ] **Step 1: Add the route and a failing render check**

Add `<Route path="/tax/wizard" element={<TaxWizardPage />} />`.

Create `TaxWizardPage` that renders `Tax wizard` so the route is visible. Then replace it with the real wizard in Step 2.

- [ ] **Step 2: Implement the seven wizard steps from the spec**

Steps:

1. YA `2026` and residency checkbox. Non-resident cannot continue. Copy: `This version supports resident individuals only.`
2. Income source checkboxes. Show `Form BE` or `Form B` from `resolveTaxForm`.
3. EA gross, PCB, employee EPF, SOCSO. Required when `has_employment`.
4. Form B only: business income/expense entry links, opening books, `zero_business_confirmed`.
5. Other income and `dividend_from_resident_companies`.
6. Relief spend, donations, zakat. Profile-driven reliefs come from dependents.
7. Gap list from `packReadiness`.

Save writes profile and YA file through `taxStorage`. Settings page gets a link: `Taxpayer profile`.

- [ ] **Step 3: Verify in the browser**

Run: `pnpm dev`  
Open `http://localhost:5173/tax/wizard`. Complete employment-only answers and confirm the page shows Form BE. Tick business and confirm Form B.

---

### Task 9: Vault page

**Files:**
- Create: `apps/web/src/pages/TaxVaultPage.tsx`
- Modify: `apps/web/src/App.tsx`

**Interfaces:**
- Consumes: `assertUploadAllowed`, upload API, tax storage
- Produces: route `/tax/vault`

- [ ] **Step 1: Add route `/tax/vault`**

- [ ] **Step 2: Implement upload and classification**

UI:

- File input
- After upload, classification form: date, amount, description, category
- Relief type select when category is `tax-relief`
- Amount optional for `supporting`
- List files for YA 2026 grouped by category
- Unclassified files shown first
- If file API is unavailable, show: `Uploads need pnpm dev local files or cloud storage.`

Classifying a non-supporting file creates or updates one ledger line with `source: "upload"` and `vault_file_id`.

- [ ] **Step 3: Verify in the browser**

Upload a PDF receipt, classify it as lifestyle relief RM200, confirm it appears under tax relief and on the ledger.

---

### Task 10: Ledger page and invoice import

**Files:**
- Create: `apps/web/src/pages/TaxLedgerPage.tsx`
- Modify: `apps/web/src/App.tsx`

**Interfaces:**
- Consumes: `canImportDocument`, `importAmount`, document list helpers
- Produces: route `/tax/ledger`

- [ ] **Step 1: Add route `/tax/ledger`**

- [ ] **Step 2: Implement ledger list, manual line form, and import panel**

Manual line fields: date, description, amount, kind.

Import panel lists saved invoices and receipts not yet imported. Proformas hidden. Duplicate import shows `Already imported` and a link to the existing line.

Self-billed invoices are not listed for income import.

- [ ] **Step 3: Verify in the browser**

Create or use a saved invoice, import it, confirm a business income line. Import again and confirm it is blocked.

---

### Task 11: Dashboard homepage and navigation

**Files:**
- Create: `apps/web/src/pages/TaxDashboardPage.tsx`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/components/Layout.tsx`
- Modify: `apps/web/src/pages/LandingPage.tsx` (keep file; homepage route no longer uses it)

**Interfaces:**
- Consumes: `computeTax`, `computeReliefs`, `packReadiness`, tax storage
- Produces: `/` dashboard

- [ ] **Step 1: Point `/` at `TaxDashboardPage`**

Keep `LandingPage.tsx` unused or link invoice creation from Documents. Do not delete invoice routes.

- [ ] **Step 2: Render dashboard figures**

Show:

- Total income split into employment, business, other
- Total business expenses
- Taxable income
- Exempt / non-taxable
- Personal / non-claimable
- Relief claimed vs cap, with remaining room
- Chargeable income
- Tax payable or refund
- Status `draft` | `in_progress` | `pack_ready`
- Shortcuts to wizard, vault, ledger, statements, pack
- Gap list

If no profile: button `Start tax wizard` linking to `/tax/wizard`.

Relief prompts use this copy pattern: `Lifestyle: RM800 remaining of RM2,500. Keep receipts for books, devices, internet, or self-improvement courses.`

- [ ] **Step 3: Update nav**

Home, Tax (`/tax/wizard`), Vault, Ledger, Documents, Self-billed, Settings. Show Statements only when current YA form is `B`.

- [ ] **Step 4: Verify in the browser**

Open `/`. With no profile, start the wizard. After employment figures, confirm dashboard income and RM9,000 individual relief.

---

### Task 12: Form B statements

**Files:**
- Create: `apps/web/src/pages/TaxStatementsPage.tsx`
- Create: `packages/pdf/src/templates/TaxStatements.tsx`
- Modify: `packages/pdf/src/index.ts`
- Modify: `apps/web/src/App.tsx`

**Interfaces:**
- Consumes: `buildStatements`
- Produces: route `/tax/statements`, `TaxStatementsPdf`

- [ ] **Step 1: Add route and page**

If form is BE, show `Statements apply to Form B only.` and a link home.

If form is B, show P&L, balance sheet, capital account from `buildStatements`. If not balanced, show the difference.

- [ ] **Step 2: Add PDF download**

`Download statements PDF` uses `@react-pdf/renderer`.

- [ ] **Step 3: Verify in the browser**

On a Form B file, enter books and business lines, open `/tax/statements`, confirm net profit and that the sheet balances for the Task 4 fixture numbers.

---

### Task 13: MyTax pack

**Files:**
- Create: `apps/web/src/pages/TaxPackPage.tsx`
- Create: `packages/pdf/src/templates/TaxPack.tsx`
- Modify: `packages/pdf/src/index.ts`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/lib/downloadPdf.ts`

**Interfaces:**
- Consumes: `computeTax`, `buildFieldMap`, `packReadiness`, `buildStatements`
- Produces: route `/tax/pack`

- [ ] **Step 1: Add pack page**

Checklist from `packReadiness`. Generate enabled when `ready` is true. Warnings listed separately.

Downloads:

1. Tax computation PDF  
2. Relief schedule PDF  
3. Field map PDF  
4. Statements PDF when Form B  
5. Evidence index PDF  

Copy on the page: `Log in to MyTax, open e-Filing, and enter the mapped figures. This app does not submit the return.`

Evidence index numbers files and marks ledger lines with missing evidence. Cover sheet includes: `Keep this file for 7 years.`

- [ ] **Step 2: Verify in the browser**

Complete a Form BE profile with EA figures. Open `/tax/pack`, download the field map, confirm employment income, RM9,000 relief, chargeable income, and PCB match the dashboard.

---

### Task 14: Cloud tables and storage

**Files:**
- Create: `supabase/migrations/20261222120000_tax_module.sql`
- Modify: `apps/web/src/lib/taxStorage.ts`
- Modify: `apps/web/src/lib/taxUploads.ts`

**Interfaces:**
- Consumes: organisation id from `useOrganization`
- Produces: cloud persistence for profile, years, ledger, vault metadata, books, and files

- [ ] **Step 1: Write the migration**

Create tables `tax_profiles`, `tax_years`, `tax_ledger_lines`, `tax_vault_files`, `tax_books`, each with `organization_id` and RLS policies matching `documents`.

Enable a private bucket `tax-uploads`. Path: `{organization_id}/{YA}/{category}/{id}-{filename}`.

- [ ] **Step 2: Switch storage helpers to Supabase when configured**

Local mode keeps browser keys and the Vite API. Cloud mode reads and writes the new tables and Storage.

- [ ] **Step 3: Apply migration in a configured project**

Run: `npx supabase db push`  
Expected: migration applied with no error.

---

### Task 15: README and regression

**Files:**
- Modify: `README.md`
- Modify: `package.json` if a tax test script is useful

- [ ] **Step 1: Document the tax module**

Add homepage dashboard, wizard, vault folder, Form BE/B routing, MyTax pack, and 7-year retention note.

- [ ] **Step 2: Run the full test suite**

Run: `pnpm test`  
Expected: PASS, including existing shared tests and new tax tests.

- [ ] **Step 3: Browser regression**

Confirm `/documents`, `/documents/new/invoice`, and `/self-billed` still work. Confirm `/` is the tax dashboard.

---

## Spec coverage

| Spec section | Tasks |
|--------------|-------|
| Form routing | 1, 8 |
| Reliefs and computation | 2, 3 |
| Statements, field map, readiness | 4, 12, 13 |
| Local snapshot and uploads | 5, 6 |
| Ledger and invoice import | 7, 10 |
| Wizard | 8 |
| Vault | 9 |
| Dashboard homepage | 11 |
| MyTax pack | 13 |
| Cloud storage | 14 |
| README and existing invoicing | 15 |
