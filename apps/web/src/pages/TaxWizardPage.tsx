import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  buildStatements,
  computeReliefs,
  computeTax,
  packReadiness,
  resolveTaxForm,
  YA2026_DONATION_LIMIT_RATE,
  YA2026_RELIEF_CAPS,
} from "@easy-invoice/tax";
import {
  WizardChoice,
  WizardField,
  WizardHelp,
  WizardSkipCard,
  WizardStepper,
  wizardInputClass,
} from "@/components/tax/TaxWizardUi";
import { formatRm } from "@/lib/taxDashboard";
import {
  DEFAULT_YA,
  ageOnYaEnd,
  buildWizardReliefLine,
  combinedReliefSpend,
  dependentsMissingDateOfBirth,
  emptyDependent,
  emptyTaxBooks,
  emptyTaxProfile,
  emptyTaxYear,
  parseAmount,
  parseOptionalAmount,
  RELIEF_SPEND_FIELDS,
  reliefEligibilityFromYear,
  toReliefProfile,
  wizardReliefLineId,
  wizardReliefSpendFromLedger,
  yaHasIncomeSource,
  yaReadyForComputation,
} from "@/lib/taxProfileDefaults";
import {
  deleteLedgerLine,
  loadTaxState,
  saveLedgerLine,
  saveTaxBooks,
  saveTaxProfile,
  saveTaxYear,
  type TaxBooks,
  type TaxDependentRecord,
  type TaxProfile,
  type TaxYearFile,
} from "@/lib/taxStorage";
import {
  RELIEF_FIELD_HINTS,
  RELIEF_GUIDE_GROUPS,
  WIZARD_INTRO_KEY,
  WIZARD_STEPS,
  formExplanation,
  friendlyGapLabel,
  isWizardStepId,
  reliefFieldCap,
  reliefFieldLabel,
  targetForGap,
  type WizardStepId,
} from "@/lib/taxWizardGuide";

type WizardDraft = {
  profile: TaxProfile;
  year: TaxYearFile;
  books: TaxBooks;
  otherIncomeExcludingRental: number;
  reliefSpend: Record<string, number>;
};

function moneyValue(value: number | null | undefined): string {
  return value == null ? "" : String(value);
}

function loadDraft(): WizardDraft {
  const state = loadTaxState();
  const year =
    state.years.find((item) => item.ya === DEFAULT_YA) ?? emptyTaxYear();
  const rental = year.rental_income ?? 0;
  const books =
    state.books.find((item) => item.ya === DEFAULT_YA) ?? emptyTaxBooks();
  const reliefSpend = wizardReliefSpendFromLedger(state.ledger, DEFAULT_YA);
  if (reliefSpend.epf == null && year.ea_epf_employee != null) {
    reliefSpend.epf = year.ea_epf_employee;
  }
  if (reliefSpend.socso_eis == null && year.ea_socso != null) {
    reliefSpend.socso_eis = year.ea_socso;
  }
  return {
    profile: state.profile ?? emptyTaxProfile(),
    year: { ...emptyTaxYear(), ...year, rental_income: rental },
    books,
    otherIncomeExcludingRental: Math.max(year.other_income - rental, 0),
    reliefSpend,
  };
}

function yearFromDraft(draft: WizardDraft): TaxYearFile {
  const rental = draft.year.rental_income ?? 0;
  const other = draft.otherIncomeExcludingRental + rental;
  const form = resolveTaxForm({
    has_employment: draft.year.has_employment,
    has_business: draft.year.has_business,
    has_other_income: draft.year.has_other_income || other > 0 || rental > 0,
  });
  return {
    ...draft.year,
    ya: DEFAULT_YA,
    form,
    rental_income: rental,
    other_income: other,
    has_other_income:
      draft.year.has_other_income || other > 0 || (draft.year.dividend_from_resident_companies ?? 0) > 0,
  };
}

function introDismissed(): boolean {
  try {
    return localStorage.getItem(WIZARD_INTRO_KEY) === "1";
  } catch {
    return false;
  }
}

