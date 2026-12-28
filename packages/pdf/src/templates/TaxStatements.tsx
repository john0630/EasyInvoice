import type { ReactNode } from "react";
import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";

export type StatementPdfLine = {
  label: string;
  current: number | null;
  comparative: number | null;
  kind: "section" | "item" | "subtotal" | "total" | "grand" | "note";
  indent?: number;
};

export type TrialBalancePdfRow = {
  code: string;
  description: string;
  ytdDebit: number;
  ytdCredit: number;
  mtdDebit: number;
  mtdCredit: number;
};

export type StatementPackPdf = {
  entityName: string;
  tin: string;
  ya: number;
  basisPeriod: string;
  periodEnd: string;
  comparativePeriodEnd: string;
  profitAndLoss: StatementPdfLine[];
  balanceSheet: StatementPdfLine[];
  capitalAccount: StatementPdfLine[];
  trialBalance: {
    rows: TrialBalancePdfRow[];
    ytdDebit: number;
    ytdCredit: number;
    mtdDebit: number;
    mtdCredit: number;
    balanced: boolean;
  };
  taxComputation: StatementPdfLine[];
  capitalAllowance: StatementPdfLine[];
  fixedAssets: StatementPdfLine[];
  hirePurchase?: StatementPdfLine[];
  usage?: StatementPdfLine[];
  selfBilledExpenses: {
    date: string;
    reference: string;
    supplier: string;
    description: string;
    amount: number;
  }[];
  complianceNotes: string[];
  tradingName: string;
  identityNumber: string;
  accountNotes: { title: string; paragraphs: string[]; items?: string[] }[];
  declaration: string[];
};

export type TaxStatementsPdfData = {
  ya: number;
  taxpayerName: string;
  tin: string;
  currency: string;
  pack: StatementPackPdf;
  balanced: boolean;
  difference: number;
  /** Every page carries a draft banner while anything blocks filing. */
  draft: boolean;
  outstanding: string[];
  toCheck: string[];
};

export const DRAFT_BANNER = "DRAFT – NOT FOR SUBMISSION";

const styles = StyleSheet.create({
  page: {
    paddingTop: 36,
    paddingBottom: 48,
    paddingHorizontal: 40,
    fontSize: 9,
    fontFamily: "Helvetica",
    color: "#111",
  },
  entity: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
    textTransform: "uppercase",
  },
  tin: { fontSize: 8, textAlign: "center", marginTop: 2 },
  title: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
    marginTop: 6,
    textTransform: "uppercase",
  },
  subtitle: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
    marginTop: 3,
    marginBottom: 14,
    textTransform: "uppercase",
  },
  headerRow: {
    flexDirection: "row",
    marginBottom: 6,
  },
  colLabel: { flex: 1 },
  colAmount: { width: 78, textAlign: "right", fontFamily: "Helvetica-Bold" },
  section: {
    marginTop: 10,
    marginBottom: 3,
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
  },
  row: { flexDirection: "row", paddingVertical: 1.5 },
  itemLabel: { flex: 1 },
  amount: { width: 78, textAlign: "right" },
  bold: { fontFamily: "Helvetica-Bold" },
  subtotal: {
    borderTopWidth: 1,
    borderTopColor: "#111",
    marginTop: 2,
    paddingTop: 2,
  },
  total: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#111",
    marginTop: 2,
    paddingVertical: 2,
  },
  grand: {
    borderTopWidth: 1,
    borderBottomWidth: 2,
    borderColor: "#111",
    marginTop: 2,
    paddingVertical: 2,
  },
  note: { marginTop: 12, fontSize: 8, color: "#444" },
  footer: { marginTop: 16, fontSize: 8, color: "#444" },
  tbHeader: {
    flexDirection: "row",
    borderBottomWidth: 1.5,
    borderBottomColor: "#111",
    paddingBottom: 3,
    marginBottom: 3,
    fontFamily: "Helvetica-Bold",
    fontSize: 7,
  },
  tbRow: { flexDirection: "row", paddingVertical: 1.5, fontSize: 7 },
  tbCode: { width: 52 },
  tbDesc: { flex: 1, paddingRight: 4 },
  tbAmt: { width: 58, textAlign: "right" },
  tbTotal: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderBottomWidth: 2,
    borderColor: "#111",
    marginTop: 4,
    paddingVertical: 3,
    fontFamily: "Helvetica-Bold",
    fontSize: 7,
  },
  draftBanner: {
    position: "absolute",
    top: 12,
    left: 40,
    right: 40,
    paddingVertical: 3,
    backgroundColor: "#fde8e8",
    color: "#b91c1c",
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
    textAlign: "center",
    letterSpacing: 1,
  },
  pageFooter: {
    position: "absolute",
    bottom: 20,
    left: 40,
    right: 40,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7,
    color: "#666",
  },
  coverTitle: {
    fontSize: 16,
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
    marginTop: 60,
  },
  coverSubtitle: { fontSize: 10, textAlign: "center", marginTop: 6, color: "#444" },
  coverTable: { marginTop: 36, borderTopWidth: 1, borderColor: "#111" },
  coverRow: {
    flexDirection: "row",
    paddingVertical: 4,
    borderBottomWidth: 0.5,
    borderColor: "#bbb",
  },
  coverLabel: { width: 150, color: "#444" },
  coverValue: { flex: 1, fontFamily: "Helvetica-Bold" },
  contentsTitle: { marginTop: 28, marginBottom: 4, fontFamily: "Helvetica-Bold", fontSize: 9 },
  contentsItem: { paddingVertical: 1.5 },
  statusBox: { marginTop: 24, padding: 8, borderWidth: 1 },
  statusTitle: { fontFamily: "Helvetica-Bold", fontSize: 9, marginBottom: 4 },
  listItem: { flexDirection: "row", paddingVertical: 1.5 },
  listBullet: { width: 12 },
  listText: { flex: 1 },
  noteTitle: { marginTop: 12, marginBottom: 3, fontFamily: "Helvetica-Bold", fontSize: 9 },
  paragraph: { marginBottom: 4, lineHeight: 1.4 },
  signatureRow: { flexDirection: "row", marginTop: 48 },
  signatureBlock: { flex: 1, borderTopWidth: 1, borderColor: "#111", paddingTop: 4 },
  signatureSpacer: { width: 40 },
});

