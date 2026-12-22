import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  applySupplierIdentity,
  buyerFromProfile,
  calculateSelfBilledTotals,
  emptySelfBilledLine,
  emptySelfBilledSupplier,
  validateSelfBilledInvoice,
  type SelfBilledInvoice,
  type SelfBilledIssue,
} from "@easy-invoice/shared";
import { SelfBilledEditor } from "@/components/selfBilled/SelfBilledEditor";
import { SelfBilledPreview } from "@/components/selfBilled/SelfBilledPreview";
import { useAuth } from "@/hooks/useAuth";
import { useLocalCatalog } from "@/hooks/useLocalCatalog";
import { useOrganization } from "@/hooks/useOrganization";
import { useSelfBilled } from "@/hooks/useSelfBilled";
import { buildPdfFilename, downloadSelfBilledPdf } from "@/lib/downloadPdf";
import { getActiveBusiness, listBusinesses } from "@/lib/localCatalog";
import { previewSelfBilledNumber } from "@/lib/localSettings";
import { isSupabaseConfigured } from "@/lib/supabase";
import type { SavedSupplier } from "@/lib/selfBilledSuppliers";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function createDefaultInvoice(): SelfBilledInvoice {
  const business = !isSupabaseConfigured ? getActiveBusiness() : null;
  return {
    number: "",
    issue_date: today(),
    currency: "MYR",
    exchange_rate: 1,
    scenario: "other",
    supplier_reference: "",
    payment_mode: "",
    payment_terms: "",
    status: "draft",
    buyer: buyerFromProfile(
      business
        ? {
            name: business.name,
            tax_id: business.tax_id,
            tin: business.tin,
            registration_no: business.registration_no,
            sst_no: business.sst_no,
            email: business.email,
            phone: business.phone,
            address: business.address,
            city: business.city,
            postcode: business.postcode,
            state: business.state,
            country: business.country,
          }
        : {},
    ),
    supplier: emptySelfBilledSupplier(),
    line_items: [emptySelfBilledLine("other")],
    expense_head: "",
  };
}

