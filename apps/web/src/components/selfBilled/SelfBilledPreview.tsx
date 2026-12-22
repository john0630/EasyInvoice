import {
  calculateSelfBilledTotals,
  formatAmount,
  formatDate,
  formatMoney,
  lineTaxAmount,
  lineTaxableAmount,
  type SelfBilledInvoice,
} from "@easy-invoice/shared";

export function SelfBilledPreview({ form }: { form: SelfBilledInvoice }) {
  const totals = calculateSelfBilledTotals(form.line_items);
  const money = (n: number) => formatMoney(n, form.currency || "MYR");

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm">
      <div className="flex justify-between border-b-2 border-slate-800 pb-3 mb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800">SELF-BILLED INVOICE</h2>
          <p>#{form.number || "Draft"}</p>
          <p className="text-xs text-slate-500">Type code 11</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500">Issue date</p>
          <p>{form.issue_date ? formatDate(form.issue_date) : ""}</p>
          <p>{form.currency}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 mb-4">
        <Party title="Buyer (issuer)" party={form.buyer} />
        <Party title="Supplier" party={form.supplier} supplier />
      </div>

      <table className="w-full text-xs mb-4">
        <thead>
          <tr className="border-b text-left text-slate-500">
            <th className="py-1">Class</th>
            <th>Description</th>
            <th className="text-right">Qty</th>
            <th className="text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {form.line_items.map((item, index) => (
            <tr key={index} className="border-b border-slate-100">
              <td className="py-1">{item.classification_code}</td>
              <td>{item.description || "—"}</td>
              <td className="text-right">{formatAmount(item.quantity)}</td>
              <td className="text-right">
                {formatAmount(lineTaxableAmount(item) + lineTaxAmount(item))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="text-right space-y-1">
        <p>Excluding tax: {money(totals.total_excluding_tax)}</p>
        <p>Tax: {money(totals.total_tax_amount)}</p>
        <p>Including tax: {money(totals.total_including_tax)}</p>
        <p className="font-bold">Payable: {money(totals.total_payable_amount)}</p>
      </div>

      <p className="mt-4 text-xs text-slate-500">
        Prepared for submission to MyInvois. IRBM validation, unique identifier,
        and QR code are issued by the MyInvois portal. The issue date and time
        submitted to MyInvois must be the submission date and time.
      </p>
    </div>
  );
}

function Party({
  title,
  party,
  supplier,
}: {
  title: string;
  party: SelfBilledInvoice["buyer"] | SelfBilledInvoice["supplier"];
  supplier?: boolean;
}) {
  const id = "id_number" in party ? `${party.id_type} ${party.id_number}` : "";
  return (
    <div>
      <p className="text-xs text-slate-500 mb-1">{title}</p>
      <p className="font-medium">{party.name || "—"}</p>
      {party.tin ? <p>TIN: {party.tin}</p> : null}
      {id ? <p>{id}</p> : null}
      <p>SST: {party.sst_no || "—"}</p>
      {supplier && "msic_code" in party ? <p>MSIC: {party.msic_code}</p> : null}
      <p>{party.contact_number}</p>
      {party.address_line ? <p>{party.address_line}</p> : null}
    </div>
  );
}
