import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { formatMoney } from "@easy-invoice/shared";

export type TaxStatementsPdfData = {
  ya: number;
  taxpayerName: string;
  currency: string;
  profit_and_loss: {
    business_income: number;
    business_expenses: number;
    capital_allowance: number;
    net_profit: number;
  };
  balance_sheet: {
    cash: number;
    receivables: number;
    assets: number;
    payables: number;
    capital: number;
    difference: number;
    balanced: boolean;
  };
  capital_account: {
    opening_capital: number;
    net_profit: number;
    drawings: number;
    closing_capital: number;
  };
  expenseCategories: { category: string; amount: number }[];
};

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
});

function MoneyRow({
  label,
  amount,
  currency,
  bold,
}: {
  label: string;
  amount: number;
  currency: string;
  bold?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Text style={bold ? styles.total : undefined}>{label}</Text>
      <Text style={bold ? styles.total : undefined}>
        {formatMoney(amount, currency)}
      </Text>
    </View>
  );
}

export function TaxStatementsPdf({ data }: { data: TaxStatementsPdfData }) {
  const currency = data.currency || "MYR";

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
            <Text style={styles.title}>FORM B STATEMENTS</Text>
            <Text>Profit and loss, balance sheet, capital account</Text>
          </View>
          <View>
            <Text style={styles.label}>Year of assessment</Text>
            <Text>{data.ya}</Text>
            {data.taxpayerName ? <Text>{data.taxpayerName}</Text> : null}
            <Text>Currency: {currency}</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>Profit and loss</Text>
          <MoneyRow
            label="Business income"
            amount={data.profit_and_loss.business_income}
            currency={currency}
          />
          {data.expenseCategories.map((row) => (
            <MoneyRow
              key={row.category}
              label={row.category}
              amount={row.amount}
              currency={currency}
            />
          ))}
          <MoneyRow
            label="Allowable expenses"
            amount={data.profit_and_loss.business_expenses}
            currency={currency}
          />
          <MoneyRow
            label="Capital allowance"
            amount={data.profit_and_loss.capital_allowance}
            currency={currency}
          />
          <MoneyRow
            label="Net profit"
            amount={data.profit_and_loss.net_profit}
            currency={currency}
            bold
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>Balance sheet</Text>
          <MoneyRow
            label="Cash"
            amount={data.balance_sheet.cash}
            currency={currency}
          />
          <MoneyRow
            label="Receivables"
            amount={data.balance_sheet.receivables}
            currency={currency}
          />
          <MoneyRow
            label="Assets"
            amount={data.balance_sheet.assets}
            currency={currency}
          />
          <MoneyRow
            label="Payables"
            amount={data.balance_sheet.payables}
            currency={currency}
          />
          <MoneyRow
            label="Capital"
            amount={data.balance_sheet.capital}
            currency={currency}
            bold
          />
          {data.balance_sheet.balanced ? null : (
            <Text style={{ marginTop: 6 }}>
              Balance sheet difference:{" "}
              {formatMoney(data.balance_sheet.difference, currency)}
            </Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>Capital account</Text>
          <MoneyRow
            label="Opening capital"
            amount={data.capital_account.opening_capital}
            currency={currency}
          />
          <MoneyRow
            label="Profit"
            amount={data.capital_account.net_profit}
            currency={currency}
          />
          <MoneyRow
            label="Drawings"
            amount={data.capital_account.drawings}
            currency={currency}
          />
          <MoneyRow
            label="Closing capital"
            amount={data.capital_account.closing_capital}
            currency={currency}
            bold
          />
        </View>

        <Text style={styles.footer}>
          Working papers for Form B. Employment income is excluded from the
          business profit and loss. These statements are not a statutory audit
          opinion.
        </Text>
      </Page>
    </Document>
  );
}
