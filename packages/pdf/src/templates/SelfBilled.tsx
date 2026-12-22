import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import {
  formatAmount,
  formatDate,
  formatMoney,
  lineTaxAmount,
  lineTaxableAmount,
  type SelfBilledInvoice,
  type SelfBilledTotals,
} from "@easy-invoice/shared";

export type SelfBilledPdfData = SelfBilledInvoice & {
  totals: SelfBilledTotals;
};

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 9, fontFamily: "Helvetica" },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold", color: "#1e3a5f" },
  label: { fontSize: 8, color: "#666", marginBottom: 2 },
  section: { marginBottom: 12 },
  row: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
    paddingVertical: 4,
  },
  footer: { marginTop: 16, fontSize: 8, color: "#555" },
});

function partyLines(party: {
  name: string;
  tin: string;
  id_type?: string;
  id_number?: string;
  sst_no: string;
  msic_code?: string;
  business_activity?: string;
  contact_number: string;
  email: string;
  address_line: string;
  state: string;
  country: string;
}) {
  const idLabel = party.id_number
    ? `${party.id_type ?? "ID"}: ${party.id_number}`
    : "";
  return [
    party.name,
    party.tin ? `TIN: ${party.tin}` : "",
    idLabel,
    `SST: ${party.sst_no}`,
    party.msic_code ? `MSIC: ${party.msic_code}` : "",
    party.business_activity ? `Activity: ${party.business_activity}` : "",
    party.contact_number,
    party.email,
    party.address_line,
    `State ${party.state}, ${party.country}`,
  ].filter(Boolean);
}

export function SelfBilledPdf({ data }: { data: SelfBilledPdfData }) {
  const money = (n: number) => formatMoney(n, data.currency);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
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
            <Text style={styles.title}>SELF-BILLED INVOICE</Text>
            <Text>#{data.number}</Text>
            <Text>Type code 11</Text>
          </View>
          <View>
            <Text style={styles.label}>Issue date</Text>
            <Text>{formatDate(data.issue_date)}</Text>
            <Text>Currency: {data.currency}</Text>
            {data.currency !== "MYR" ? (
              <Text>Exchange rate: {data.exchange_rate}</Text>
            ) : null}
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: 24, marginBottom: 14 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>BUYER (ISSUER)</Text>
            {partyLines(data.buyer).map((line) => (
              <Text key={line}>{line}</Text>
            ))}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>SUPPLIER</Text>
            {partyLines(data.supplier).map((line) => (
              <Text key={line}>{line}</Text>
            ))}
          </View>
        </View>

        {data.supplier_reference ? (
          <Text style={styles.section}>
            Supplier reference: {data.supplier_reference}
          </Text>
        ) : null}

        <View style={styles.section}>
          <View style={[styles.row, { fontFamily: "Helvetica-Bold" }]}>
            <Text style={{ width: "8%" }}>Class</Text>
            <Text style={{ width: "28%" }}>Description</Text>
            <Text style={{ width: "10%", textAlign: "right" }}>Qty</Text>
            <Text style={{ width: "14%", textAlign: "right" }}>Price</Text>
            <Text style={{ width: "10%", textAlign: "right" }}>Tax</Text>
            <Text style={{ width: "14%", textAlign: "right" }}>Tax amt</Text>
            <Text style={{ width: "16%", textAlign: "right" }}>Amount</Text>
          </View>
          {data.line_items.map((item, index) => {
            const taxable = lineTaxableAmount(item);
            const tax = lineTaxAmount(item);
            return (
              <View key={`${item.description}-${index}`} style={styles.row}>
                <Text style={{ width: "8%" }}>{item.classification_code}</Text>
                <Text style={{ width: "28%" }}>{item.description}</Text>
                <Text style={{ width: "10%", textAlign: "right" }}>
                  {formatAmount(item.quantity)}
                </Text>
                <Text style={{ width: "14%", textAlign: "right" }}>
                  {formatAmount(item.unit_price)}
                </Text>
                <Text style={{ width: "10%", textAlign: "right" }}>
                  {item.tax_type}
                </Text>
                <Text style={{ width: "14%", textAlign: "right" }}>
                  {formatAmount(tax)}
                </Text>
                <Text style={{ width: "16%", textAlign: "right" }}>
                  {formatAmount(taxable + tax)}
                </Text>
              </View>
            );
          })}
        </View>

        <View style={{ alignItems: "flex-end" }}>
          <Text>Total excluding tax: {money(data.totals.total_excluding_tax)}</Text>
          <Text>Total tax: {money(data.totals.total_tax_amount)}</Text>
          <Text>Total including tax: {money(data.totals.total_including_tax)}</Text>
          <Text style={{ fontFamily: "Helvetica-Bold", marginTop: 4 }}>
            Total payable: {money(data.totals.total_payable_amount)}
          </Text>
          {data.currency !== "MYR" ? (
            <Text>
              Payable in MYR:{" "}
              {formatMoney(
                data.totals.total_payable_amount * data.exchange_rate,
                "MYR",
              )}
            </Text>
          ) : null}
        </View>

        <Text style={styles.footer}>
          Prepared for submission to MyInvois. IRBM validation, unique identifier,
          and QR code are issued by the MyInvois portal. The issue date and time
          submitted to MyInvois must be the submission date and time.
        </Text>
      </Page>
    </Document>
  );
}
