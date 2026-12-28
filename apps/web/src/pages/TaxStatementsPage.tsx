import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  AccountNotesList,
  DeclarationBlock,
  SelfBilledScheduleTable,
  StatementFootnote,
  StatementHeader,
  StatementSheet,
  StatementTable,
  TrialBalanceTable,
} from "@/components/tax/ProfessionalStatements";
import { SubmissionReviewPanel } from "@/components/tax/SubmissionReviewPanel";
import { useAuth } from "@/hooks/useAuth";
import { useDocumentOps } from "@/hooks/useDocument";
import { useOrganization } from "@/hooks/useOrganization";
import { useSelfBilled } from "@/hooks/useSelfBilled";
import { downloadTaxStatementsPdf } from "@/lib/downloadPdf";
import type { DbDocument } from "@/lib/supabase";
import { formatRm } from "@/lib/taxDashboard";
import type { ReviewDocument } from "@/lib/taxStatementReview";
import {
  buildStatementsFiling,
  currentReviewBusinesses,
  toReviewDocument,
} from "@/lib/taxStatementsFiling";
import {
  statementsPdfDataFromModel,
  toStatementSelfBilledSource,
  type StatementSelfBilledSource,
} from "@/lib/taxStatements";
import { loadTaxState } from "@/lib/taxStorage";
import { statementBankBalanceAtYearEnd } from "@/lib/bank/bankStorage";

const SECTIONS = [
  { id: "profit-and-loss", label: "Profit and loss" },
  { id: "balance-sheet", label: "Balance sheet" },
  { id: "capital-account", label: "Capital account" },
  { id: "trial-balance", label: "Trial balance" },
  { id: "tax-computation", label: "Tax computation" },
  { id: "self-billed", label: "Self-billed expenses" },
  { id: "fixed-assets", label: "Fixed assets" },
  { id: "hire-purchase", label: "Hire purchase" },
  { id: "business-use", label: "Business use" },
  { id: "capital-allowance", label: "Capital allowance" },
  { id: "notes", label: "Notes to the accounts" },
  { id: "declaration", label: "Declaration" },
] as const;

