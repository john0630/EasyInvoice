import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { formatMoney } from "@easy-invoice/shared";
import { useAuth } from "@/hooks/useAuth";
import { useOrganization } from "@/hooks/useOrganization";
import { useSelfBilled } from "@/hooks/useSelfBilled";
import type { StoredSelfBilledInvoice } from "@/lib/selfBilledStorage";
import type { SavedSupplier } from "@/lib/selfBilledSuppliers";

export function SelfBilledListPage() {
  const { user } = useAuth();
  const { orgId, settings } = useOrganization(user?.id);
  const api = useSelfBilled(orgId, settings);
  const [invoices, setInvoices] = useState<StoredSelfBilledInvoice[]>([]);
  const [suppliers, setSuppliers] = useState<SavedSupplier[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setLoading(true);
    try {
      const [nextInvoices, nextSuppliers] = await Promise.all([
        api.listInvoices(),
        api.listSuppliers(),
      ]);
      setInvoices(nextInvoices);
      setSuppliers(nextSuppliers);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, [orgId]);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Self-billed invoices</h1>
          <p className="text-sm text-slate-500">
            Buyer-issued invoices prepared for MyInvois submission.
          </p>
        </div>
        <Link
          to="/self-billed/new"
          className="bg-brand text-white px-4 py-2 rounded-lg text-sm font-medium"
        >
          New self-billed invoice
        </Link>
      </div>

      {loading ? (
        <div className="h-40 bg-slate-100 rounded-xl animate-pulse" />
      ) : invoices.length === 0 ? (
        <p className="text-sm text-slate-500">No self-billed invoices yet.</p>
      ) : (
        <div className="space-y-2">
          {invoices.map((invoice) => (
            <div
              key={invoice.id}
              className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3"
            >
              <Link to={`/self-billed/${invoice.id}`} className="min-w-0">
                <p className="font-medium">
                  {invoice.number || "Draft"} · {invoice.supplier.name || "No supplier"}
                </p>
                <p className="text-xs text-slate-500">
                  {invoice.status} · {invoice.issue_date} ·{" "}
                  {formatMoney(invoice.totals.total_payable_amount, invoice.currency)}
                </p>
              </Link>
              <button
                className="text-xs text-red-400"
                onClick={async () => {
                  if (!confirm("Delete this self-billed invoice?")) return;
                  await api.removeInvoice(invoice.id);
                  toast.success("Self-billed invoice deleted");
                  await refresh();
                }}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}

      <section>
        <h2 className="font-semibold mb-2">Saved suppliers</h2>
        {suppliers.length === 0 ? (
          <p className="text-sm text-slate-500">
            Suppliers are saved when you save a self-billed invoice.
          </p>
        ) : (
          <div className="space-y-2">
            {suppliers.map((supplier) => (
              <div
                key={supplier.id}
                className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex justify-between"
              >
                <span className="text-sm">
                  {supplier.name} · {supplier.tin}
                </span>
                <button
                  className="text-xs text-red-400"
                  onClick={async () => {
                    await api.removeSupplier(supplier.id);
                    await refresh();
                  }}
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
