import { useMemo, useState } from "react";
import { toast } from "sonner";
import { YA2026_CAPITAL_ALLOWANCE, assetYearOf, odometerBusinessPct, type TaxAsset } from "@easy-invoice/tax";
import { WizardField, WizardHelp, wizardInputClass } from "@/components/tax/TaxWizardUi";
import { useBackdropClose } from "@/hooks/useBackdropClose";
import {
  ASSET_CLASS_OPTIONS,
  OWNERSHIP_OPTIONS,
} from "@/lib/taxAssetLabels";
import {
  answersFromAsset,
  assetFromAnswers,
  assistantPreview,
  emptyAssistantAnswers,
  instalmentAmount,
  instalmentLedgerLines,
  profileFromAnswers,
  suggestedOpeningPosition,
  type AssetAssistantAnswers,
} from "@/lib/taxAssetAssistant";
import { upsertUsageYear } from "@/lib/taxAssetRecords";
import { formatRm } from "@/lib/taxDashboard";
import { parseAmount } from "@/lib/taxProfileDefaults";
import {
  saveLedgerLine,
  saveTaxAsset,
  saveUsageProfile,
  type TaxState,
} from "@/lib/taxStorage";

type StepId =
  | "what"
  | "when"
  | "owner"
  | "vehicle"
  | "payment"
  | "usage"
  | "opening"
  | "life"
  | "review";

const STEP_TITLES: Record<StepId, string> = {
  what: "What did you buy?",
  when: "When and for how much?",
  owner: "Whose name is it under?",
  vehicle: "About the vehicle",
  payment: "How did you pay?",
  usage: "Is it also used privately?",
  opening: "Figures from last year",
  life: "How long will it last?",
  review: "Check and save",
};

function assistUntil(ya: number): string {
  const today = new Date().toISOString().slice(0, 10);
  return today.startsWith(String(ya)) ? today : `${ya}-12-31`;
}

function choiceClass(selected: boolean): string {
  return `rounded-xl border px-4 py-3 text-left text-sm ${
    selected ? "border-brand bg-blue-50 ring-2 ring-brand/20" : "border-slate-200 bg-white hover:border-slate-300"
  }`;
}

function NumberInput({
  value,
  onChange,
  allowEmpty = false,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  allowEmpty?: boolean;
}) {
  return (
    <input
      type="number"
      min={0}
      step={0.01}
      className={wizardInputClass}
      value={value == null || (!allowEmpty && value === 0) ? "" : value}
      onChange={(e) =>
        onChange(allowEmpty && e.target.value === "" ? null : parseAmount(e.target.value))
      }
    />
  );
}

