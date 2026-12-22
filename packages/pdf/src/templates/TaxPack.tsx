import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { formatMoney } from "@easy-invoice/shared";

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 9, fontFamily: "Helvetica" },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold", color: "#1e3a5f" },
  label: { fontSize: 8, color: "#666", marginBottom: 2 },
  section: { marginBottom: 14 },
  heading: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    color: "#1e3a5f",
    marginBottom: 6,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
    paddingVertical: 4,
  },
  total: { fontFamily: "Helvetica-Bold" },
  footer: { marginTop: 16, fontSize: 8, color: "#555" },
  muted: { color: "#555" },
});

function Header({
  title,
  subtitle,
  ya,
  taxpayerName,
  form,
}: {
  title: string;
  subtitle: string;
  ya: number;
  taxpayerName: string;
  form?: string;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        marginBottom: 16,
        borderBottomWidth: 2,
        borderBottomColor: "#1e3a5f",
        paddingBottom: 8,
      }}
    >
      <View>
        <Text style={styles.title}>{title}</Text>
        <Text>{subtitle}</Text>
      </View>
      <View>
        <Text style={styles.label}>Year of assessment</Text>
        <Text>{ya}</Text>
        {form ? <Text>Form {form}</Text> : null}
        {taxpayerName ? <Text>{taxpayerName}</Text> : null}
        <Text>Currency: MYR</Text>
      </View>
    </View>
  );
}

function MoneyRow({
  label,
  amount,
  bold,
}: {
  label: string;
  amount: number;
  bold?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Text style={bold ? styles.total : undefined}>{label}</Text>
      <Text style={bold ? styles.total : undefined}>
        {formatMoney(amount, "MYR")}
      </Text>
    </View>
  );
}

function TextRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text>{label}</Text>
      <Text>{value}</Text>
    </View>
  );
}

function RefundBankBlock({
  bankName,
  bankAccount,
  refundBankNote,
}: {
  bankName: string;
  bankAccount: string;
  refundBankNote: string | null;
}) {
  if (refundBankNote) {
    return <Text style={{ marginBottom: 10 }}>{refundBankNote}</Text>;
  }
  return (
    <View style={{ marginBottom: 10 }}>
      <Text>Refund bank: {bankName || "—"}</Text>
      <Text>Account: {bankAccount || "—"}</Text>
    </View>
  );
}

export type TaxComputationPdfData = {
  ya: number;
  form: string;
  taxpayerName: string;
  employmentIncome: number;
  businessProfit: number;
  otherIncome: number;
  aggregateIncome: number;
  donationsAllowed: number;
  donationExcess: number;
  dividendIncome: number;
  dividendExempt: number;
  dividendExcess: number;
  bankName: string;
  bankAccount: string;
  refundBankNote: string | null;
  reliefTotal: number;
  chargeableIncome: number;
  taxCharged: number;
  dividendTax: number;
  rebate: number;
  zakat: number;
  pcb: number;
  taxPayable: number;
  taxRefund: number;
};

export function TaxComputationPdf({ data }: { data: TaxComputationPdfData }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Header
          title="TAX COMPUTATION"
          subtitle="Working papers for MyTax e-Filing"
          ya={data.ya}
          taxpayerName={data.taxpayerName}
          form={data.form}
        />
        <RefundBankBlock
          bankName={data.bankName}
          bankAccount={data.bankAccount}
          refundBankNote={data.refundBankNote}
        />
        <View style={styles.section}>
          <Text style={styles.heading}>Income and relief</Text>
          <MoneyRow label="Employment income" amount={data.employmentIncome} />
          <MoneyRow label="Business profit" amount={data.businessProfit} />
          <MoneyRow
            label="Resident-company dividend income"
            amount={data.dividendIncome}
          />
          <MoneyRow
            label="Exempt resident-company dividends"
            amount={data.dividendExempt}
          />
          <MoneyRow
            label="Resident-company dividends above exemption"
            amount={data.dividendExcess}
          />
          <MoneyRow label="Other income" amount={data.otherIncome} />
          <MoneyRow label="Aggregate income" amount={data.aggregateIncome} bold />
          <MoneyRow label="Donations allowed" amount={data.donationsAllowed} />
          <MoneyRow label="Donation excess" amount={data.donationExcess} />
          <MoneyRow label="Relief total" amount={data.reliefTotal} />
          <MoneyRow
            label="Chargeable income"
            amount={data.chargeableIncome}
            bold
          />
        </View>
        <View style={styles.section}>
          <Text style={styles.heading}>Tax charged</Text>
          <MoneyRow label="Tax charged" amount={data.taxCharged} />
          <MoneyRow
            label="Tax on resident-company dividends"
            amount={data.dividendTax}
          />
        </View>
        <View style={styles.section}>
          <Text style={styles.heading}>PCB, rebate, and zakat summary</Text>
          <MoneyRow label="Rebate" amount={data.rebate} />
          <MoneyRow label="Zakat and fitrah" amount={data.zakat} />
          <MoneyRow label="PCB" amount={data.pcb} />
          <MoneyRow label="Tax payable" amount={data.taxPayable} bold />
          <MoneyRow label="Tax refund" amount={data.taxRefund} />
        </View>
        <Text style={styles.footer}>
          Working papers for MyTax. This app does not submit the return.
        </Text>
      </Page>
    </Document>
  );
}