function formatAmount(amount: number | null, blankZero = false): string {
  if (amount == null) return "";
  if (blankZero && amount === 0) return "";
  const formatted = Math.abs(amount).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `(${formatted})` : formatted;
}

function Header({
  pack,
  title,
  subtitle,
}: {
  pack: StatementPackPdf;
  title: string;
  subtitle?: string;
}) {
  return (
    <View>
      <Text style={styles.entity}>{pack.entityName}</Text>
      {pack.tradingName ? (
        <Text style={styles.tin}>TRADING AS {pack.tradingName.toUpperCase()}</Text>
      ) : null}
      {pack.tin ? <Text style={styles.tin}>TAX FILE NO: {pack.tin}</Text> : null}
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : <View style={{ marginBottom: 14 }} />}
    </View>
  );
}

function StatementRows({
  lines,
  currentLabel,
  comparativeLabel,
}: {
  lines: StatementPdfLine[];
  currentLabel: string;
  comparativeLabel?: string;
}) {
  return (
    <View>
      <View style={styles.headerRow}>
        <Text style={styles.colLabel} />
        <Text style={styles.colAmount}>{currentLabel}</Text>
        {comparativeLabel ? (
          <Text style={styles.colAmount}>{comparativeLabel}</Text>
        ) : null}
      </View>
      {lines.map((row, index) => {
        if (row.kind === "note") {
          return (
            <Text key={`${row.label}-${index}`} style={styles.note}>
              {row.label}
            </Text>
          );
        }
        if (row.kind === "section") {
          return (
            <Text key={`${row.label}-${index}`} style={styles.section}>
              {row.label}
            </Text>
          );
        }
        const emphasis =
          row.kind === "grand"
            ? styles.grand
            : row.kind === "total"
              ? styles.total
              : row.kind === "subtotal"
                ? styles.subtotal
                : undefined;
        const weight = row.kind === "item" ? undefined : styles.bold;
        return (
          <View key={`${row.label}-${index}`} style={[styles.row, emphasis ?? {}]}>
            <Text
              style={[
                styles.itemLabel,
                row.indent ? { paddingLeft: 14 * row.indent } : {},
                weight ?? {},
              ]}
            >
              {row.label}
            </Text>
            <Text style={[styles.amount, weight ?? {}]}>
              {formatAmount(row.current)}
            </Text>
            {comparativeLabel ? (
              <Text style={[styles.amount, weight ?? {}]}>
                {formatAmount(row.comparative)}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function StatementPage({
  data,
  children,
}: {
  data: TaxStatementsPdfData;
  children: ReactNode;
}) {
  return (
    <Page size="A4" style={styles.page} wrap>
      {data.draft ? (
        <Text style={styles.draftBanner} fixed>
          {DRAFT_BANNER}
        </Text>
      ) : null}
      {children}
      <View style={styles.pageFooter} fixed>
        <Text>
          {data.taxpayerName || data.pack.entityName} · YA {data.ya}
          {data.draft ? " · DRAFT" : ""}
        </Text>
        <Text
          render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
        />
      </View>
    </Page>
  );
}

function BulletList({ items, bullet = "•" }: { items: string[]; bullet?: string }) {
  return (
    <View>
      {items.map((item, index) => (
        <View key={`${item}-${index}`} style={styles.listItem} wrap={false}>
          <Text style={styles.listBullet}>{bullet === "#" ? `${index + 1}.` : bullet}</Text>
          <Text style={styles.listText}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

function CoverPage({ data, contents }: { data: TaxStatementsPdfData; contents: string[] }) {
  const pack = data.pack;
  const rows: [string, string][] = [
    ["Taxpayer", data.taxpayerName || pack.entityName],
    ["Trading as", pack.tradingName || "—"],
    ["Identity number", pack.identityNumber || "—"],
    ["Tax file number", pack.tin || "—"],
    ["Year of assessment", String(pack.ya)],
    ["Basis period", pack.basisPeriod],
    ["Currency", data.currency],
  ];
  return (
    <StatementPage data={data}>
      <Text style={styles.coverTitle}>Financial statements and tax computation</Text>
      <Text style={styles.coverSubtitle}>
        Form B · Year of assessment {pack.ya} · For the year ending {pack.periodEnd}
      </Text>
      <View style={styles.coverTable}>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.coverRow}>
            <Text style={styles.coverLabel}>{label}</Text>
            <Text style={styles.coverValue}>{value}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.contentsTitle}>Contents</Text>
      {contents.map((item, index) => (
        <Text key={item} style={styles.contentsItem}>
          {index + 1}. {item}
        </Text>
      ))}

      {data.draft ? (
        <View style={[styles.statusBox, { borderColor: "#b91c1c" }]}>
          <Text style={[styles.statusTitle, { color: "#b91c1c" }]}>
            Draft: not ready to file
          </Text>
          {data.outstanding.length > 0 ? (
            <>
              <Text style={styles.paragraph}>Resolve these before filing:</Text>
              <BulletList items={data.outstanding} bullet="#" />
            </>
          ) : null}
          {data.toCheck.length > 0 ? (
            <>
              <Text style={[styles.paragraph, { marginTop: 6 }]}>Also check:</Text>
              <BulletList items={data.toCheck} />
            </>
          ) : null}
        </View>
      ) : (
        <View style={[styles.statusBox, { borderColor: "#15803d" }]}>
          <Text style={[styles.statusTitle, { color: "#15803d" }]}>Prepared for filing</Text>
          <Text style={styles.paragraph}>
            The submission review found nothing blocking. Sign the declaration
            before filing and keep this set with the supporting records.
          </Text>
        </View>
      )}
    </StatementPage>
  );
}

function NotesPage({ data }: { data: TaxStatementsPdfData }) {
  const pack = data.pack;
  return (
    <StatementPage data={data}>
      <Header
        pack={pack}
        title="Notes to the accounts"
        subtitle={`For the year ending ${pack.periodEnd}`}
      />
      {pack.accountNotes.map((note, index) => (
        <View key={note.title}>
          <Text style={styles.noteTitle} minPresenceAhead={40}>
            {index + 1}. {note.title}
          </Text>
          {note.paragraphs.map((paragraph) => (
            <Text key={paragraph} style={styles.paragraph}>
              {paragraph}
            </Text>
          ))}
          {note.items && note.items.length > 0 ? <BulletList items={note.items} /> : null}
        </View>
      ))}
    </StatementPage>
  );
}

function DeclarationPage({ data }: { data: TaxStatementsPdfData }) {
  const pack = data.pack;
  return (
    <StatementPage data={data}>
      <Header pack={pack} title="Declaration by the taxpayer" />
      {pack.declaration.map((paragraph) => (
        <Text key={paragraph} style={styles.paragraph}>
          {paragraph}
        </Text>
      ))}
      <View style={styles.signatureRow} wrap={false}>
        <View style={styles.signatureBlock}>
          <Text>Signature</Text>
          <Text style={{ marginTop: 2, fontFamily: "Helvetica-Bold" }}>
            {data.taxpayerName || pack.entityName}
          </Text>
          {pack.identityNumber ? <Text>{pack.identityNumber}</Text> : null}
        </View>
        <View style={styles.signatureSpacer} />
        <View style={styles.signatureBlock}>
          <Text>Date</Text>
        </View>
      </View>
    </StatementPage>
  );
}

function TrialBalancePage({ data }: { data: TaxStatementsPdfData }) {
  const pack = data.pack;
  const tb = pack.trialBalance;
  return (
    <StatementPage data={data}>
      <Header pack={pack} title={`Trial balance — as at ${pack.periodEnd}`} />
      <View style={styles.tbHeader}>
        <Text style={styles.tbCode}>A/C No.</Text>
        <Text style={styles.tbDesc}>Description</Text>
        <Text style={styles.tbAmt}>YTD-Debit</Text>
        <Text style={styles.tbAmt}>YTD-Credit</Text>
        <Text style={styles.tbAmt}>MTD-Debit</Text>
        <Text style={styles.tbAmt}>MTD-Credit</Text>
      </View>
      {tb.rows.map((row) => (
        <View key={`${row.code}-${row.description}`} style={styles.tbRow}>
          <Text style={styles.tbCode}>{row.code}</Text>
          <Text style={styles.tbDesc}>{row.description}</Text>
          <Text style={styles.tbAmt}>{formatAmount(row.ytdDebit, true)}</Text>
          <Text style={styles.tbAmt}>{formatAmount(row.ytdCredit, true)}</Text>
          <Text style={styles.tbAmt}>{formatAmount(row.mtdDebit, true)}</Text>
          <Text style={styles.tbAmt}>{formatAmount(row.mtdCredit, true)}</Text>
        </View>
      ))}
      <View style={styles.tbTotal}>
        <Text style={styles.tbCode} />
        <Text style={styles.tbDesc}>TOTAL</Text>
        <Text style={styles.tbAmt}>{formatAmount(tb.ytdDebit)}</Text>
        <Text style={styles.tbAmt}>{formatAmount(tb.ytdCredit)}</Text>
        <Text style={styles.tbAmt}>{formatAmount(tb.mtdDebit)}</Text>
        <Text style={styles.tbAmt}>{formatAmount(tb.mtdCredit)}</Text>
      </View>
      <Text style={styles.footer}>
        Derived from the cash books. Month-to-date columns show December ledger
        movements.
        {tb.balanced
          ? " Year-to-date debit and credit totals agree."
          : " Year-to-date debit and credit totals do not agree."}
      </Text>
    </StatementPage>
  );
}

export function TaxStatementsPdf({ data }: { data: TaxStatementsPdfData }) {
  const pack = data.pack;
  const contents = [
    "Trading and profit & loss account",
    "Balance sheet",
    "Capital account",
    "Trial balance",
    `Tax computation for YA ${pack.ya}`,
    pack.selfBilledExpenses.length > 0 ? "Self-billed expense schedule" : null,
    "Fixed asset listing",
    pack.hirePurchase && pack.hirePurchase.length > 0 ? "Hire purchase schedule" : null,
    pack.usage && pack.usage.length > 0 ? "Business use schedule" : null,
    "Schedule CA (capital allowance)",
    pack.accountNotes.length > 0 ? "Notes to the accounts" : null,
    "Declaration by the taxpayer",
  ].filter((item): item is string => item != null);

  return (
    <Document>
      <CoverPage data={data} contents={contents} />

      <StatementPage data={data}>
        <Header
          pack={pack}
          title="Trading and profit & loss account"
          subtitle={`For the year ending ${pack.periodEnd}`}
        />
        <StatementRows
          lines={pack.profitAndLoss}
          currentLabel="YEAR TO DATE RM"
        />
        <Text style={styles.footer}>
          Employment income is excluded from the business profit and loss.
          Unaudited management accounts prepared from the cash books.
        </Text>
      </StatementPage>

      <StatementPage data={data}>
        <Header
          pack={pack}
          title="Balance sheet"
          subtitle={`As at ${pack.periodEnd}`}
        />
        <StatementRows
          lines={pack.balanceSheet}
          currentLabel={`${pack.periodEnd} RM`}
          comparativeLabel={`${pack.comparativePeriodEnd} RM`}
        />
        <Text style={styles.footer}>
          Comparative figures are the opening book balances brought forward.
          {data.balanced
            ? ""
            : ` Balance sheet difference: ${formatAmount(data.difference)}.`}
        </Text>
      </StatementPage>

      <StatementPage data={data}>
        <Header
          pack={pack}
          title="Capital account"
          subtitle={`For the year ending ${pack.periodEnd}`}
        />
        <StatementRows
          lines={pack.capitalAccount}
          currentLabel="YEAR TO DATE RM"
        />
      </StatementPage>

      <TrialBalancePage data={data} />

      <StatementPage data={data}>
        <Header
          pack={pack}
          title={`Tax computation for YA ${pack.ya}`}
          subtitle={`Basis period ${pack.basisPeriod}`}
        />
        <StatementRows lines={pack.taxComputation} currentLabel="RM" />
        <Text style={styles.footer}>
          Working papers for Form B. This is not a licensed tax-agent opinion.
        </Text>
      </StatementPage>

      {pack.selfBilledExpenses.length > 0 ? (
        <StatementPage data={data}>
          <Header
            pack={pack}
            title="Self-billed expense schedule"
            subtitle={`For the year ending ${pack.periodEnd}`}
          />
          <View style={styles.tbHeader}>
            <Text style={{ width: 58 }}>Date</Text>
            <Text style={{ width: 58 }}>Reference</Text>
            <Text style={{ width: 90 }}>Supplier</Text>
            <Text style={{ flex: 1 }}>Description</Text>
            <Text style={styles.tbAmt}>RM</Text>
          </View>
          {pack.selfBilledExpenses.map((row) => (
            <View
              key={`${row.reference}-${row.date}-${row.amount}`}
              style={styles.tbRow}
            >
              <Text style={{ width: 58 }}>{row.date}</Text>
              <Text style={{ width: 58 }}>{row.reference}</Text>
              <Text style={{ width: 90 }}>{row.supplier || "—"}</Text>
              <Text style={{ flex: 1, paddingRight: 4 }}>{row.description}</Text>
              <Text style={styles.tbAmt}>{formatAmount(row.amount)}</Text>
            </View>
          ))}
          <View style={styles.tbTotal}>
            <Text style={{ flex: 1 }}>TOTAL</Text>
            <Text style={styles.tbAmt}>
              {formatAmount(
                pack.selfBilledExpenses.reduce((sum, row) => sum + row.amount, 0),
              )}
            </Text>
          </View>
          <Text style={styles.footer}>
            This schedule keeps the self-billed invoice reference with the
            supplier and description. The profit and loss account shows the
            description only.
          </Text>
        </StatementPage>
      ) : null}

      <StatementPage data={data}>
        <Header pack={pack} title={`Fixed asset listing for year ${pack.ya}`} />
        <StatementRows
          lines={pack.fixedAssets}
          currentLabel="NET BOOK VALUE RM"
        />
      </StatementPage>

      {pack.hirePurchase && pack.hirePurchase.length > 0 ? (
        <StatementPage data={data}>
          <Header
            pack={pack}
            title="Hire purchase schedule"
            subtitle={`For the year ending ${pack.periodEnd}`}
          />
          <StatementRows lines={pack.hirePurchase} currentLabel="RM" />
        </StatementPage>
      ) : null}

      {pack.usage && pack.usage.length > 0 ? (
        <StatementPage data={data}>
          <Header
            pack={pack}
            title="Business use schedule"
            subtitle={`For the year ending ${pack.periodEnd}`}
          />
          <StatementRows lines={pack.usage} currentLabel="RM" />
        </StatementPage>
      ) : null}

      <StatementPage data={data}>
        <Header
          pack={pack}
          title="Schedule CA"
          subtitle={`Capital allowance summary for YA ${pack.ya}`}
        />
        <Text style={{ fontSize: 8, marginBottom: 8 }}>
          BASIS PERIOD {pack.basisPeriod}
        </Text>
        <StatementRows lines={pack.capitalAllowance} currentLabel="RM" />
        <Text style={styles.footer}>
          Working papers for Form B. These statements are not a statutory audit
          opinion.
        </Text>
      </StatementPage>

      {pack.accountNotes.length > 0 ? <NotesPage data={data} /> : null}

      <DeclarationPage data={data} />
    </Document>
  );
}
