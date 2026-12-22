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
} from "@easy-invoice/tax";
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

const inputClass =
  "w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand/30 text-sm";

const STEPS = [
  "YA and residency",
  "Income sources",
  "Employment",
  "Business",
  "Other income",
  "Reliefs",
  "Gaps",
] as const;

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

export function TaxWizardPage() {
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<WizardDraft>(loadDraft);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(loadDraft());
  }, []);

  const year = yearFromDraft(draft);
  const formLabel = year.form === "B" ? "Form B" : "Form BE";
  const state = loadTaxState();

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

  const handleSave = async (status: TaxYearFile["status"] = "in_progress") => {
    if (missingDependentDob.length > 0) {
      toast.error("Each dependent needs a valid date of birth");
      return false;
    }
    setSaving(true);
    try {
      await persist(readiness.ready && status !== "draft" ? "pack_ready" : status);
      toast.success("Taxpayer profile saved");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const canContinue = step !== 1 || draft.profile.resident;

  const goNext = async () => {
    if (!canContinue) return;
    if (step === 3 && year.has_employment) {
      if (year.ea_gross == null || year.ea_pcb == null) {
        toast.error("EA gross and PCB are required when you have employment income");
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
      return Math.min(next, 7);
    });
  };

  const goBack = () => {
    setStep((current) => {
      let prev = current - 1;
      if (prev === 4 && year.form !== "B") prev = 3;
      return Math.max(prev, 1);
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

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold mb-2">Tax wizard</h1>
      <p className="text-slate-500 text-sm mb-6">
        Set up YA {DEFAULT_YA} and your taxpayer profile. Answers save to the same
        records used by the vault, ledger, and pack.
      </p>

      <ol className="flex flex-wrap gap-2 mb-6">
        {STEPS.map((label, index) => {
          const number = index + 1;
          const hidden = number === 4 && year.form !== "B";
          if (hidden) return null;
          return (
            <li
              key={label}
              className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                step === number
                  ? "bg-brand text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {number}. {label}
            </li>
          );
        })}
      </ol>

      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        {step === 1 && (
          <>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                Year of assessment
              </span>
              <select className={inputClass} value={DEFAULT_YA} disabled>
                <option value={DEFAULT_YA}>{DEFAULT_YA}</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={draft.profile.resident}
                onChange={(e) => setProfile({ resident: e.target.checked })}
              />
              I am a resident individual
            </label>
            {!draft.profile.resident && (
              <p className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                This version supports resident individuals only.
              </p>
            )}
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">Full name</span>
              <input
                className={inputClass}
                value={draft.profile.full_name}
                onChange={(e) => setProfile({ full_name: e.target.value })}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                MyKad or passport
              </span>
              <input
                className={inputClass}
                value={draft.profile.mykad_or_passport}
                onChange={(e) =>
                  setProfile({ mykad_or_passport: e.target.value })
                }
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">TIN</span>
              <input
                className={inputClass}
                value={draft.profile.tin}
                onChange={(e) => setProfile({ tin: e.target.value })}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                Marital status
              </span>
              <select
                className={inputClass}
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
            </label>
            {draft.profile.marital_status === "married" && (
              <>
                <label className="block space-y-1">
                  <span className="text-sm font-medium text-slate-600">
                    Spouse name
                  </span>
                  <input
                    className={inputClass}
                    value={draft.profile.spouse_name}
                    onChange={(e) => setProfile({ spouse_name: e.target.value })}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium text-slate-600">
                    Spouse TIN
                  </span>
                  <input
                    className={inputClass}
                    value={draft.profile.spouse_tin}
                    onChange={(e) => setProfile({ spouse_tin: e.target.value })}
                  />
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={draft.profile.spouse_has_income}
                    onChange={(e) =>
                      setProfile({ spouse_has_income: e.target.checked })
                    }
                  />
                  Spouse has income
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={draft.profile.spouse_disabled}
                    onChange={(e) =>
                      setProfile({ spouse_disabled: e.target.checked })
                    }
                  />
                  Spouse is disabled
                </label>
              </>
            )}
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                Alimony paid (MYR)
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputClass}
                value={draft.profile.alimony_paid}
                onChange={(e) =>
                  setProfile({ alimony_paid: parseAmount(e.target.value) })
                }
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={draft.profile.disabled_self}
                onChange={(e) => setProfile({ disabled_self: e.target.checked })}
              />
              I am a disabled individual
            </label>
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-sm font-medium text-slate-600">
                  Bank name
                </span>
                <input
                  className={inputClass}
                  value={draft.profile.bank_name}
                  onChange={(e) => setProfile({ bank_name: e.target.value })}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium text-slate-600">
                  Bank account
                </span>
                <input
                  className={inputClass}
                  value={draft.profile.bank_account}
                  onChange={(e) => setProfile({ bank_account: e.target.value })}
                />
              </label>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={draft.year.has_employment}
                onChange={(e) => setYear({ has_employment: e.target.checked })}
              />
              Employment income
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={draft.year.has_business}
                onChange={(e) => setYear({ has_business: e.target.checked })}
              />
              Business income
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={draft.year.has_other_income}
                onChange={(e) => setYear({ has_other_income: e.target.checked })}
              />
              Other income
            </label>
            <p className="text-sm font-medium text-slate-800">
              This YA uses {formLabel}.
            </p>
          </>
        )}

        {step === 3 && (
          <>
            <p className="text-sm text-slate-500">
              {year.has_employment
                ? "Enter EA/EC figures. Gross pay and PCB are required."
                : "Employment figures are optional because employment income is not selected."}
            </p>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                EA gross (MYR)
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputClass}
                value={moneyValue(draft.year.ea_gross)}
                onChange={(e) =>
                  setYear({ ea_gross: parseOptionalAmount(e.target.value) })
                }
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">PCB (MYR)</span>
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputClass}
                value={moneyValue(draft.year.ea_pcb)}
                onChange={(e) =>
                  setYear({ ea_pcb: parseOptionalAmount(e.target.value) })
                }
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                Employee EPF (MYR)
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputClass}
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
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                SOCSO (MYR)
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputClass}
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
            </label>
          </>
        )}

        {step === 4 && year.form === "B" && (
          <>
            <p className="text-sm text-slate-500">
              Record business income and expenses on the ledger, then enter
              opening books here.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link to="/tax/ledger" className="text-sm text-brand font-medium">
                Enter business income
              </Link>
              <Link to="/tax/ledger" className="text-sm text-brand font-medium">
                Enter business expenses
              </Link>
              <Link to="/tax/vault" className="text-sm text-brand font-medium">
                Upload business evidence
              </Link>
            </div>
            <p className="text-xs text-slate-400">
              Ledger currently has {businessIncomeLines} business income line
              {businessIncomeLines === 1 ? "" : "s"}.
            </p>
            <div className="grid sm:grid-cols-2 gap-4">
              {(
                [
                  ["opening_cash", "Opening cash"],
                  ["opening_receivables", "Opening receivables"],
                  ["opening_payables", "Opening payables"],
                  ["opening_assets", "Opening assets"],
                  ["opening_capital", "Opening capital"],
                  ["closing_receivables", "Closing receivables"],
                  ["closing_payables", "Closing payables"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block space-y-1">
                  <span className="text-sm font-medium text-slate-600">
                    {label} (MYR)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    className={inputClass}
                    value={draft.books[key]}
                    onChange={(e) =>
                      setBooks({ [key]: parseAmount(e.target.value) })
                    }
                  />
                </label>
              ))}
            </div>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                Capital allowance (MYR)
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputClass}
                value={draft.year.capital_allowance}
                onChange={(e) =>
                  setYear({ capital_allowance: parseAmount(e.target.value) })
                }
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={draft.year.zero_business_confirmed}
                onChange={(e) =>
                  setYear({ zero_business_confirmed: e.target.checked })
                }
              />
              Confirm the business had no income this year
            </label>
          </>
        )}

        {step === 5 && (
          <>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                Rental income (MYR)
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputClass}
                value={draft.year.rental_income ?? 0}
                onChange={(e) =>
                  setYear({ rental_income: parseAmount(e.target.value) })
                }
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                Other income (MYR)
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputClass}
                value={draft.otherIncomeExcludingRental}
                onChange={(e) =>
                  setDraft((current) => ({
                    ...current,
                    otherIncomeExcludingRental: parseAmount(e.target.value),
                  }))
                }
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                Dividends from resident companies (MYR)
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputClass}
                value={draft.year.dividend_from_resident_companies}
                onChange={(e) =>
                  setYear({
                    dividend_from_resident_companies: parseAmount(e.target.value),
                  })
                }
              />
            </label>
          </>
        )}

        {step === 6 && (
          <>
            <p className="text-sm text-slate-500">
              Profile-driven reliefs come from marital status and dependents.
              Enter spend for claimable reliefs, plus donations and zakat.
            </p>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-700">
                  Dependents
                </h2>
                <button
                  type="button"
                  className="text-xs text-brand font-medium"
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
                <p className="text-xs text-slate-400">No dependents added.</p>
              ) : (
                draft.profile.dependents.map((dependent, index) => (
                  <div
                    key={`${dependent.name}-${index}`}
                    className="border border-slate-200 rounded-lg p-3 space-y-2"
                  >
                    <input
                      className={inputClass}
                      placeholder="Name"
                      value={dependent.name}
                      onChange={(e) =>
                        updateDependent(index, { name: e.target.value })
                      }
                    />
                    <div className="grid sm:grid-cols-2 gap-2">
                      <select
                        className={inputClass}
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
                      <input
                        type="date"
                        className={inputClass}
                        value={dependent.date_of_birth}
                        required
                        onChange={(e) =>
                          updateDependent(index, {
                            date_of_birth: e.target.value,
                          })
                        }
                      />
                    {ageOnYaEnd(dependent.date_of_birth, DEFAULT_YA) == null ? (
                      <p className="text-xs text-amber-700 sm:col-span-2">
                        Date of birth is required for this dependent.
                      </p>
                    ) : null}
                    </div>
                    <select
                      className={inputClass}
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
                      className="text-xs text-red-400"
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
            <p className="text-sm text-slate-600">
              Individual relief RM{reliefs.claimed.individual?.toLocaleString()}{" "}
              applies automatically. Child relief from dependents: RM
              {(
                (reliefs.claimed.child_under_18 ?? 0) +
                (reliefs.claimed.child_18_pre_u ?? 0) +
                (reliefs.claimed.child_18_tertiary ?? 0) +
                (reliefs.claimed.disabled_child ?? 0)
              ).toLocaleString()}
              .
            </p>
            <div className="grid sm:grid-cols-2 gap-3">
              {RELIEF_SPEND_FIELDS.map((field) => (
                <label key={field.key} className="block space-y-1">
                  <span className="text-sm font-medium text-slate-600">
                    {field.label} (MYR)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    className={inputClass}
                    value={spend[field.key] ?? 0}
                    onChange={(e) =>
                      setDraft((current) => ({
                        ...current,
                        reliefSpend: {
                          ...current.reliefSpend,
                          [field.key]: parseAmount(e.target.value),
                        },
                      }))
                    }
                  />
                </label>
              ))}
            </div>
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <p className="text-sm font-medium text-slate-700">
                Relief eligibility
              </p>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.year.breastfeeding_eligible}
                  onChange={(e) =>
                    setYear({ breastfeeding_eligible: e.target.checked })
                  }
                />
                Breastfeeding equipment is for a child aged 2 or below
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.year.childcare_eligible}
                  onChange={(e) =>
                    setYear({ childcare_eligible: e.target.checked })
                  }
                />
                Childcare is registered care for a child aged 6 or below, or
                registered daily or after-school care up to age 12
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.year.housing_first_home}
                  onChange={(e) =>
                    setYear({ housing_first_home: e.target.checked })
                  }
                />
                Housing loan interest is for a first home
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.year.housing_spa_eligible}
                  onChange={(e) =>
                    setYear({ housing_spa_eligible: e.target.checked })
                  }
                />
                SPA date is from 1 January 2025 to 31 December 2027
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.year.housing_first_three_yas}
                  onChange={(e) =>
                    setYear({ housing_first_three_yas: e.target.checked })
                  }
                />
                This is one of the first 3 consecutive years of assessment
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                Approved donations (MYR)
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputClass}
                value={draft.year.approved_donations}
                onChange={(e) =>
                  setYear({ approved_donations: parseAmount(e.target.value) })
                }
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-600">
                Zakat and fitrah (MYR)
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputClass}
                value={draft.year.zakat_fitrah}
                onChange={(e) =>
                  setYear({ zakat_fitrah: parseAmount(e.target.value) })
                }
              />
            </label>
          </>
        )}

        {step === 7 && (
          <>
            <p className="text-sm text-slate-600">
              {formLabel} · YA {DEFAULT_YA}
            </p>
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
              <p className="text-sm text-emerald-700">No blocking gaps.</p>
            ) : (
              <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
                {readiness.missing.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {readiness.warnings.length > 0 && (
              <div>
                <p className="text-sm font-medium text-slate-700 mb-1">
                  Warnings
                </p>
                <ul className="list-disc pl-5 text-sm text-slate-500 space-y-1">
                  {readiness.warnings.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {computation && (
              <p className="text-sm text-slate-600">
                Chargeable income RM{computation.chargeable_income.toLocaleString()}{" "}
                · Tax payable RM{computation.tax_payable.toLocaleString()} · Refund
                RM{computation.tax_refund.toLocaleString()}
              </p>
            )}
          </>
        )}

        <div className="flex items-center justify-between pt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={goBack}
            disabled={step === 1}
            className="text-sm text-slate-600 disabled:opacity-40"
          >
            Back
          </button>
          <div className="flex gap-2">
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
                Continue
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
    </div>
  );
}
