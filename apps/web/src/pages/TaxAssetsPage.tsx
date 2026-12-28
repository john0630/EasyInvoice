import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  assetYearSummary,
  profileUsage,
  splitLine,
  usageYearPct,
  validateUsageYear,
  type AssetDisposalKind,
  type TaxAsset,
  type UsageProfile,
  type UsageProfileKind,
  type UsageYear,
} from "@easy-invoice/tax";
import { AssetAssistant } from "@/components/tax/AssetAssistant";
import { WizardField, WizardHelp, wizardInputClass } from "@/components/tax/TaxWizardUi";
import { useAuth } from "@/hooks/useAuth";
import { useBackdropClose } from "@/hooks/useBackdropClose";
import { useOrganization } from "@/hooks/useOrganization";
import { useSelfBilled } from "@/hooks/useSelfBilled";
import type { AssetAssistantAnswers } from "@/lib/taxAssetAssistant";
import {
  statementExpenseDescription,
  toStatementSelfBilledSource,
  type StatementSelfBilledSource,
} from "@/lib/taxStatements";
import {
  PROFILE_KIND_OPTIONS,
  assetClassLabel,
  profileKindLabel,
} from "@/lib/taxAssetLabels";
import { upsertUsageYear } from "@/lib/taxAssetRecords";
import { formatRm } from "@/lib/taxDashboard";
import { DEFAULT_YA, parseAmount } from "@/lib/taxProfileDefaults";
import {
  deleteTaxAsset,
  loadTaxState,
  saveTaxAsset,
  saveUsageProfile,
} from "@/lib/taxStorage";

type Tab = "assets" | "profiles";

function emptyUsageYear(ya: number): UsageYear {
  return {
    ya,
    method: "declared",
    business_pct: 100,
    odometer_start: null,
    odometer_end: null,
    business_km: null,
    basis_note: "",
    vault_file_id: null,
  };
}