export function SelfBilledPage() {
  const { id } = useParams<{ id?: string }>();
  const isNew = !id || id === "new";
  const navigate = useNavigate();
  const localMode = !isSupabaseConfigured;
  const { user } = useAuth();
  const { orgId, settings } = useOrganization(user?.id);
  const catalog = useLocalCatalog();
  const api = useSelfBilled(orgId, settings);

  const [form, setForm] = useState<SelfBilledInvoice | null>(null);
  const [docId, setDocId] = useState<string | undefined>(isNew ? undefined : id);
  const [issues, setIssues] = useState<SelfBilledIssue[]>([]);
  const [suppliers, setSuppliers] = useState<SavedSupplier[]>([]);
  const [saving, setSaving] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const init = async () => {
      setSuppliers(await api.listSuppliers());
      if (isNew) {
        const next = createDefaultInvoice();
        if (!localMode && settings) {
          next.buyer = buyerFromProfile({
            name: settings.seller_name,
            tax_id: settings.seller_tax_id,
            tin: settings.seller_tin,
            registration_no: settings.seller_registration_no,
            sst_no: settings.seller_sst_no,
            email: settings.seller_email,
            phone: settings.seller_phone,
            address: settings.seller_address,
            city: settings.seller_city,
            postcode: settings.seller_postcode,
            state: settings.seller_state,
            country: settings.seller_country,
          });
          next.currency = settings.currency || "MYR";
        }
        setForm(next);
        return;
      }
      const loaded = await api.loadInvoice(id!);
      if (!loaded) {
        setMissing(true);
        return;
      }
      setForm(loaded);
      setDocId(loaded.id);
    };
    void init();
  }, [id, isNew, localMode, settings]);

  const persist = async (ready: boolean) => {
    if (!form) return null;
    if (ready) {
      const identity = applySupplierIdentity(form.supplier);
      const candidate = identity.ok ? { ...form, supplier: identity.supplier } : form;
      const result = validateSelfBilledInvoice({
        ...candidate,
        number: candidate.number.trim() || previewNumber(),
      });
      if (!result.success) {
        setIssues(result.issues);
        toast.error(result.issues[0]?.message ?? "Validation failed");
        return null;
      }
      setIssues([]);
      const saved = await api.saveInvoice(
        { ...result.data, number: candidate.number.trim() },
        {
        id: docId,
        businessId: localMode ? catalog.activeBusinessId : undefined,
        ready: true,
      });
      await api.saveSupplier(result.data.supplier);
      return saved;
    }

    setIssues([]);
    return api.saveInvoice(form, {
      id: docId,
      businessId: localMode ? catalog.activeBusinessId : undefined,
      ready: false,
    });
  };

  const previewNumber = () => {
    if (localMode) {
      const business = listBusinesses().find((item) => item.id === catalog.activeBusinessId);
      return previewSelfBilledNumber(business);
    }
    return previewSelfBilledNumber(settings);
  };

  const handleSave = async (ready: boolean) => {
    setSaving(true);
    try {
      const saved = await persist(ready);
      if (!saved) return;
      setDocId(saved.id);
      setForm(saved);
      toast.success(ready ? "Self-billed invoice saved" : "Draft saved");
      if (isNew) navigate(`/self-billed/${saved.id}`, { replace: true });
      setSuppliers(await api.listSuppliers());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handlePdf = async () => {
    setSaving(true);
    try {
      const saved = await persist(true);
      if (!saved) return;
      setDocId(saved.id);
      setForm(saved);
      await downloadSelfBilledPdf(
        { ...saved, totals: calculateSelfBilledTotals(saved.line_items) },
        buildPdfFilename(saved.number, saved.issue_date),
      );
      toast.success("PDF downloaded");
      if (isNew) navigate(`/self-billed/${saved.id}`, { replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "PDF failed");
    } finally {
      setSaving(false);
    }
  };

  if (missing) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-3">
        <p>Self-billed invoice not found.</p>
        <Link to="/self-billed" className="text-brand">
          Back to self-billed invoices
        </Link>
      </div>
    );
  }

  if (!form) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-8">
        <div className="h-96 bg-slate-100 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 no-print">
        <h1 className="text-xl font-bold">
          {isNew ? "New self-billed invoice" : `Edit ${form.number || "draft"}`}
        </h1>
        <div className="flex flex-wrap gap-2">
          <button
            disabled={saving}
            onClick={() => void handleSave(false)}
            className="px-3 py-2 rounded-lg border border-slate-200 text-sm"
          >
            Save draft
          </button>
          <button
            disabled={saving}
            onClick={() => void handleSave(true)}
            className="px-3 py-2 rounded-lg bg-brand text-white text-sm"
          >
            Save
          </button>
          <button
            disabled={saving}
            onClick={() => void handlePdf()}
            className="px-3 py-2 rounded-lg border border-slate-200 text-sm"
          >
            Download PDF
          </button>
          <button
            disabled={saving}
            onClick={() => {
              void (async () => {
                const saved = await persist(true);
                if (!saved) return;
                setDocId(saved.id);
                setForm(saved);
                window.print();
              })();
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 text-sm"
          >
            Print
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <SelfBilledEditor
          form={form}
          issues={issues}
          onChange={setForm}
          businesses={localMode ? catalog.businesses : undefined}
          activeBusinessId={catalog.activeBusinessId}
          onSelectBusiness={(businessId) => {
            catalog.selectBusiness(businessId);
            const business = catalog.businesses.find((item) => item.id === businessId);
            if (!business) return;
            setForm({
              ...form,
              buyer: buyerFromProfile({
                name: business.name,
                tax_id: business.tax_id,
                tin: business.tin,
                registration_no: business.registration_no,
                sst_no: business.sst_no,
                email: business.email,
                phone: business.phone,
                address: business.address,
                city: business.city,
                postcode: business.postcode,
                state: business.state,
                country: business.country,
              }),
            });
          }}
          suppliers={suppliers}
          onSelectSupplier={(supplier) => {
            const { id: _id, ...rest } = supplier;
            setForm({ ...form, supplier: rest });
          }}
          nextNumberPreview={previewNumber()}
        />
        <div className="lg:sticky lg:top-20 self-start">
          <SelfBilledPreview form={form} />
        </div>
      </div>
    </div>
  );
}