export function AssetAssistant({
  ya,
  state,
  editAsset,
  prefill,
  onClose,
  onSaved,
}: {
  ya: number;
  state: TaxState;
  editAsset?: TaxAsset | null;
  prefill?: Partial<AssetAssistantAnswers>;
  onClose: () => void;
  onSaved: (asset: TaxAsset) => void;
}) {
  const backdrop = useBackdropClose(onClose);
  const existingProfile = editAsset
    ? state.usageProfiles.find((profile) => profile.asset_id === editAsset.id)
    : undefined;
  const [answers, setAnswers] = useState<AssetAssistantAnswers>(() =>
    editAsset
      ? answersFromAsset(editAsset, existingProfile, ya)
      : { ...emptyAssistantAnswers(ya), ...prefill },
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const until = assistUntil(ya);
  const assetId = editAsset?.id ?? "preview-asset";

  const set = (patch: Partial<AssetAssistantAnswers>) =>
    setAnswers((current) => ({ ...current, ...patch }));

  const boughtBefore = /^\d{4}/.test(answers.acquired_on) && assetYearOf(answers.acquired_on) < ya;
  const steps = useMemo<StepId[]>(
    () =>
      (Object.keys(STEP_TITLES) as StepId[]).filter(
        (id) =>
          (id !== "vehicle" || answers.asset_class === "motor_vehicle") &&
          (id !== "opening" || boughtBefore),
      ),
    [answers.asset_class, boughtBefore],
  );
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const blockedOwner =
    answers.ownership === "spouse_or_family" || answers.ownership === "sdn_bhd";

  const preview = useMemo(
    () => assistantPreview(answers, state, ya, { assetId, until }),
    [answers, state, ya, assetId, until],
  );

  const useSuggestedOpening = () => {
    const asset = assetFromAnswers(answers, assetId, editAsset ?? undefined);
    set({ opening: suggestedOpeningPosition(asset, ya) });
  };

  const save = async () => {
    if (preview.errors.length > 0) return;
    setSaving(true);
    try {
      const id = editAsset?.id ?? crypto.randomUUID();
      const asset = assetFromAnswers(answers, id, editAsset ?? undefined);
      await saveTaxAsset(asset);
      const profile = answers.mixed_use
        ? profileFromAnswers(answers, asset, ya, existingProfile, crypto.randomUUID())
        : existingProfile
          ? upsertUsageYear(existingProfile, {
              ya,
              method: "declared",
              business_pct: 100,
              odometer_start: null,
              odometer_end: null,
              business_km: null,
              basis_note: "Used only for the business",
              vault_file_id: null,
            })
          : null;
      if (profile) await saveUsageProfile(profile);
      if (answers.record_instalments) {
        for (const line of instalmentLedgerLines(asset, ya, until, state.ledger)) {
          await saveLedgerLine(line);
        }
      }
      if (answers.source_ledger_line_id) {
        const source = state.ledger.find((line) => line.id === answers.source_ledger_line_id);
        if (source) await saveLedgerLine({ ...source, asset_id: id });
      }
      toast.success(`${asset.name} saved to the asset register`);
      onSaved(asset);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the asset");
    } finally {
      setSaving(false);
    }
  };

  const perInstalment = instalmentAmount(answers);
  const odometerPct =
    answers.usage_method === "odometer"
      ? odometerBusinessPct({
          ya,
          method: "odometer",
          business_pct: answers.business_pct,
          odometer_start: answers.odometer_start,
          odometer_end: answers.odometer_end,
          business_km: answers.business_km,
          basis_note: "",
          vault_file_id: null,
        })
      : null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 px-4 py-6"
      {...backdrop}
    >
      <div
        className="flex max-h-full w-full max-w-2xl flex-col rounded-2xl bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label="Asset assistant"
      >
        <div className="border-b border-slate-100 px-6 py-4">
          <p className="text-xs font-medium text-slate-500">
            Question {stepIndex + 1} of {steps.length}
          </p>
          <h2 className="text-lg font-semibold text-slate-900">{STEP_TITLES[step]}</h2>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {step === "what" && (
            <>
              <WizardField label="Name" hint="Something you will recognise, such as 'Honda City VKM 1234' or 'MacBook Air'.">
                <input
                  className={wizardInputClass}
                  value={answers.name}
                  onChange={(e) => set({ name: e.target.value })}
                />
              </WizardField>
              <div className="grid gap-2 sm:grid-cols-2">
                {ASSET_CLASS_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={choiceClass(answers.asset_class === option.id)}
                    onClick={() =>
                      set({
                        asset_class: option.id,
                        useful_life_years: YA2026_CAPITAL_ALLOWANCE.default_useful_life_years[option.id],
                        mixed_use:
                          answers.mixed_use || option.id === "motor_vehicle",
                      })
                    }
                  >
                    <span className="block font-semibold text-slate-900">{option.label}</span>
                    <span className="block text-xs text-slate-500">{option.examples}</span>
                  </button>
                ))}
              </div>
              <WizardHelp title="Why this matters">
                Things you keep and use for more than a year are assets, not
                expenses. You cannot deduct the price at once, but you claim
                capital allowance over several years instead.
              </WizardHelp>
            </>
          )}

          {step === "when" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <WizardField label="Purchase date" hint="The date on the invoice or sale agreement.">
                <input
                  type="date"
                  className={wizardInputClass}
                  value={answers.acquired_on}
                  onChange={(e) => set({ acquired_on: e.target.value })}
                />
              </WizardField>
              <WizardField label="Full price (MYR)" hint="The full price including any trade-in, before loan interest. For a car, the on-the-road price.">
                <NumberInput value={answers.cost} onChange={(value) => set({ cost: value ?? 0 })} />
              </WizardField>
            </div>
          )}

          {step === "owner" && (
            <>
              <div className="grid gap-2">
                {OWNERSHIP_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={choiceClass(answers.ownership === option.id)}
                    onClick={() => set({ ownership: option.id })}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {answers.ownership === "spouse_or_family" ? (
                <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  You cannot claim capital allowance on an asset in someone
                  else's name, even if you use it for work. You may still claim
                  running costs you pay yourself for business trips (petrol,
                  toll, parking) as business expenses on the ledger.
                </p>
              ) : null}
              {answers.ownership === "sdn_bhd" ? (
                <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  A Sdn Bhd is a separate taxpayer. The company claims capital
                  allowance on its own Form C, so this asset does not belong in
                  your personal business register.
                </p>
              ) : null}
            </>
          )}

          {step === "vehicle" && (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" className={choiceClass(!answers.vehicle_commercial)} onClick={() => set({ vehicle_commercial: false })}>
                  <span className="block font-semibold">Private car or motorcycle</span>
                  <span className="block text-xs text-slate-500">Capital allowance is capped</span>
                </button>
                <button type="button" className={choiceClass(answers.vehicle_commercial)} onClick={() => set({ vehicle_commercial: true })}>
                  <span className="block font-semibold">Commercial vehicle</span>
                  <span className="block text-xs text-slate-500">Lorry, van, or commercially licensed vehicle; no cap</span>
                </button>
              </div>
              {!answers.vehicle_commercial ? (
                <div className="grid gap-2 sm:grid-cols-3">
                  {(["new", "used", "reconditioned"] as const).map((condition) => (
                    <button key={condition} type="button" className={choiceClass(answers.vehicle_condition === condition)} onClick={() => set({ vehicle_condition: condition })}>
                      {condition === "new" ? "New" : condition === "used" ? "Used" : "Reconditioned"}
                    </button>
                  ))}
                </div>
              ) : null}
              <WizardField label="Registration number" optional>
                <input className={wizardInputClass} value={answers.registration_no} onChange={(e) => set({ registration_no: e.target.value })} />
              </WizardField>
              <WizardHelp title="The private car cap">
                For a private car, capital allowance is limited to RM100,000 if
                it is new and costs RM150,000 or less, otherwise RM50,000. The
                car still appears in your accounts at full cost.
              </WizardHelp>
            </>
          )}

          {step === "payment" && (
            <>
              <div className="grid gap-2 sm:grid-cols-3">
                {(
                  [
                    ["cash", "Paid in full", "Cash, transfer, or card"],
                    ["hire_purchase", "Hire purchase", "Usual for cars: monthly instalments to a bank"],
                    ["bank_loan", "Bank loan", "A loan, but you own it from day one"],
                  ] as const
                ).map(([id, title, hint]) => (
                  <button key={id} type="button" className={choiceClass(answers.financing_type === id)} onClick={() => set({ financing_type: id })}>
                    <span className="block font-semibold">{title}</span>
                    <span className="block text-xs text-slate-500">{hint}</span>
                  </button>
                ))}
              </div>
              <WizardField
                label={answers.financing_type === "cash" ? "Which money paid for it?" : "Which money paid the deposit?"}
              >
                <div className="grid gap-2 sm:grid-cols-2">
                  <button type="button" className={choiceClass(answers.paid_from === "business")} onClick={() => set({ paid_from: "business" })}>
                    The business bank account
                  </button>
                  <button type="button" className={choiceClass(answers.paid_from === "personal")} onClick={() => set({ paid_from: "personal" })}>
                    My personal money
                  </button>
                </div>
              </WizardField>
              {answers.financing_type !== "cash" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <WizardField label="Deposit / down payment (MYR)">
                    <NumberInput value={answers.deposit} onChange={(value) => set({ deposit: value ?? 0 })} />
                  </WizardField>
                  <WizardField label="Total interest over the loan (MYR)" hint="On the hire purchase agreement as 'term charges' or 'interest'.">
                    <NumberInput value={answers.total_interest} onChange={(value) => set({ total_interest: value ?? 0 })} />
                  </WizardField>
                  <WizardField label="Number of monthly instalments" hint="For example 84 for a 7-year loan.">
                    <NumberInput value={answers.instalments} onChange={(value) => set({ instalments: Math.round(value ?? 0) })} />
                  </WizardField>
                  <WizardField label="First instalment date">
                    <input type="date" className={wizardInputClass} value={answers.first_instalment_on} onChange={(e) => set({ first_instalment_on: e.target.value })} />
                  </WizardField>
                  <p className="sm:col-span-2 text-sm text-slate-600">
                    Amount financed: <strong>{formatRm(Math.max(answers.cost - answers.deposit, 0))}</strong>
                    {perInstalment > 0 ? (
                      <>
                        {" "}· Monthly instalment about <strong>{formatRm(perInstalment)}</strong>
                      </>
                    ) : null}
                  </p>
                  <label className="sm:col-span-2 flex items-start gap-2 text-sm text-slate-700">
                    <input type="checkbox" className="mt-1" checked={answers.record_instalments} onChange={(e) => set({ record_instalments: e.target.checked })} />
                    <span>
                      Add the instalments due in {ya} up to {until} to the ledger
                      <span className="block text-xs text-slate-500">
                        Months already recorded are skipped. Each instalment is
                        split into interest (an expense) and principal (paying
                        off the loan).
                      </span>
                    </span>
                  </label>
                </div>
              ) : null}
            </>
          )}

          {step === "usage" && (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" className={choiceClass(!answers.mixed_use)} onClick={() => set({ mixed_use: false, business_pct: 100 })}>
                  <span className="block font-semibold">Only for the business</span>
                </button>
                <button type="button" className={choiceClass(answers.mixed_use)} onClick={() => set({ mixed_use: true })}>
                  <span className="block font-semibold">Also for personal or family use</span>
                </button>
              </div>
              {answers.mixed_use ? (
                <>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button type="button" className={choiceClass(answers.usage_method === "declared")} onClick={() => set({ usage_method: "declared" })}>
                      <span className="block font-semibold">I will estimate a percentage</span>
                    </button>
                    <button type="button" className={choiceClass(answers.usage_method === "odometer")} onClick={() => set({ usage_method: "odometer" })}>
                      <span className="block font-semibold">I have a mileage log</span>
                      <span className="block text-xs text-slate-500">Best evidence for a vehicle</span>
                    </button>
                  </div>
                  {answers.usage_method === "declared" ? (
                    <WizardField label="Business share (%)" hint="Be honest and keep notes. For example, 3 of 5 weekdays visiting clients is about 60%.">
                      <NumberInput value={answers.business_pct} onChange={(value) => set({ business_pct: Math.min(value ?? 0, 100) })} />
                    </WizardField>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-3">
                      <WizardField label="Odometer on 1 Jan (km)">
                        <NumberInput allowEmpty value={answers.odometer_start} onChange={(value) => set({ odometer_start: value })} />
                      </WizardField>
                      <WizardField label="Odometer on 31 Dec (km)">
                        <NumberInput allowEmpty value={answers.odometer_end} onChange={(value) => set({ odometer_end: value })} />
                      </WizardField>
                      <WizardField label="Business km in the log">
                        <NumberInput allowEmpty value={answers.business_km} onChange={(value) => set({ business_km: value })} />
                      </WizardField>
                      {odometerPct != null ? (
                        <p className="sm:col-span-3 text-sm text-slate-600">Business share: <strong>{odometerPct}%</strong></p>
                      ) : null}
                    </div>
                  )}
                  <WizardField label="How did you work this out?" hint="A short note for your records, such as 'client visits Mon–Wed'." optional>
                    <input className={wizardInputClass} value={answers.basis_note} onChange={(e) => set({ basis_note: e.target.value })} />
                  </WizardField>
                  <WizardHelp title="What the percentage does">
                    The same share applies to capital allowance, loan interest,
                    and running costs (petrol, servicing, insurance, road tax)
                    linked to this asset. The private share is treated as money
                    you took for yourself.
                  </WizardHelp>
                </>
              ) : null}
            </>
          )}

          {step === "opening" && (
            <>
              <WizardHelp title={`You bought this before YA ${ya}`}>
                Copy these from last year's Schedule CA and accounts, or let the
                app work them out assuming you claimed every year and paid every
                instalment on time.
              </WizardHelp>
              <button type="button" onClick={useSuggestedOpening} className="text-sm font-medium text-brand">
                Work out last year's figures for me
              </button>
              {answers.opening ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <WizardField label="Residual expenditure brought forward (MYR)" hint="The amount not yet claimed as capital allowance.">
                    <NumberInput value={answers.opening.residual_expenditure} onChange={(value) => set({ opening: { ...answers.opening!, residual_expenditure: value ?? 0 } })} />
                  </WizardField>
                  <WizardField label="Qualifying cost claimed so far (MYR)">
                    <NumberInput value={answers.opening.qualifying_cost_to_date} onChange={(value) => set({ opening: { ...answers.opening!, qualifying_cost_to_date: value ?? 0 } })} />
                  </WizardField>
                  <WizardField label="Capital allowances claimed so far (MYR)">
                    <NumberInput value={answers.opening.allowances_claimed_to_date} onChange={(value) => set({ opening: { ...answers.opening!, allowances_claimed_to_date: value ?? 0 } })} />
                  </WizardField>
                  <WizardField label="Accumulated depreciation (MYR)">
                    <NumberInput value={answers.opening.accumulated_depreciation} onChange={(value) => set({ opening: { ...answers.opening!, accumulated_depreciation: value ?? 0 } })} />
                  </WizardField>
                  {answers.financing_type !== "cash" ? (
                    <WizardField label="Loan principal still owed on 1 Jan (MYR)" hint="From the bank's loan statement.">
                      <NumberInput value={answers.opening.hp_principal_outstanding} onChange={(value) => set({ opening: { ...answers.opening!, hp_principal_outstanding: value ?? 0 } })} />
                    </WizardField>
                  ) : null}
                  <button type="button" className="sm:col-span-2 text-left text-xs text-slate-500" onClick={() => set({ opening: null })}>
                    Clear and work out from the purchase date instead
                  </button>
                </div>
              ) : (
                <p className="text-sm text-slate-600">
                  {answers.financing_type === "cash"
                    ? "Leave this empty and the app works out every year since purchase."
                    : "For an asset on financing, the opening loan balance is needed."}
                </p>
              )}
            </>
          )}

          {step === "life" && (
            <>
              <WizardField label="Useful life in years" hint="Used for depreciation in your accounts only. The tax claim uses fixed LHDN rates.">
                <NumberInput value={answers.useful_life_years} onChange={(value) => set({ useful_life_years: Math.max(Math.round(value ?? 0), 0) })} />
              </WizardField>
              {answers.financing_type === "cash" && answers.cost > 0 && answers.cost <= YA2026_CAPITAL_ALLOWANCE.small_value_asset_limit ? (
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input type="checkbox" className="mt-1" checked={answers.small_value_claim} onChange={(e) => set({ small_value_claim: e.target.checked })} />
                  <span>
                    Claim the full cost this year (small value asset)
                    <span className="block text-xs text-slate-500">
                      Assets of RM2,000 or less each, up to RM20,000 a year in total.
                    </span>
                  </span>
                </label>
              ) : null}
              <WizardField label="Notes" optional>
                <input className={wizardInputClass} value={answers.notes} onChange={(e) => set({ notes: e.target.value })} />
              </WizardField>
            </>
          )}

          {step === "review" && (
            <>
              {preview.errors.length > 0 ? (
                <ul className="space-y-1 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
                  {preview.errors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              ) : (
                <dl className="grid gap-2 rounded-xl border border-slate-200 p-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">Capital allowance YA {ya}</dt>
                    <dd className="text-lg font-semibold text-emerald-700">{formatRm(preview.capitalAllowance)}</dd>
                    {preview.businessPct < 100 ? (
                      <dd className="text-xs text-slate-500">
                        {preview.businessPct}% of {formatRm(preview.capitalAllowanceFull)}
                      </dd>
                    ) : null}
                  </div>
                  <div>
                    <dt className="text-slate-500">Depreciation in the accounts</dt>
                    <dd className="font-semibold">{formatRm(preview.depreciation)}</dd>
                    <dd className="text-xs text-slate-500">Book value at year end {formatRm(preview.closingNbv)}</dd>
                  </div>
                  {answers.financing_type !== "cash" ? (
                    <div>
                      <dt className="text-slate-500">Loan interest claimed</dt>
                      <dd className="font-semibold">{formatRm(preview.hpInterestBusiness)}</dd>
                      <dd className="text-xs text-slate-500">Still owed at year end {formatRm(preview.hpClosingLiability)}</dd>
                    </div>
                  ) : null}
                </dl>
              )}
              {[...preview.guidance, ...preview.warnings].length > 0 ? (
                <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
                  {[...preview.guidance, ...preview.warnings].map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-6 py-4">
          <button type="button" onClick={onClose} className="text-sm text-slate-600">
            Cancel
          </button>
          <div className="flex gap-2">
            {stepIndex > 0 ? (
              <button
                type="button"
                onClick={() => setStepIndex((index) => Math.max(index - 1, 0))}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold"
              >
                Back
              </button>
            ) : null}
            {step === "review" ? (
              <button
                type="button"
                disabled={saving || preview.errors.length > 0}
                onClick={() => void save()}
                className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {saving ? "Saving…" : "Save asset"}
              </button>
            ) : (
              <button
                type="button"
                disabled={(step === "owner" && blockedOwner) || (step === "what" && !answers.name.trim())}
                onClick={() => setStepIndex((index) => Math.min(index + 1, steps.length - 1))}
                className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                Next
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
