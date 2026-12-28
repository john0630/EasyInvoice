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
};

export type TaxStatementsPdfData = {
  ya: number;
  taxpayerName: string;
  tin: string;
  currency: string;
  pack: StatementPackPdf;
  balanced: boolean;
  difference: number;
};

const styles = StyleSheet.create({
  page: {
    paddingTop: 36,
    paddingBottom: 36,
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

function TrialBalancePage({ pack }: { pack: StatementPackPdf }) {
  const tb = pack.trialBalance;
  return (
    <Page size="A4" style={styles.page}>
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
    </Page>
  );
}

export function TaxStatementsPdf({ data }: { data: TaxStatementsPdfData }) {
  const pack = data.pack;

  return (
    <Document>
      <Page size="A4" style={styles.page}>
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
      </Page>

      <Page size="A4" style={styles.page}>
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
      </Page>

      <Page size="A4" style={styles.page}>
        <Header
          pack={pack}
          title="Capital account"
          subtitle={`For the year ending ${pack.periodEnd}`}
        />
        <StatementRows
          lines={pack.capitalAccount}
          currentLabel="YEAR TO DATE RM"
        />
      </Page>

      <TrialBalancePage pack={pack} />

      <Page size="A4" style={styles.page}>
        <Header
          pack={pack}
          title={`Tax computation for YA ${pack.ya}`}
          subtitle={`Basis period ${pack.basisPeriod}`}
        />
        <StatementRows lines={pack.taxComputation} currentLabel="RM" />
        <Text style={styles.footer}>
          Working papers for Form B. This is not a licensed tax-agent opinion.
        </Text>
      </Page>

      {pack.selfBilledExpenses.length > 0 ? (
        <Page size="A4" style={styles.page}>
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
        </Page>
      ) : null}

      <Page size="A4" style={styles.page} wrap>
        <Header pack={pack} title={`Fixed asset listing for year ${pack.ya}`} />
        <StatementRows
          lines={pack.fixedAssets}
          currentLabel="NET BOOK VALUE RM"
        />
      </Page>

      {pack.hirePurchase && pack.hirePurchase.length > 0 ? (
        <Page size="A4" style={styles.page} wrap>
          <Header
            pack={pack}
            title="Hire purchase schedule"
            subtitle={`For the year ending ${pack.periodEnd}`}
          />
          <StatementRows lines={pack.hirePurchase} currentLabel="RM" />
        </Page>
      ) : null}

      {pack.usage && pack.usage.length > 0 ? (
        <Page size="A4" style={styles.page} wrap>
          <Header
            pack={pack}
            title="Business use schedule"
            subtitle={`For the year ending ${pack.periodEnd}`}
          />
          <StatementRows lines={pack.usage} currentLabel="RM" />
        </Page>
      ) : null}

      <Page size="A4" style={styles.page} wrap>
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
      </Page>
    </Document>
  );
}