export type TaxReliefSchedulePdfData = {
  ya: number;
  form: string;
  taxpayerName: string;
  reliefTotal: number;
  rows: { label: string; claimed: number; cap: number; remaining: number }[];
};

export function TaxReliefSchedulePdf({
  data,
}: {
  data: TaxReliefSchedulePdfData;
}) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Header
          title="RELIEF SCHEDULE"
          subtitle="Allowable reliefs for the year of assessment"
          ya={data.ya}
          taxpayerName={data.taxpayerName}
          form={data.form}
        />
        <View style={styles.section}>
          {data.rows.map((row) => (
            <View key={row.label} style={styles.row}>
              <Text>{row.label}</Text>
              <Text>
                {formatMoney(row.claimed, "MYR")} of {formatMoney(row.cap, "MYR")}
              </Text>
            </View>
          ))}
          <MoneyRow label="Relief total" amount={data.reliefTotal} bold />
        </View>
        <Text style={styles.footer}>
          Automatic individual relief needs no receipt. Over-cap spend stays on
          the ledger; only the allowable portion is claimed.
        </Text>
      </Page>
    </Document>
  );
}

export type TaxFieldMapPdfData = {
  ya: number;
  form: string;
  taxpayerName: string;
  tin: string;
  bankName: string;
  bankAccount: string;
  refundBankNote: string | null;
  rows: { code: string; label: string; amount: number }[];
};

export function TaxFieldMapPdf({ data }: { data: TaxFieldMapPdfData }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Header
          title="MYTAX FIELD MAP"
          subtitle="Enter these figures in MyTax e-Filing section order"
          ya={data.ya}
          taxpayerName={data.taxpayerName}
          form={data.form}
        />
        {data.tin ? (
          <Text style={{ marginBottom: 10 }}>TIN: {data.tin}</Text>
        ) : null}
        <RefundBankBlock
          bankName={data.bankName}
          bankAccount={data.bankAccount}
          refundBankNote={data.refundBankNote}
        />
        <View style={styles.section}>
          {data.rows.map((row) => (
            <View key={`${row.code}-${row.label}`} style={styles.row}>
              <Text>
                {row.code ? `${row.code}  ` : ""}
                {row.label}
              </Text>
              <Text>{formatMoney(row.amount, "MYR")}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.footer}>
          Log in to MyTax, open e-Filing, and enter the mapped figures. This app
          does not submit the return.
        </Text>
      </Page>
    </Document>
  );
}

export type TaxPcbRebateZakatPdfData = {
  ya: number;
  form: string;
  taxpayerName: string;
  pcb: number;
  rebate: number;
  zakat: number;
  taxPayable: number;
  taxRefund: number;
};

export function TaxPcbRebateZakatPdf({
  data,
}: {
  data: TaxPcbRebateZakatPdfData;
}) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Header
          title="PCB, REBATE, AND ZAKAT SUMMARY"
          subtitle="Credits applied after tax charged"
          ya={data.ya}
          taxpayerName={data.taxpayerName}
          form={data.form}
        />
        <View style={styles.section}>
          <MoneyRow label="Rebate" amount={data.rebate} />
          <MoneyRow label="Zakat and fitrah" amount={data.zakat} />
          <MoneyRow label="PCB" amount={data.pcb} />
          <MoneyRow label="Tax payable" amount={data.taxPayable} bold />
          <MoneyRow label="Tax refund" amount={data.taxRefund} />
        </View>
        <Text style={styles.footer}>
          Working papers for MyTax. This app does not submit the return.
        </Text>
      </Page>
    </Document>
  );
}