export function TaxStatementsPage() {
  const { user } = useAuth();
  const { orgId, settings } = useOrganization(user?.id);
  const { listInvoices } = useSelfBilled(orgId, settings);
  const { listDocuments } = useDocumentOps(orgId, settings);
  const [selfBilledInvoices, setSelfBilledInvoices] = useState<
    StatementSelfBilledSource[]
  >([]);
  const [docs, setDocs] = useState<ReviewDocument[] | null | undefined>(undefined);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    void listInvoices()
      .then((rows) => setSelfBilledInvoices(rows.map(toStatementSelfBilledSource)))
      .catch(() => setSelfBilledInvoices([]));
  }, [listInvoices]);

  useEffect(() => {
    let cancelled = false;
    void listDocuments()
      .then((rows) => {
        if (!cancelled) setDocs((rows as DbDocument[]).map(toReviewDocument));
      })
      .catch(() => {
        if (!cancelled) setDocs(null);
      });
    return () => {
      cancelled = true;
    };
  }, [listDocuments]);

  const { model, review } = useMemo(
    () =>
      buildStatementsFiling({
        state: loadTaxState(),
        docs: docs ?? null,
        selfBilledInvoices,
        ...currentReviewBusinesses(),
        statementBankBalance: statementBankBalanceAtYearEnd,
      }),
    [selfBilledInvoices, docs],
  );

  const checking = docs === undefined;

  if (!model.applies || !model.statements || !model.pack) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold mb-3">Statements</h1>
        <p className="text-slate-700 mb-6">Statements apply to Form B only.</p>
        <Link to="/" className="text-brand font-medium hover:underline">
          Home
        </Link>
      </div>
    );
  }

  const pack = model.pack;
  const statements = model.statements;
  const draft = checking || !review.ready;

  const handleDownload = async () => {
    const data = statementsPdfDataFromModel(model, review);
    if (!data) return;
    setDownloading(true);
    try {
      await downloadTaxStatementsPdf(
        data,
        data.draft ? `form-b-statements-${model.ya}-DRAFT.pdf` : `form-b-statements-${model.ya}.pdf`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold">Form B statements</h1>
          <p className="text-slate-500 text-sm mt-1">
            YA {model.ya} · Currency MYR
            {model.taxpayerName ? ` · ${model.taxpayerName}` : ""}
            {pack.tradingName ? ` · trading as ${pack.tradingName}` : ""}
          </p>
          <p className="text-sm text-slate-600 mt-2">
            Unaudited accounts, tax computation, notes, and declaration for this
            year of assessment.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="border border-slate-200 bg-white px-4 py-2 rounded-lg font-semibold text-sm hover:bg-slate-50"
          >
            Print
          </button>
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={downloading || checking}
            className={`px-4 py-2 rounded-lg font-semibold text-sm disabled:opacity-60 ${
              draft
                ? "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                : "bg-brand text-white hover:bg-brand-dark"
            }`}
          >
            {downloading
              ? "Downloading…"
              : draft
                ? "Download draft PDF"
                : "Download filing set (PDF)"}
          </button>
        </div>
      </div>

      <SubmissionReviewPanel review={review} checking={checking} />

      <nav className="flex flex-wrap gap-2 no-print">
        {SECTIONS.filter(
          (section) =>
            (section.id !== "hire-purchase" || pack.hirePurchase.length > 0) &&
            (section.id !== "business-use" || pack.usage.length > 0) &&
            (section.id !== "self-billed" || pack.selfBilledExpenses.length > 0),
        ).map((section) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            className="text-xs border border-slate-200 bg-white px-2.5 py-1 rounded-full text-slate-700 hover:bg-slate-50"
          >
            {section.label}
          </a>
        ))}
      </nav>

      {statements.balance_sheet.balanced ? (
        <p className="text-sm text-emerald-700 no-print">
          The balance sheet and trial balance agree to the books.
        </p>
      ) : (
        <p className="text-sm text-amber-700 no-print">
          Balance sheet difference: {formatRm(statements.balance_sheet.difference)}
        </p>
      )}

      {model.businessYear && model.businessYear.totals.unlinked_capital_purchases > 0 ? (
        <p className="text-sm no-print">
          <Link to="/tax/assets" className="text-brand font-medium hover:underline">
            Open the asset register
          </Link>{" "}
          to add capital purchases and claim capital allowance.
        </p>
      ) : null}

      <div className="space-y-8 print:space-y-0">
        <section id="profit-and-loss" className="print:break-after-page">
          <StatementSheet draft={draft}>
            <StatementHeader
              pack={pack}
              title="Trading and profit & loss account"
              subtitle={`For the year ending ${pack.periodEnd}`}
            />
            <StatementTable
              lines={pack.profitAndLoss}
              currentLabel={`YEAR TO DATE\nRM`}
            />
            <StatementFootnote>
              Employment income is excluded from the business profit and loss.
              Expense lines show the business share of each cost. Depreciation
              is charged in the accounts and replaced by capital allowance in
              the tax computation. The notes to the accounts form part of these
              statements.
            </StatementFootnote>
          </StatementSheet>
        </section>

        <section id="balance-sheet" className="print:break-after-page">
          <StatementSheet draft={draft}>
            <StatementHeader
              pack={pack}
              title="Balance sheet"
              subtitle={`As at ${pack.periodEnd}`}
            />
            <StatementTable
              lines={pack.balanceSheet}
              currentLabel={`${pack.periodEnd}\nRM`}
              comparativeLabel={`${pack.comparativePeriodEnd}\nRM`}
            />
            <StatementFootnote>
              Comparative figures are the opening book balances brought forward.
            </StatementFootnote>
          </StatementSheet>
        </section>

        <section id="capital-account" className="print:break-after-page">
          <StatementSheet draft={draft}>
            <StatementHeader
              pack={pack}
              title="Capital account"
              subtitle={`For the year ending ${pack.periodEnd}`}
            />
            <StatementTable
              lines={pack.capitalAccount}
              currentLabel={`YEAR TO DATE\nRM`}
            />
          </StatementSheet>
        </section>

        <section id="trial-balance" className="print:break-after-page">
          <StatementSheet draft={draft}>
            <StatementHeader
              pack={pack}
              title={`Trial balance — as at ${pack.periodEnd}`}
            />
            <TrialBalanceTable trialBalance={pack.trialBalance} />
            <StatementFootnote>
              This trial balance is derived from the cash books. Month-to-date
              columns show December ledger movements.
              {pack.trialBalance.balanced
                ? " Year-to-date debit and credit totals agree."
                : " Year-to-date debit and credit totals do not agree."}
            </StatementFootnote>
          </StatementSheet>
        </section>

        <section id="tax-computation" className="print:break-after-page">
          <StatementSheet draft={draft}>
            <StatementHeader
              pack={pack}
              title={`Tax computation for YA ${pack.ya}`}
              subtitle={`Basis period ${pack.basisPeriod}`}
            />
            <StatementTable
              lines={pack.taxComputation}
              currentLabel="RM"
            />
            <StatementFootnote>
              Working papers for Form B. This is not a licensed tax-agent
              opinion.
            </StatementFootnote>
          </StatementSheet>
        </section>

        {pack.selfBilledExpenses.length > 0 ? (
          <section id="self-billed" className="print:break-after-page">
            <StatementSheet draft={draft}>
              <StatementHeader
                pack={pack}
                title="Self-billed expense schedule"
                subtitle={`For the year ending ${pack.periodEnd}`}
              />
              <SelfBilledScheduleTable rows={pack.selfBilledExpenses} />
              <StatementFootnote>
                This schedule keeps the self-billed invoice reference with the
                supplier and description. The profit and loss account shows the
                description only.
              </StatementFootnote>
            </StatementSheet>
          </section>
        ) : null}

        <section id="fixed-assets" className="print:break-after-page">
          <StatementSheet draft={draft}>
            <StatementHeader
              pack={pack}
              title={`Fixed asset listing for year ${pack.ya}`}
            />
            <StatementTable
              lines={pack.fixedAssets}
              currentLabel={`NET BOOK VALUE\nRM`}
            />
          </StatementSheet>
        </section>

        {pack.hirePurchase.length > 0 ? (
          <section id="hire-purchase" className="print:break-after-page">
            <StatementSheet draft={draft}>
              <StatementHeader
                pack={pack}
                title="Hire purchase schedule"
                subtitle={`For the year ending ${pack.periodEnd}`}
              />
              <StatementTable lines={pack.hirePurchase} currentLabel="RM" />
              <StatementFootnote>
                Only the interest part of each instalment is an expense. The
                principal part reduces the amount owed.
              </StatementFootnote>
            </StatementSheet>
          </section>
        ) : null}

        {pack.usage.length > 0 ? (
          <section id="business-use" className="print:break-after-page">
            <StatementSheet draft={draft}>
              <StatementHeader
                pack={pack}
                title="Business use schedule"
                subtitle={`For the year ending ${pack.periodEnd}`}
              />
              <StatementTable lines={pack.usage} currentLabel="RM" />
              <StatementFootnote>
                Keep the mileage log or other basis for each percentage for
                seven years.
              </StatementFootnote>
            </StatementSheet>
          </section>
        ) : null}

        <section id="capital-allowance" className="print:break-after-page">
          <StatementSheet draft={draft}>
            <StatementHeader
              pack={pack}
              title="Schedule CA"
              subtitle={`Capital allowance summary for YA ${pack.ya}`}
            />
            <p className="text-xs mb-4">BASIS PERIOD {pack.basisPeriod}</p>
            <StatementTable
              lines={pack.capitalAllowance}
              currentLabel="RM"
            />
            <StatementFootnote>
              Working papers for Form B. These statements are not a statutory
              audit opinion.
            </StatementFootnote>
          </StatementSheet>
        </section>

        <section id="notes" className="print:break-after-page">
          <StatementSheet draft={draft}>
            <StatementHeader
              pack={pack}
              title="Notes to the accounts"
              subtitle={`For the year ending ${pack.periodEnd}`}
            />
            <AccountNotesList notes={pack.accountNotes} />
          </StatementSheet>
        </section>

        <section id="declaration">
          <StatementSheet draft={draft}>
            <StatementHeader pack={pack} title="Proprietor's declaration" />
            <DeclarationBlock paragraphs={pack.declaration} name={pack.entityName} />
          </StatementSheet>
        </section>
      </div>
    </div>
  );
}