export function TaxWizardPage() {
  const [step, setStep] = useState<WizardStepId>(1);
  const [draft, setDraft] = useState<WizardDraft>(loadDraft);
  const [saving, setSaving] = useState(false);
  const [showIntro, setShowIntro] = useState(() => !introDismissed());

  useEffect(() => {
    setDraft(loadDraft());
  }, []);

  const year = yearFromDraft(draft);
  const formLabel = year.form === "B" ? "Form B" : "Form BE";
  const state = loadTaxState();
  const currentGuide = WIZARD_STEPS[step - 1];

  const businessIncome = state.ledger
    .filter((line) => line.ya === DEFAULT_YA && line.kind === "business_income")
    .reduce((sum, line) => sum + line.amount, 0);
  const businessExpenses = state.ledger
    .filter((line) => line.ya === DEFAULT_YA && line.kind === "business_expense")
    .reduce((sum, line) => sum + line.amount, 0);
  const capitalPurchases = state.ledger
    .filter((line) => line.ya === DEFAULT_YA && line.kind === "capital_purchase")
    .reduce((sum, line) => sum + line.amount, 0);
  const drawings = state.ledger
    .filter((line) => line.ya === DEFAULT_YA && line.kind === "drawing")
    .reduce((sum, line) => sum + line.amount, 0);
  const businessIncomeLines = state.ledger.filter(
    (line) => line.ya === DEFAULT_YA && line.kind === "business_income",
  ).length;
  const unclassifiedFiles = state.vault.filter(
    (file) => file.ya === DEFAULT_YA && !file.category,
  ).length;
  const missingReceipts = state.ledger.filter(
    (line) =>
      line.ya === DEFAULT_YA &&
      (line.kind === "relief" ||
        line.kind === "business_income" ||
        line.kind === "business_expense") &&
      !line.vault_file_id,
  ).length;

  const spend = useMemo(() => {
    const next = { ...draft.reliefSpend };
    if (year.ea_epf_employee != null) {
      next.epf = Math.max(next.epf ?? 0, year.ea_epf_employee);
    }
    if (year.ea_socso != null) {
      next.socso_eis = Math.max(next.socso_eis ?? 0, year.ea_socso);
    }
    return next;
  }, [draft.reliefSpend, year.ea_epf_employee, year.ea_socso]);

  const computationSpend = useMemo(
    () => combinedReliefSpend(spend, state.ledger, DEFAULT_YA),
    [spend, state.ledger],
  );

  const reliefs = computeReliefs({
    profile: toReliefProfile(draft.profile, DEFAULT_YA),
    spend: computationSpend,
    eligibility: reliefEligibilityFromYear(year),
  });

  const computationReady = yaReadyForComputation(year, businessIncomeLines);

  const computation = computationReady
    ? computeTax({
        sources: {
          has_employment: year.has_employment,
          has_business: year.has_business,
          has_other_income: year.has_other_income,
        },
        employment_income: year.ea_gross ?? 0,
        business_income: year.form === "B" ? businessIncome : 0,
        business_expenses: year.form === "B" ? businessExpenses : 0,
        capital_allowance: year.form === "B" ? year.capital_allowance : 0,
        other_income: year.other_income,
        dividend_from_resident_companies: year.dividend_from_resident_companies,
        donations: year.approved_donations,
        zakat_fitrah: year.zakat_fitrah,
        pcb: year.ea_pcb ?? 0,
        relief: {
          profile: toReliefProfile(draft.profile, DEFAULT_YA),
          spend: computationSpend,
          eligibility: reliefEligibilityFromYear(year),
        },
      })
    : null;

  const statements =
    year.form === "B"
      ? buildStatements({
          opening_cash: draft.books.opening_cash,
          opening_receivables: draft.books.opening_receivables,
          opening_payables: draft.books.opening_payables,
          opening_assets: draft.books.opening_assets,
          opening_capital: draft.books.opening_capital,
          closing_receivables: draft.books.closing_receivables,
          closing_payables: draft.books.closing_payables,
          business_income: businessIncome,
          business_expenses: businessExpenses,
          capital_allowance: year.capital_allowance,
          capital_purchases: capitalPurchases,
          drawings,
        })
      : null;

  const unusedReliefRoom = Object.values(reliefs.remaining).reduce(
    (sum, amount) => sum + amount,
    0,
  );
  const donationExcess = computation
    ? Math.max(year.approved_donations - computation.donations_allowed, 0)
    : Math.max(
        year.approved_donations -
          (year.ea_gross ?? 0) * YA2026_DONATION_LIMIT_RATE,
        0,
      );

  const readiness = packReadiness({
    tin: draft.profile.tin,
    full_name: draft.profile.full_name,
    mykad_or_passport: draft.profile.mykad_or_passport,
    resident: draft.profile.resident,
    form: year.form,
    has_employment: year.has_employment,
    has_business: year.has_business,
    has_other_income: year.has_other_income,
    ea_gross: year.ea_gross,
    ea_pcb: year.ea_pcb,
    business_income_lines: businessIncomeLines,
    zero_business_confirmed: year.zero_business_confirmed,
    unclassified_files: unclassifiedFiles,
    missing_receipts: missingReceipts,
    balance_difference: statements?.balance_sheet.difference ?? 0,
    computation_completed: computation != null,
    unused_relief_room: unusedReliefRoom,
    donation_excess: donationExcess,
    dependents_missing_dob: dependentsMissingDateOfBirth(
      draft.profile.dependents,
      DEFAULT_YA,
    ).length,
    breastfeeding_spend: computationSpend.breastfeeding ?? 0,
    breastfeeding_eligible: reliefEligibilityFromYear(year).breastfeeding,
    childcare_spend: computationSpend.childcare ?? 0,
    childcare_eligible: reliefEligibilityFromYear(year).childcare,
    housing_loan_spend: computationSpend.housing_loan_interest ?? 0,
    housing_loan_eligible: reliefEligibilityFromYear(year).housing_loan_interest,
  });

  const setProfile = (patch: Partial<TaxProfile>) => {
    setDraft((current) => ({
      ...current,
      profile: { ...current.profile, ...patch },
    }));
  };

  const setYear = (patch: Partial<TaxYearFile>) => {
    setDraft((current) => ({
      ...current,
      year: { ...current.year, ...patch },
    }));
  };

  const setBooks = (patch: Partial<TaxBooks>) => {
    setDraft((current) => ({
      ...current,
      books: { ...current.books, ...patch },
    }));
  };

  const persist = async (status: TaxYearFile["status"]) => {
    const nextYear = {
      ...yearFromDraft(draft),
      status,
    };
    await saveTaxProfile({
      ...draft.profile,
      assessment_type: "separate",
    });
    await saveTaxYear(nextYear);
    if (nextYear.form === "B") {
      await saveTaxBooks({ ...draft.books, ya: DEFAULT_YA });
    }
    const ledger = loadTaxState().ledger;
    for (const field of RELIEF_SPEND_FIELDS) {
      const amount = spend[field.key] ?? 0;
      const id = wizardReliefLineId(DEFAULT_YA, field.key);
      if (amount > 0) {
        await saveLedgerLine(
          buildWizardReliefLine({
            ya: DEFAULT_YA,
            reliefType: field.key,
            label: field.label,
            amount,
            existing: ledger.find((line) => line.id === id) ?? null,
          }),
        );
      } else {
        await deleteLedgerLine(id);
      }
    }
    setDraft((current) => ({ ...current, year: nextYear }));
  };

  const missingDependentDob = dependentsMissingDateOfBirth(
    draft.profile.dependents,
    DEFAULT_YA,
  );

  const handleSave = async (
    status: TaxYearFile["status"] = "in_progress",
    quiet = false,
  ) => {
    if (missingDependentDob.length > 0) {
      if (!quiet) toast.error("Each dependent needs a valid date of birth");
      return false;
    }
    setSaving(true);
    try {
      await persist(readiness.ready && status !== "draft" ? "pack_ready" : status);
      if (!quiet) toast.success("Taxpayer profile saved");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const canContinue = step !== 1 || draft.profile.resident;

  const goToStep = (target: number) => {
    if (!isWizardStepId(target) || target === step) return;
    setStep(target);
    void handleSave("in_progress", true);
  };

  const goNext = async () => {
    if (!canContinue) return;
    if (step === 3 && year.has_employment) {
      if (year.ea_gross == null || year.ea_pcb == null) {
        toast.error("Copy gross pay and PCB from Form EA before continuing");
        return;
      }
    }
    if (step === 6 && missingDependentDob.length > 0) {
      toast.error("Each dependent needs a valid date of birth");
      return;
    }
    if (!(await handleSave("in_progress"))) return;
    setStep((current) => {
      let next = current + 1;
      if (next === 4 && year.form !== "B") next = 5;
      return (Math.min(next, 7) as WizardStepId);
    });
  };

  const goBack = () => {
    setStep((current) => {
      let prev = current - 1;
      if (prev === 4 && year.form !== "B") prev = 3;
      return (Math.max(prev, 1) as WizardStepId);
    });
  };

  const updateDependent = (
    index: number,
    patch: Partial<TaxDependentRecord>,
  ) => {
    setDraft((current) => ({
      ...current,
      profile: {
        ...current.profile,
        dependents: current.profile.dependents.map((dependent, i) =>
          i === index ? { ...dependent, ...patch } : dependent,
        ),
      },
    }));
  };

  const dismissIntro = () => {
    setShowIntro(false);
    try {
      localStorage.setItem(WIZARD_INTRO_KEY, "1");
    } catch {
      /* ignore quota or private-mode errors */
    }
  };

  const skipped: Partial<Record<WizardStepId, boolean>> = {
    3: !year.has_employment,
    4: year.form !== "B",
    5: !year.has_other_income,
  };

  const completed: Record<WizardStepId, boolean> = {
    1: Boolean(
      draft.profile.resident &&
        draft.profile.full_name.trim() &&
        draft.profile.mykad_or_passport.trim() &&
        draft.profile.tin.trim(),
    ),
    2: yaHasIncomeSource(year),
    3:
      !year.has_employment ||
      (year.ea_gross != null && year.ea_pcb != null),
    4:
      year.form !== "B" ||
      businessIncomeLines > 0 ||
      year.zero_business_confirmed,
    5:
      !year.has_other_income ||
      (year.rental_income ?? 0) > 0 ||
      draft.otherIncomeExcludingRental > 0 ||
      year.dividend_from_resident_companies > 0,
    6: missingDependentDob.length === 0,
    7: readiness.ready,
  };

  const nextStepLabel =
    step === 3 && year.form !== "B"
      ? WIZARD_STEPS[4].shortLabel
      : step < 7
        ? WIZARD_STEPS[step].shortLabel
        : null;

  const otherIncomeTotal =
    (year.rental_income ?? 0) +
    draft.otherIncomeExcludingRental +
    year.dividend_from_resident_companies;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">
          YA {DEFAULT_YA} filing guide
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Prepare your tax return, step by step
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">
          This guide is for first-time filers. Answer in plain language, click any
          step from 1 to 7, and come back later. The app prepares your figures.
          You still log in to MyTax and submit the return yourself.
        </p>
      </div>

      {showIntro ? (
        <div className="mb-6 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                New to tax? Start here
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Year of Assessment {DEFAULT_YA} covers income from 1 January to 31
                December {DEFAULT_YA}. You usually file it in {DEFAULT_YA + 1}.
                Keep receipts for 7 years.
              </p>
            </div>
            <button
              type="button"
              onClick={dismissIntro}
              className="text-sm font-medium text-slate-500 hover:text-slate-700"
            >
              Hide this intro
            </button>
          </div>
          <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["First", "Gather papers", "MyKad, TIN, Form EA, receipts, and bank details."],
              ["Then", "Answer the 7 steps", "Click a step number any time. You do not have to go in order."],
              ["Next", "Keep evidence", "Upload receipts in Vault and business lines in Ledger."],
              ["Last", "Copy into MyTax", "Download the pack, then enter the mapped figures on e-Filing."],
            ].map(([label, title, body]) => (
              <li key={label} className="rounded-xl bg-slate-50 px-3 py-3">
                <p className="text-xs font-bold text-brand">{label}</p>
                <p className="mt-1 text-sm font-semibold text-slate-800">{title}</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Step {step} of 7 · {currentGuide.title}
        </p>
        <p className="text-sm font-medium text-slate-700">
          This year uses {formLabel}
        </p>
      </div>

      <div className="mb-6">
        <WizardStepper
          step={step}
          completed={completed}
          skipped={skipped}
          onSelect={goToStep}
        />
        <p className="mt-2 text-xs text-slate-500">
          Click a step to jump there. Continue still walks you through in order.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {currentGuide.title}
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              {currentGuide.summary}
            </p>
          </div>

          <WizardHelp title="Why this step matters">{currentGuide.why}</WizardHelp>

          {step === 1 && (
            <>
              <WizardField
                label="Year of assessment"
                hint={`YA ${DEFAULT_YA} means income earned in calendar year ${DEFAULT_YA}. This version is set to that year.`}
              >
                <select className={wizardInputClass} value={DEFAULT_YA} disabled>
                  <option value={DEFAULT_YA}>{DEFAULT_YA}</option>
                </select>
              </WizardField>
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={draft.profile.resident}
                  onChange={(e) => setProfile({ resident: e.target.checked })}
                />
                <span>
                  <span className="font-medium">I am a resident individual</span>
                  <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                    In general, you are resident if you were in Malaysia for 182
                    days or more in the year. This version supports residents only.
                  </span>
                </span>
              </label>
              {!draft.profile.resident && (
                <p className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                  Tick resident status to continue. Non-resident filing is not
                  supported in this version.
                </p>
              )}
              <WizardField
                label="Full name"
                hint="Use the name on your MyKad or passport."
              >
                <input
                  className={wizardInputClass}
                  value={draft.profile.full_name}
                  onChange={(e) => setProfile({ full_name: e.target.value })}
                />
              </WizardField>
              <WizardField
                label="MyKad or passport"
                hint="MyKad is 12 digits, with no dashes. Example: 900101145678."
              >
                <input
                  className={wizardInputClass}
                  value={draft.profile.mykad_or_passport}
                  onChange={(e) =>
                    setProfile({ mykad_or_passport: e.target.value })
                  }
                />
              </WizardField>
              <WizardField
                label="TIN"
                hint="Tax Identification Number. Find it on MyTax, Form EA, or a previous tax return. It often starts with IG or OG."
              >
                <input
                  className={wizardInputClass}
                  value={draft.profile.tin}
                  onChange={(e) => setProfile({ tin: e.target.value })}
                />
              </WizardField>
              <WizardField
                label="Marital status"
                hint="This affects spouse relief. Married people with a spouse who has no income may claim extra relief."
              >
                <select
                  className={wizardInputClass}
                  value={draft.profile.marital_status}
                  onChange={(e) =>
                    setProfile({
                      marital_status: e.target.value as TaxProfile["marital_status"],
                    })
                  }
                >
                  <option value="single">Single</option>
                  <option value="married">Married</option>
                  <option value="divorced">Divorced</option>
                  <option value="widowed">Widowed</option>
                </select>
              </WizardField>
              {draft.profile.marital_status === "married" && (
                <>
                  <WizardField label="Spouse name" optional>
                    <input
                      className={wizardInputClass}
                      value={draft.profile.spouse_name}
                      onChange={(e) => setProfile({ spouse_name: e.target.value })}
                    />
                  </WizardField>
                  <WizardField
                    label="Spouse TIN"
                    hint="Needed if you later compare separate assessments. Leave blank if you do not have it yet."
                    optional
                  >
                    <input
                      className={wizardInputClass}
                      value={draft.profile.spouse_tin}
                      onChange={(e) => setProfile({ spouse_tin: e.target.value })}
                    />
                  </WizardField>
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={draft.profile.spouse_has_income}
                      onChange={(e) =>
                        setProfile({ spouse_has_income: e.target.checked })
                      }
                    />
                    <span>
                      Spouse has income
                      <span className="mt-0.5 block text-xs text-slate-500">
                        If your spouse has no income, you may claim spouse relief.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={draft.profile.spouse_disabled}
                      onChange={(e) =>
                        setProfile({ spouse_disabled: e.target.checked })
                      }
                    />
                    Spouse is a disabled person
                  </label>
                </>
              )}
              <WizardField
                label="Alimony paid (MYR)"
                hint="Only if you paid alimony to a former spouse this year. Leave 0 if this does not apply."
                optional
              >
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className={wizardInputClass}
                  value={draft.profile.alimony_paid}
                  onChange={(e) =>
                    setProfile({ alimony_paid: parseAmount(e.target.value) })
                  }
                />
              </WizardField>
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={draft.profile.disabled_self}
                  onChange={(e) => setProfile({ disabled_self: e.target.checked })}
                />
                <span>
                  I am a disabled individual
                  <span className="mt-0.5 block text-xs text-slate-500">
                    Tick this only if you qualify for disabled-person relief.
                  </span>
                </span>
              </label>
              <div className="grid sm:grid-cols-2 gap-4">
                <WizardField
                  label="Bank name"
                  hint="Used if LHDN refunds tax to you."
                  optional
                >
                  <input
                    className={wizardInputClass}
                    value={draft.profile.bank_name}
                    onChange={(e) => setProfile({ bank_name: e.target.value })}
                  />
                </WizardField>
                <WizardField label="Bank account" optional>
                  <input
                    className={wizardInputClass}
                    value={draft.profile.bank_account}
                    onChange={(e) => setProfile({ bank_account: e.target.value })}
                  />
                </WizardField>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <p className="text-sm text-slate-600">
                Tick every source that applies. You can change this later.
              </p>
              <div className="space-y-3">
                <WizardChoice
                  selected={draft.year.has_employment}
                  title="I had a job"
                  description="Salary, wages, or employment income from an employer."
                  example="You received Form EA or EC, and tax may already have been deducted as PCB."
                  onToggle={() =>
                    setYear({ has_employment: !draft.year.has_employment })
                  }
                />
                <WizardChoice
                  selected={draft.year.has_business}
                  title="I ran a business or freelance work"
                  description="Sole proprietor, side hustle, commissions, or self-employed income."
                  example="This switches the year to Form B, even if you also had a salary."
                  onToggle={() =>
                    setYear({ has_business: !draft.year.has_business })
                  }
                />
                <WizardChoice
                  selected={draft.year.has_other_income}
                  title="I had other income"
                  description="Rent, interest, royalties, or dividends."
                  example="If you only had a salary, leave this unticked."
                  onToggle={() =>
                    setYear({ has_other_income: !draft.year.has_other_income })
                  }
                />
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <p className="text-sm font-semibold text-slate-800">
                  Your form: {formLabel}
                </p>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  {formExplanation(year.form)}
                </p>
              </div>
              {!yaHasIncomeSource(year) ? (
                <p className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                  Tick at least one income source so we know which figures to ask
                  for next.
                </p>
              ) : null}
            </>
          )}

          {step === 3 && (
            <>
              {!year.has_employment ? (
                <WizardSkipCard
                  title="No job selected"
                  body="You did not tick employment income, so you can skip this step. If you did have a salary, go back to step 2 and tick “I had a job”."
                  actionLabel="Go to step 2"
                  onAction={() => goToStep(2)}
                />
              ) : (
                <WizardHelp title="Where to find these numbers">
                  Open Form EA from your employer. Gross pay is usually in the
                  employment income section. PCB is the monthly tax deduction
                  total for the year. EPF and SOCSO are the employee amounts.
                </WizardHelp>
              )}
              <WizardField
                label="Gross salary from Form EA (MYR)"
                hint="Total employment income for the year, before tax. Required if you had a job."
              >
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className={wizardInputClass}
                  value={moneyValue(draft.year.ea_gross)}
                  onChange={(e) =>
                    setYear({ ea_gross: parseOptionalAmount(e.target.value) })
                  }
                />
              </WizardField>
              <WizardField
                label="PCB already deducted (MYR)"
                hint="PCB is tax your employer sent to LHDN from your salary. Enter the yearly total, not one month."
              >
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className={wizardInputClass}
                  value={moneyValue(draft.year.ea_pcb)}
                  onChange={(e) =>
                    setYear({ ea_pcb: parseOptionalAmount(e.target.value) })
                  }
                />
              </WizardField>
              <WizardField
                label="Your EPF contribution (MYR)"
                hint="Employee share only, not the employer share. This can also count as a relief."
                optional
              >
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className={wizardInputClass}
                  value={moneyValue(draft.year.ea_epf_employee)}
                  onChange={(e) => {
                    const amount = parseOptionalAmount(e.target.value);
                    setDraft((current) => ({
                      ...current,
                      year: { ...current.year, ea_epf_employee: amount },
                      reliefSpend: {
                        ...current.reliefSpend,
                        epf: amount ?? 0,
                      },
                    }));
                  }}
                />
              </WizardField>
              <WizardField
                label="SOCSO / EIS (MYR)"
                hint="Employee SOCSO and EIS contributions shown on Form EA."
                optional
              >
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className={wizardInputClass}
                  value={moneyValue(draft.year.ea_socso)}
                  onChange={(e) => {
                    const amount = parseOptionalAmount(e.target.value);
                    setDraft((current) => ({
                      ...current,
                      year: { ...current.year, ea_socso: amount },
                      reliefSpend: {
                        ...current.reliefSpend,
                        socso_eis: amount ?? 0,
                      },
                    }));
                  }}
                />
              </WizardField>
            </>
          )}

          {step === 4 && (
            <>
              {year.form !== "B" ? (
                <WizardSkipCard
                  title="No business income this year"
                  body="Form BE does not need business books. If you did earn business or freelance income, go back to step 2 and tick that option."
                  actionLabel="Go to step 2"
                  onAction={() => goToStep(2)}
                />
              ) : (
                <>
                  <WizardHelp title="What to do on this step">
                    Business sales and costs are entered on the ledger, not as one
                    total here. Upload invoices and receipts in the vault. If this
                    is your first year, you can leave opening books at 0.
                  </WizardHelp>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Link
                      to="/tax/ledger"
                      className="rounded-xl border border-slate-200 px-4 py-3 hover:bg-slate-50"
                    >
                      <p className="text-sm font-semibold text-brand">
                        Add business income
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Sales, invoices, and receipts you issued.
                      </p>
                    </Link>
                    <Link
                      to="/tax/ledger"
                      className="rounded-xl border border-slate-200 px-4 py-3 hover:bg-slate-50"
                    >
                      <p className="text-sm font-semibold text-brand">
                        Add business expenses
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Costs of running the business.
                      </p>
                    </Link>
                    <Link
                      to="/tax/vault"
                      className="rounded-xl border border-slate-200 px-4 py-3 hover:bg-slate-50"
                    >
                      <p className="text-sm font-semibold text-brand">
                        Upload evidence
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Keep PDFs or photos of invoices and receipts.
                      </p>
                    </Link>
                  </div>
                  <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                    Ledger so far: {businessIncomeLines} income line
                    {businessIncomeLines === 1 ? "" : "s"} · income{" "}
                    {formatRm(businessIncome)} · expenses {formatRm(businessExpenses)}
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">
                      Opening and closing books
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      These are simple balances at the start and end of the year.
                      Cash is money in hand or bank. Receivables are amounts
                      customers still owe you. Payables are amounts you still owe.
                    </p>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    {(
                      [
                        ["opening_cash", "Opening cash", "Money in the business at 1 January."],
                        ["opening_receivables", "Opening receivables", "Unpaid customer invoices at 1 January."],
                        ["opening_payables", "Opening payables", "Unpaid supplier bills at 1 January."],
                        ["opening_assets", "Opening assets", "Equipment and other business assets at 1 January."],
                        ["opening_capital", "Opening capital", "Owner's stake in the business at 1 January."],
                        ["closing_receivables", "Closing receivables", "Unpaid customer invoices at 31 December."],
                        ["closing_payables", "Closing payables", "Unpaid supplier bills at 31 December."],
                      ] as const
                    ).map(([key, label, hint]) => (
                      <WizardField key={key} label={`${label} (MYR)`} hint={hint}>
                        <input
                          type="number"
                          min={0}
                          step={0.01}
                          className={wizardInputClass}
                          value={draft.books[key]}
                          onChange={(e) =>
                            setBooks({ [key]: parseAmount(e.target.value) })
                          }
                        />
                      </WizardField>
                    ))}
                  </div>
                  <WizardField
                    label="Capital allowance (MYR)"
                    hint="A tax deduction for business equipment. Leave 0 if you are unsure or had no qualifying assets."
                    optional
                  >
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      className={wizardInputClass}
                      value={draft.year.capital_allowance}
                      onChange={(e) =>
                        setYear({ capital_allowance: parseAmount(e.target.value) })
                      }
                    />
                  </WizardField>
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={draft.year.zero_business_confirmed}
                      onChange={(e) =>
                        setYear({ zero_business_confirmed: e.target.checked })
                      }
                    />
                    <span>
                      The business had no income this year
                      <span className="mt-0.5 block text-xs text-slate-500">
                        Tick this only if there were genuinely no sales. You still
                        file Form B if you selected business income.
                      </span>
                    </span>
                  </label>
                </>
              )}
            </>
          )}

          {step === 5 && (
            <>
              {!year.has_other_income ? (
                <WizardSkipCard
                  title="No other income selected"
                  body="If you had rent, interest, or dividends, go back to step 2 and tick other income. Otherwise leave these boxes at 0 and continue."
                  actionLabel="Go to step 2"
                  onAction={() => goToStep(2)}
                />
              ) : (
                <WizardHelp title="Leave unused boxes at 0">
                  Enter the yearly total, not a monthly amount. If a type of
                  income does not apply, keep it at 0.
                </WizardHelp>
              )}
              <WizardField
                label="Rental income (MYR)"
                hint="Rent you received from property. Use the yearly total."
                optional
              >
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className={wizardInputClass}
                  value={draft.year.rental_income ?? 0}
                  onChange={(e) =>
                    setYear({ rental_income: parseAmount(e.target.value) })
                  }
                />
              </WizardField>
              <WizardField
                label="Other income (MYR)"
                hint="Interest, royalties, or other taxable income that is not salary, business, rent, or resident-company dividends."
                optional
              >
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className={wizardInputClass}
                  value={draft.otherIncomeExcludingRental}
                  onChange={(e) =>
                    setDraft((current) => ({
                      ...current,
                      otherIncomeExcludingRental: parseAmount(e.target.value),
                    }))
                  }
                />
              </WizardField>
              <WizardField
                label="Dividends from resident companies (MYR)"
                hint="The first RM100,000 of these dividends is exempt. Any excess is taxed at 2%."
                optional
              >
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className={wizardInputClass}
                  value={draft.year.dividend_from_resident_companies}
                  onChange={(e) =>
                    setYear({
                      dividend_from_resident_companies: parseAmount(e.target.value),
                    })
                  }
                />
              </WizardField>
              {otherIncomeTotal > 0 ? (
                <p className="text-sm text-slate-600">
                  Other income entered: {formatRm(otherIncomeTotal)}
                </p>
              ) : null}
            </>
          )}

          {step === 6 && (
            <>
              <WizardHelp title="How reliefs work">
                Everyone gets RM{YA2026_RELIEF_CAPS.individual.toLocaleString()}{" "}
                individual relief automatically. Extra reliefs depend on family
                and on money you actually spent. Keep the receipts.
              </WizardHelp>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">
                      Dependents
                    </h3>
                    <p className="text-xs text-slate-500">
                      Add children, parents, or grandparents you support. Date of
                      birth is required so child relief can be worked out.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="text-xs font-medium text-brand"
                    onClick={() =>
                      setProfile({
                        dependents: [...draft.profile.dependents, emptyDependent()],
                      })
                    }
                  >
                    + Add dependent
                  </button>
                </div>
                {draft.profile.dependents.length === 0 ? (
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">
                    No dependents added. Skip this if you have none.
                  </p>
                ) : (
                  draft.profile.dependents.map((dependent, index) => (
                    <div
                      key={`${dependent.name}-${index}`}
                      className="border border-slate-200 rounded-lg p-3 space-y-2"
                    >
                      <WizardField label="Name">
                        <input
                          className={wizardInputClass}
                          placeholder="Dependent name"
                          value={dependent.name}
                          onChange={(e) =>
                            updateDependent(index, { name: e.target.value })
                          }
                        />
                      </WizardField>
                      <div className="grid sm:grid-cols-2 gap-2">
                        <WizardField label="Relationship">
                          <select
                            className={wizardInputClass}
                            value={dependent.relationship}
                            onChange={(e) =>
                              updateDependent(index, {
                                relationship: e.target
                                  .value as TaxDependentRecord["relationship"],
                              })
                            }
                          >
                            <option value="child">Child</option>
                            <option value="parent">Parent</option>
                            <option value="grandparent">Grandparent</option>
                          </select>
                        </WizardField>
                        <WizardField
                          label="Date of birth"
                          hint="Used to check age on 31 December."
                        >
                          <input
                            type="date"
                            className={wizardInputClass}
                            value={dependent.date_of_birth}
                            required
                            onChange={(e) =>
                              updateDependent(index, {
                                date_of_birth: e.target.value,
                              })
                            }
                          />
                        </WizardField>
                        {ageOnYaEnd(dependent.date_of_birth, DEFAULT_YA) == null ? (
                          <p className="text-xs text-amber-700 sm:col-span-2">
                            Date of birth is required for this dependent.
                          </p>
                        ) : (
                          <p className="text-xs text-slate-500 sm:col-span-2">
                            Age on 31 December {DEFAULT_YA}:{" "}
                            {ageOnYaEnd(dependent.date_of_birth, DEFAULT_YA)}
                          </p>
                        )}
                      </div>
                      <WizardField
                        label="Study level"
                        hint="Child relief is higher for unmarried children in tertiary study."
                      >
                        <select
                          className={wizardInputClass}
                          value={dependent.study_level}
                          onChange={(e) =>
                            updateDependent(index, {
                              study_level: e.target
                                .value as TaxDependentRecord["study_level"],
                              studying: e.target.value !== "none",
                            })
                          }
                        >
                          <option value="none">Not studying</option>
                          <option value="pre_u">Pre-university</option>
                          <option value="tertiary">Tertiary</option>
                        </select>
                      </WizardField>
                      <label className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={dependent.unmarried}
                          onChange={(e) =>
                            updateDependent(index, { unmarried: e.target.checked })
                          }
                        />
                        Unmarried
                      </label>
                      <label className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={dependent.disabled}
                          onChange={(e) =>
                            updateDependent(index, { disabled: e.target.checked })
                          }
                        />
                        Disabled
                      </label>
                      <button
                        type="button"
                        className="text-xs text-red-500"
                        onClick={() =>
                          setProfile({
                            dependents: draft.profile.dependents.filter(
                              (_, i) => i !== index,
                            ),
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
              <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                Automatic reliefs from your profile: individual{" "}
                {formatRm(reliefs.claimed.individual ?? 0)}
                {(reliefs.claimed.spouse ?? 0) > 0
                  ? ` · spouse ${formatRm(reliefs.claimed.spouse ?? 0)}`
                  : ""}
                . Child relief from dependents:{" "}
                {formatRm(
                  (reliefs.claimed.child_under_18 ?? 0) +
                    (reliefs.claimed.child_18_pre_u ?? 0) +
                    (reliefs.claimed.child_18_tertiary ?? 0) +
                    (reliefs.claimed.disabled_child ?? 0),
                )}
                .
              </div>
              {RELIEF_GUIDE_GROUPS.map((group) => (
                <section key={group.id} className="space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">
                      {group.title}
                    </h3>
                    <p className="text-xs leading-5 text-slate-500">{group.hint}</p>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {group.keys.map((key) => {
                      const cap = reliefFieldCap(key);
                      return (
                        <WizardField
                          key={key}
                          label={`${reliefFieldLabel(key)} (MYR)`}
                          hint={`${RELIEF_FIELD_HINTS[key] ?? ""}${
                            cap != null ? ` Cap ${formatRm(cap)}.` : ""
                          }`}
                          optional
                        >
                          <input
                            type="number"
                            min={0}
                            step={0.01}
                            className={wizardInputClass}
                            value={spend[key] ?? 0}
                            onChange={(e) =>
                              setDraft((current) => ({
                                ...current,
                                reliefSpend: {
                                  ...current.reliefSpend,
                                  [key]: parseAmount(e.target.value),
                                },
                              }))
                            }
                          />
                        </WizardField>
                      );
                    })}
                  </div>
                </section>
              ))}
              <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                <p className="text-sm font-medium text-slate-700">
                  Confirm special reliefs
                </p>
                <p className="text-xs text-slate-500">
                  Tick these only if the spend above is eligible. If you leave
                  them unticked, that spend will not be claimed.
                </p>
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={draft.year.breastfeeding_eligible}
                    onChange={(e) =>
                      setYear({ breastfeeding_eligible: e.target.checked })
                    }
                  />
                  Breastfeeding equipment is for a child aged 2 or below
                </label>
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={draft.year.childcare_eligible}
                    onChange={(e) =>
                      setYear({ childcare_eligible: e.target.checked })
                    }
                  />
                  Childcare is registered care for a child aged 6 or below, or
                  registered daily or after-school care up to age 12
                </label>
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={draft.year.housing_first_home}
                    onChange={(e) =>
                      setYear({ housing_first_home: e.target.checked })
                    }
                  />
                  Housing loan interest is for a first home
                </label>
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={draft.year.housing_spa_eligible}
                    onChange={(e) =>
                      setYear({ housing_spa_eligible: e.target.checked })
                    }
                  />
                  SPA date is from 1 January 2025 to 31 December 2027
                </label>
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={draft.year.housing_first_three_yas}
                    onChange={(e) =>
                      setYear({ housing_first_three_yas: e.target.checked })
                    }
                  />
                  This is one of the first 3 consecutive years of assessment
                </label>
              </div>
              <WizardField
                label="Approved donations (MYR)"
                hint="Only donations to approved institutions. The deduction is limited to 10% of income."
                optional
              >
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className={wizardInputClass}
                  value={draft.year.approved_donations}
                  onChange={(e) =>
                    setYear({ approved_donations: parseAmount(e.target.value) })
                  }
                />
              </WizardField>
              <WizardField
                label="Zakat and fitrah (MYR)"
                hint="Zakat and fitrah can reduce tax payable as a rebate. Keep the receipts."
                optional
              >
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className={wizardInputClass}
                  value={draft.year.zakat_fitrah}
                  onChange={(e) =>
                    setYear({ zakat_fitrah: parseAmount(e.target.value) })
                  }
                />
              </WizardField>
            </>
          )}

          {step === 7 && (
            <>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <p className="text-sm font-semibold text-slate-800">
                  {formLabel} · YA {DEFAULT_YA}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {formExplanation(year.form)}
                </p>
              </div>
              {computation ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 px-4 py-3">
                    <p className="text-xs uppercase tracking-wide text-slate-500">
                      Chargeable income
                    </p>
                    <p className="mt-1 text-lg font-semibold">
                      {formatRm(computation.chargeable_income)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 px-4 py-3">
                    <p className="text-xs uppercase tracking-wide text-slate-500">
                      Tax payable
                    </p>
                    <p className="mt-1 text-lg font-semibold">
                      {formatRm(computation.tax_payable)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 px-4 py-3">
                    <p className="text-xs uppercase tracking-wide text-slate-500">
                      Estimated refund
                    </p>
                    <p className="mt-1 text-lg font-semibold">
                      {formatRm(computation.tax_refund)}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                  Tax cannot be estimated yet. Finish the income steps first.
                </p>
              )}
              {missingDependentDob.length > 0 ? (
                <p className="text-sm text-amber-700">
                  Dependent date of birth is missing for{" "}
                  {missingDependentDob
                    .map((dependent) => dependent.name.trim() || "unnamed dependent")
                    .join(", ")}
                  .
                </p>
              ) : null}
              {readiness.missing.length === 0 ? (
                <p className="text-sm text-emerald-700">
                  No blocking gaps. You can prepare the MyTax pack next.
                </p>
              ) : (
                <div>
                  <p className="text-sm font-medium text-slate-800 mb-2">
                    Still needed
                  </p>
                  <ul className="space-y-2">
                    {readiness.missing.map((item) => {
                      const target = targetForGap(item);
                      return (
                        <li
                          key={item}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2"
                        >
                          <span className="text-sm text-slate-700">
                            {friendlyGapLabel(item)}
                          </span>
                          {target?.kind === "step" ? (
                            <button
                              type="button"
                              className="text-sm font-medium text-brand"
                              onClick={() => goToStep(target.step)}
                            >
                              Go to step {target.step}
                            </button>
                          ) : null}
                          {target?.kind === "vault" ? (
                            <Link
                              to="/tax/vault"
                              className="text-sm font-medium text-brand"
                            >
                              Open vault
                            </Link>
                          ) : null}
                          {target?.kind === "ledger" ? (
                            <Link
                              to="/tax/ledger"
                              className="text-sm font-medium text-brand"
                            >
                              Open ledger
                            </Link>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {readiness.warnings.length > 0 && (
                <div>
                  <p className="text-sm font-medium text-slate-700 mb-2">
                    Helpful checks
                  </p>
                  <ul className="space-y-2">
                    {readiness.warnings.map((item) => {
                      const target = targetForGap(item);
                      return (
                        <li
                          key={item}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2"
                        >
                          <span className="text-sm text-slate-600">
                            {friendlyGapLabel(item)}
                          </span>
                          {target?.kind === "step" ? (
                            <button
                              type="button"
                              className="text-sm font-medium text-brand"
                              onClick={() => goToStep(target.step)}
                            >
                              Review step {target.step}
                            </button>
                          ) : null}
                          {target?.kind === "ledger" ? (
                            <Link
                              to="/tax/ledger"
                              className="text-sm font-medium text-brand"
                            >
                              Open ledger
                            </Link>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-3">
                <Link
                  to="/tax/vault"
                  className="rounded-xl border border-slate-200 px-4 py-3 hover:bg-slate-50"
                >
                  <p className="text-sm font-semibold text-brand">Vault</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Upload and classify receipts.
                  </p>
                </Link>
                <Link
                  to="/tax/ledger"
                  className="rounded-xl border border-slate-200 px-4 py-3 hover:bg-slate-50"
                >
                  <p className="text-sm font-semibold text-brand">Ledger</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Review income, expenses, and reliefs.
                  </p>
                </Link>
                <Link
                  to="/tax/pack"
                  className="rounded-xl border border-slate-200 px-4 py-3 hover:bg-slate-50"
                >
                  <p className="text-sm font-semibold text-brand">MyTax pack</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Download figures to copy into e-Filing.
                  </p>
                </Link>
              </div>
              <p className="text-xs leading-5 text-slate-500">
                After the pack is ready, log in to MyTax, open e-Filing, and enter
                the mapped figures. Keep this file for 7 years.
              </p>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={goBack}
              disabled={step === 1}
              className="text-sm text-slate-600 disabled:opacity-40"
            >
              Back
            </button>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  void handleSave("in_progress");
                }}
                disabled={saving}
                className="px-3 py-2 rounded-lg text-sm font-medium border border-slate-200"
              >
                Save
              </button>
              {step < 7 ? (
                <button
                  type="button"
                  onClick={goNext}
                  disabled={!canContinue || saving}
                  className="bg-brand text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
                >
                  {nextStepLabel ? `Continue to ${nextStepLabel}` : "Continue"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void handleSave("in_progress");
                  }}
                  disabled={saving}
                  className="bg-brand text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
                >
                  Save profile
                </button>
              )}
            </div>
          </div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 h-fit">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-semibold text-slate-800">What you need</p>
            <ul className="mt-2 space-y-2">
              {currentGuide.need.map((item) => (
                <li key={item} className="text-sm leading-5 text-slate-600">
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-semibold text-slate-800">Your progress</p>
            <p className="mt-1 text-xs text-slate-500">
              {Object.values(completed).filter(Boolean).length} of 7 steps look
              complete.
            </p>
            <ol className="mt-3 space-y-1.5">
              {WIZARD_STEPS.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => goToStep(item.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm ${
                      step === item.id
                        ? "bg-blue-50 text-brand"
                        : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <span>
                      {item.id}. {item.shortLabel}
                    </span>
                    <span className="text-xs">
                      {completed[item.id]
                        ? "Done"
                        : skipped[item.id]
                          ? "Skip"
                          : "Open"}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-semibold text-slate-800">Need a word explained?</p>
            <dl className="mt-2 space-y-2 text-xs leading-5 text-slate-600">
              <div>
                <dt className="font-semibold text-slate-700">YA</dt>
                <dd>Year of Assessment. YA 2026 is income earned in 2026.</dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">TIN</dt>
                <dd>Your tax number with LHDN.</dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">PCB</dt>
                <dd>Tax already deducted from salary each month.</dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">Relief</dt>
                <dd>An amount LHDN lets you subtract before tax is calculated.</dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}