export type TaxEvidenceIndexPdfData = {
  ya: number;
  form: string;
  taxpayerName: string;
  tin: string;
  identityNumber: string;
  bankName: string;
  bankAccount: string;
  refundBankNote: string | null;
  employmentIncome: number;
  businessIncome: number;
  otherIncome: number;
  chargeableIncome: number | null;
  taxPayable: number | null;
  taxRefund: number | null;
  reliefTotal: number;
  missing: string[];
  warnings: string[];
  retentionNote: string;
  workingPaperNote: string;
  groups: {
    label: string;
    files: {
      number: number;
      filename: string;
      description: string;
      amount: number | null;
    }[];
  }[];
  ledgerLines: {
    date: string;
    description: string;
    amount: number;
    evidence: string;
  }[];
};

export function TaxEvidenceIndexPdf({
  data,
}: {
  data: TaxEvidenceIndexPdfData;
}) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Header
          title="EVIDENCE INDEX"
          subtitle="Cover sheet and working-paper file"
          ya={data.ya}
          taxpayerName={data.taxpayerName}
          form={data.form}
        />
        <View style={styles.section}>
          <Text style={styles.heading}>Cover sheet</Text>
          <TextRow label="Taxpayer" value={data.taxpayerName || "—"} />
          <TextRow label="Identity number" value={data.identityNumber || "—"} />
          <TextRow label="TIN" value={data.tin || "—"} />
          {data.refundBankNote ? (
            <TextRow label="Refund bank" value={data.refundBankNote} />
          ) : (
            <>
              <TextRow label="Refund bank" value={data.bankName || "—"} />
              <TextRow label="Refund account" value={data.bankAccount || "—"} />
            </>
          )}
          <TextRow label="Year of assessment" value={String(data.ya)} />
          <TextRow label="Form type" value={`Form ${data.form}`} />
          <MoneyRow label="Employment income" amount={data.employmentIncome} />
          <MoneyRow label="Business income" amount={data.businessIncome} />
          <MoneyRow label="Other income" amount={data.otherIncome} />
          <MoneyRow label="Relief total" amount={data.reliefTotal} />
          {data.chargeableIncome != null ? (
            <MoneyRow
              label="Chargeable income"
              amount={data.chargeableIncome}
              bold
            />
          ) : null}
          {data.taxPayable != null ? (
            <MoneyRow label="Tax payable" amount={data.taxPayable} />
          ) : null}
          {data.taxRefund != null ? (
            <MoneyRow label="Tax refund" amount={data.taxRefund} />
          ) : null}
        </View>
        <View style={styles.section}>
          <Text style={styles.heading}>Completeness checklist</Text>
          {data.missing.length === 0 && data.warnings.length === 0 ? (
            <Text>No blocking gaps.</Text>
          ) : null}
          {data.missing.map((item) => (
            <Text key={item}>Missing: {item}</Text>
          ))}
          {data.warnings.map((item) => (
            <Text key={item} style={styles.muted}>
              Warning: {item}
            </Text>
          ))}
        </View>
        <Text style={{ marginBottom: 8 }}>{data.retentionNote}</Text>
        <Text style={styles.footer}>{data.workingPaperNote}</Text>
      </Page>
      <Page size="A4" style={styles.page}>
        <Header
          title="EVIDENCE INDEX"
          subtitle="Numbered files and ledger lines"
          ya={data.ya}
          taxpayerName={data.taxpayerName}
          form={data.form}
        />
        {data.groups.map((group) => (
          <View key={group.label} style={styles.section}>
            <Text style={styles.heading}>{group.label}</Text>
            {group.files.length === 0 ? (
              <Text style={styles.muted}>No files in this group.</Text>
            ) : (
              group.files.map((file) => (
                <View key={file.number} style={styles.row}>
                  <Text>
                    {file.number}. {file.filename}
                    {file.description ? ` — ${file.description}` : ""}
                  </Text>
                  <Text>
                    {file.amount == null
                      ? "—"
                      : formatMoney(file.amount, "MYR")}
                  </Text>
                </View>
              ))
            )}
          </View>
        ))}
        <View style={styles.section}>
          <Text style={styles.heading}>Ledger lines</Text>
          {data.ledgerLines.length === 0 ? (
            <Text style={styles.muted}>No ledger lines for this YA.</Text>
          ) : (
            data.ledgerLines.map((line, index) => (
              <View key={`${line.date}-${line.description}-${index}`} style={styles.row}>
                <Text>
                  {line.date} {line.description} ({line.evidence})
                </Text>
                <Text>{formatMoney(line.amount, "MYR")}</Text>
              </View>
            ))
          )}
        </View>
        <Text style={styles.footer}>
          {data.retentionNote} {data.workingPaperNote}
        </Text>
      </Page>
    </Document>
  );
}