function DisposalDialog({
  asset,
  onClose,
  onSaved,
}: {
  asset: TaxAsset;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(asset.disposal?.date ?? `${DEFAULT_YA}-12-31`);
  const [proceeds, setProceeds] = useState(asset.disposal?.proceeds ?? 0);
  const [kind, setKind] = useState<AssetDisposalKind>(asset.disposal?.kind ?? "sold");
  const [saving, setSaving] = useState(false);

  const backdrop = useBackdropClose(onClose);

  const save = async (disposal: TaxAsset["disposal"]) => {
    if (disposal && disposal.date < asset.acquired_on) {
      toast.error("Disposal date cannot be before the purchase date.");
      return;
    }
    setSaving(true);
    try {
      await saveTaxAsset({ ...asset, disposal });
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 px-4" {...backdrop}>
      <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
        <h2 className="text-lg font-semibold">Sold or scrapped: {asset.name}</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {(["sold", "scrapped", "written_off"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setKind(value)}
              className={`rounded-lg border px-3 py-2 text-sm ${kind === value ? "border-brand bg-blue-50" : "border-slate-200"}`}
            >
              {value === "sold" ? "Sold / traded in" : value === "scrapped" ? "Scrapped" : "Lost / written off"}
            </button>
          ))}
        </div>
        <WizardField label="Date">
          <input type="date" className={wizardInputClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </WizardField>
        <WizardField label="Amount received (MYR)" hint="Sale price, trade-in value, or insurance payout. 0 if scrapped for nothing.">
          <input type="number" min={0} step={0.01} className={wizardInputClass} value={proceeds || ""} onChange={(e) => setProceeds(parseAmount(e.target.value))} />
        </WizardField>
        <p className="text-xs text-slate-500">
          The app works out the balancing allowance or charge for tax and the
          gain or loss in the accounts. No capital allowance is given in the
          year of disposal.
        </p>
        <div className="flex justify-between">
          {asset.disposal ? (
            <button type="button" disabled={saving} className="text-sm text-red-600" onClick={() => void save(null)}>
              Undo disposal
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void save({ date, proceeds, kind })}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function UsageYearEditor({
  profile,
  ya,
  onSaved,
}: {
  profile: UsageProfile;
  ya: number;
  onSaved: () => void;
}) {
  const current = profile.years.find((item) => item.ya === ya);
  const previous = [...profile.years].reverse().find((item) => item.ya < ya);
  const [entry, setEntry] = useState<UsageYear>(
    current ?? (previous ? { ...previous, ya, odometer_start: previous.odometer_end, odometer_end: null, business_km: null } : emptyUsageYear(ya)),
  );
  const [saving, setSaving] = useState(false);
  const errors = validateUsageYear(entry);
  const set = (patch: Partial<UsageYear>) => setEntry((value) => ({ ...value, ...patch }));
  const num = (value: string) => (value === "" ? null : parseAmount(value));

  const save = async () => {
    if (errors.length > 0) return;
    setSaving(true);
    try {
      const pct = usageYearPct(entry);
      await saveUsageProfile(upsertUsageYear(profile, { ...entry, business_pct: pct }));
      toast.success(`${profile.name}: ${pct}% business use for YA ${ya}`);
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-4">
      <div className="flex gap-2">
        {(["declared", "odometer"] as const).map((method) => (
          <button
            key={method}
            type="button"
            onClick={() => set({ method })}
            className={`rounded-lg border px-3 py-1.5 text-sm ${entry.method === method ? "border-brand bg-white" : "border-slate-200"}`}
          >
            {method === "declared" ? "Percentage" : "Mileage log"}
          </button>
        ))}
      </div>
      {entry.method === "declared" ? (
        <WizardField label="Business share (%)">
          <input type="number" min={0} max={100} className={wizardInputClass} value={entry.business_pct} onChange={(e) => set({ business_pct: Math.min(parseAmount(e.target.value), 100) })} />
        </WizardField>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <WizardField label="Odometer 1 Jan">
            <input type="number" min={0} className={wizardInputClass} value={entry.odometer_start ?? ""} onChange={(e) => set({ odometer_start: num(e.target.value) })} />
          </WizardField>
          <WizardField label="Odometer 31 Dec">
            <input type="number" min={0} className={wizardInputClass} value={entry.odometer_end ?? ""} onChange={(e) => set({ odometer_end: num(e.target.value) })} />
          </WizardField>
          <WizardField label="Business km">
            <input type="number" min={0} className={wizardInputClass} value={entry.business_km ?? ""} onChange={(e) => set({ business_km: num(e.target.value) })} />
          </WizardField>
        </div>
      )}
      <WizardField label="Basis" hint="How you worked it out, for your records." optional>
        <input className={wizardInputClass} value={entry.basis_note} onChange={(e) => set({ basis_note: e.target.value })} />
      </WizardField>
      {errors.length > 0 ? <p className="text-xs text-red-700">{errors.join(" ")}</p> : (
        <p className="text-sm text-slate-600">Business share: <strong>{usageYearPct(entry)}%</strong></p>
      )}
      <button
        type="button"
        disabled={saving || errors.length > 0}
        onClick={() => void save()}
        className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
      >
        Save YA {ya}
      </button>
    </div>
  );
}

export function TaxAssetsPage() {
  const ya = DEFAULT_YA;
  const { user } = useAuth();
  const { orgId, settings } = useOrganization(user?.id);
  const { listInvoices } = useSelfBilled(orgId, settings);
  const [selfBilledInvoices, setSelfBilledInvoices] = useState<StatementSelfBilledSource[]>([]);
  useEffect(() => {
    void listInvoices()
      .then((rows) => setSelfBilledInvoices(rows.map(toStatementSelfBilledSource)))
      .catch(() => setSelfBilledInvoices([]));
  }, [listInvoices]);
  const [version, setVersion] = useState(0);
  const state = useMemo(() => loadTaxState(), [version]);
  const refresh = () => setVersion((value) => value + 1);
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(searchParams.get("tab") === "profiles" ? "profiles" : "assets");
  const [assistant, setAssistant] = useState<{ asset?: TaxAsset; prefill?: Partial<AssetAssistantAnswers> } | null>(null);
  const [disposing, setDisposing] = useState<TaxAsset | null>(null);
  const [editingProfile, setEditingProfile] = useState<string | null>(null);
  const [newProfileKind, setNewProfileKind] = useState<UsageProfileKind>("phone");
  const [newProfileName, setNewProfileName] = useState("");

  const summary = useMemo(
    () => assetYearSummary(state.assets, state.usageProfiles, state.ledger, ya),
    [state, ya],
  );
  const unlinked = state.ledger.filter(
    (line) => line.ya === ya && line.kind === "capital_purchase" && !line.asset_id,
  );
  const outsideRegister = state.assets.filter(
    (asset) => asset.ownership === "spouse_or_family" || asset.ownership === "sdn_bhd",
  );

  const removeAsset = async (asset: TaxAsset) => {
    const linked = state.ledger.filter((line) => line.asset_id === asset.id).length;
    const message = linked
      ? `Delete ${asset.name}? ${linked} ledger line(s) linked to it stay on the ledger and stop counting towards this asset.`
      : `Delete ${asset.name}?`;
    if (!window.confirm(message)) return;
    try {
      await deleteTaxAsset(asset.id);
      for (const profile of state.usageProfiles.filter((item) => item.asset_id === asset.id)) {
        await saveUsageProfile({ ...profile, asset_id: null });
      }
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete");
    }
  };

  const addProfile = async () => {
    const name = newProfileName.trim() || profileKindLabel(newProfileKind);
    const profile: UsageProfile = {
      id: crypto.randomUUID(),
      name,
      kind: newProfileKind,
      asset_id: null,
      years: [],
    };
    try {
      await saveUsageProfile(profile);
      setNewProfileName("");
      setEditingProfile(profile.id);
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Assets and business use</h1>
          <p className="mt-1 text-sm text-slate-500">YA {ya} · Form B</p>
        </div>
        <button
          type="button"
          onClick={() => setAssistant({})}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          Add an asset
        </button>
      </div>

      <WizardHelp title="Why keep an asset register?">
        Cars, laptops, machines, and furniture are not expenses in the year you
        buy them. The register spreads their cost as depreciation in your
        accounts and claims capital allowance for tax, including the part of
        hire purchase you paid. Usage profiles split shared costs, such as a
        car or phone used for both work and family, so you claim the business
        share and nothing more.
      </WizardHelp>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Capital allowance", summary.capital_allowance_claimable],
          ["Depreciation", summary.depreciation],
          ["Book value 31 Dec", summary.closing_nbv],
          ["Loans still owed", summary.hp_closing_liability],
        ].map(([label, amount]) => (
          <div key={label as string} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="text-lg font-semibold">{formatRm(amount as number)}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        {(
          [
            ["assets", `Asset register (${state.assets.length})`],
            ["profiles", `Usage profiles (${state.usageProfiles.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === id ? "border-brand text-brand" : "border-transparent text-slate-500"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "assets" && (
        <div className="space-y-4">
          {unlinked.length > 0 ? (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <h2 className="text-sm font-semibold text-amber-900">
                Capital purchases not in the register yet
              </h2>
              <p className="mt-1 text-xs text-amber-800">
                These earn no capital allowance until they are added.
              </p>
              <ul className="mt-3 space-y-2">
                {unlinked.map((line) => {
                  const description = statementExpenseDescription(
                    { ...line, kind: "business_expense" },
                    selfBilledInvoices,
                  );
                  return (
                  <li key={line.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>
                      {line.date} · {description}
                      {description !== line.description ? (
                        <span className="text-xs text-amber-800"> ({line.description})</span>
                      ) : null}{" "}
                      · {formatRm(line.amount)}
                    </span>
                    <button
                      type="button"
                      className="font-medium text-brand"
                      onClick={() =>
                        setAssistant({
                          prefill: {
                            name: description,
                            cost: line.amount,
                            acquired_on: line.date,
                            source_ledger_line_id: line.id,
                          },
                        })
                      }
                    >
                      Add to register
                    </button>
                  </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {state.assets.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
              No assets yet. Add your car, laptop, phone, or equipment used in the business.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Asset</th>
                    <th className="px-4 py-2">Bought</th>
                    <th className="px-4 py-2 text-right">Cost</th>
                    <th className="px-4 py-2 text-right">Business</th>
                    <th className="px-4 py-2 text-right">Capital allowance</th>
                    <th className="px-4 py-2 text-right">Book value</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {state.assets.map((asset) => {
                    const row = summary.rows.find((item) => item.asset.id === asset.id);
                    const warnings = summary.warnings.filter((item) => item.asset_id === asset.id);
                    const excluded = outsideRegister.includes(asset);
                    return (
                      <tr key={asset.id} className="border-t border-slate-100 align-top">
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{asset.name}</p>
                          <p className="text-xs text-slate-500">
                            {assetClassLabel(asset.asset_class)}
                            {asset.financing.type === "hire_purchase" ? " · Hire purchase" : asset.financing.type === "bank_loan" ? " · Bank loan" : ""}
                            {asset.disposal ? ` · Disposed ${asset.disposal.date}` : ""}
                          </p>
                          {excluded ? (
                            <p className="mt-1 text-xs text-red-700">Not your business asset, so nothing is claimed.</p>
                          ) : null}
                          {warnings.map((warning) => (
                            <p key={warning.message} className="mt-1 text-xs text-amber-700">{warning.message}</p>
                          ))}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{asset.acquired_on}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatRm(asset.cost)}</td>
                        <td className="px-4 py-3 text-right">
                          {row ? `${row.business_pct}%` : "—"}
                          {row && !row.business_pct_confirmed ? (
                            <span className="block text-xs text-amber-700">Confirm for YA {ya}</span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatRm(row?.capital_allowance?.claimable ?? 0)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatRm(row?.depreciation?.closing_nbv ?? 0)}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button type="button" className="text-brand" onClick={() => setAssistant({ asset })}>Edit</button>
                          <button type="button" className="ml-3 text-slate-600" onClick={() => setDisposing(asset)}>
                            {asset.disposal ? "Disposal" : "Sold?"}
                          </button>
                          <button type="button" className="ml-3 text-red-600" onClick={() => void removeAsset(asset)}>Delete</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-slate-500">
            See the full working on the{" "}
            <Link to="/tax/statements#capital-allowance" className="text-brand">Schedule CA</Link> and{" "}
            <Link to="/tax/statements#fixed-assets" className="text-brand">fixed asset listing</Link>.
          </p>
        </div>
      )}

      {tab === "profiles" && (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Link each shared cost on the ledger (petrol, phone bill, broadband)
            to a profile. Only the business share is claimed; the rest is
            treated as money you took for yourself.
          </p>
          {state.usageProfiles.map((profile) => {
            const usage = profileUsage(profile, ya);
            const asset = state.assets.find((item) => item.id === profile.asset_id);
            let gross = 0;
            let business = 0;
            let count = 0;
            for (const line of state.ledger) {
              if (line.ya !== ya || line.kind !== "business_expense") continue;
              const split = splitLine(line, state.usageProfiles);
              if (split.profile_id !== profile.id) continue;
              gross += line.amount;
              business += split.business_amount;
              count += 1;
            }
            return (
              <div key={profile.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900">{profile.name}</p>
                    <p className="text-xs text-slate-500">
                      {profileKindLabel(profile.kind)}
                      {asset ? ` · linked to ${asset.name}` : ""}
                      {count > 0 ? ` · ${count} ledger line(s): ${formatRm(gross)}, business ${formatRm(business)}` : " · no ledger lines linked yet"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-semibold">{usage.pct}%</p>
                    {!usage.confirmed ? (
                      <p className="text-xs text-amber-700">Not confirmed for YA {ya}</p>
                    ) : null}
                    <button
                      type="button"
                      className="text-sm text-brand"
                      onClick={() => setEditingProfile(editingProfile === profile.id ? null : profile.id)}
                    >
                      {editingProfile === profile.id ? "Close" : `Set YA ${ya}`}
                    </button>
                  </div>
                </div>
                {editingProfile === profile.id ? (
                  <UsageYearEditor
                    profile={profile}
                    ya={ya}
                    onSaved={() => {
                      setEditingProfile(null);
                      refresh();
                    }}
                  />
                ) : null}
              </div>
            );
          })}
          <section className="rounded-xl border border-dashed border-slate-300 p-4">
            <h2 className="text-sm font-semibold">Add a usage profile</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {PROFILE_KIND_OPTIONS.filter((option) => option.id !== "vehicle" && option.id !== "laptop").map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setNewProfileKind(option.id)}
                  className={`rounded-lg border px-3 py-2 text-left text-sm ${newProfileKind === option.id ? "border-brand bg-blue-50" : "border-slate-200"}`}
                >
                  <span className="block font-medium">{option.label}</span>
                  <span className="block text-xs text-slate-500">{option.hint}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                className={`${wizardInputClass} max-w-xs`}
                placeholder={profileKindLabel(newProfileKind)}
                value={newProfileName}
                onChange={(e) => setNewProfileName(e.target.value)}
              />
              <button type="button" onClick={() => void addProfile()} className="rounded-lg border border-brand px-4 py-2 text-sm font-semibold text-brand">
                Add profile
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Vehicle and laptop profiles are created when you add the asset.
            </p>
          </section>
        </div>
      )}

      {assistant ? (
        <AssetAssistant
          ya={ya}
          state={state}
          editAsset={assistant.asset}
          prefill={assistant.prefill}
          onClose={() => setAssistant(null)}
          onSaved={() => {
            setAssistant(null);
            refresh();
          }}
        />
      ) : null}
      {disposing ? (
        <DisposalDialog
          asset={disposing}
          onClose={() => setDisposing(null)}
          onSaved={() => {
            setDisposing(null);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}
