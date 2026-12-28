import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { TopNav } from "@/components/nav/TopNav";
import { ScrollReturnButton } from "@/components/ScrollReturnButton";
import { useAuth } from "@/hooks/useAuth";
import { useOrganization } from "@/hooks/useOrganization";
import { isSupabaseConfigured } from "@/lib/supabase";
import { currentYaForm } from "@/lib/taxDashboard";
import {
  hydrateTaxCloudState,
  loadTaxState,
  setTaxOrganizationId,
  TAX_STATE_EVENT,
} from "@/lib/taxStorage";
import { refreshTaxUploadUrls } from "@/lib/taxUploads";
import { hydrateBankCloudState } from "@/lib/bank/bankStorage";

function statementsVisible(): boolean {
  return currentYaForm(loadTaxState()) === "B";
}

function isTaxRoute(pathname: string): boolean {
  return pathname === "/" || pathname.startsWith("/tax/");
}

export function Layout() {
  const { user, loading: authLoading } = useAuth();
  const { orgId, loading: orgLoading } = useOrganization(user?.id);
  const location = useLocation();
  const [showStatements, setShowStatements] = useState(statementsVisible);
  const [taxReady, setTaxReady] = useState(!isSupabaseConfigured);
  const [taxLoadError, setTaxLoadError] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => setShowStatements(statementsVisible());
    refresh();
    window.addEventListener(TAX_STATE_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(TAX_STATE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [location.pathname]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setTaxOrganizationId("local");
      setTaxLoadError(null);
      setTaxReady(true);
      return;
    }
    if (authLoading || orgLoading) {
      setTaxReady(false);
      return;
    }
    if (!orgId || orgId === "local") {
      setTaxOrganizationId("local");
      setTaxLoadError(null);
      setTaxReady(true);
      return;
    }

    let cancelled = false;
    setTaxReady(false);
    setTaxLoadError(null);
    void (async () => {
      try {
        await hydrateTaxCloudState(orgId);
        await hydrateBankCloudState(orgId);
        await refreshTaxUploadUrls();
        if (!cancelled) setTaxLoadError(null);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!cancelled) setTaxLoadError(message);
      } finally {
        if (!cancelled) setTaxReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authLoading, orgLoading, orgId]);

  const taxRoute = isTaxRoute(location.pathname);
  const contentReady = !(taxRoute && (taxLoadError || !taxReady));

  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id || !contentReady) return;
    let attempts = 0;
    let timer: number | undefined;
    const tryScroll = () => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (++attempts < 20) timer = window.setTimeout(tryScroll, 50);
    };
    tryScroll();
    return () => window.clearTimeout(timer);
  }, [location.pathname, location.hash, location.key, contentReady]);

  return (
    <div className="min-h-screen flex flex-col">
      <TopNav formB={showStatements} user={user} />
      <main className="flex-1">
        {taxRoute && taxLoadError ? (
          <div className="max-w-3xl mx-auto px-4 py-16 text-center">
            <h1 className="text-2xl font-bold mb-3">Could not load tax data</h1>
            <p className="text-slate-600">{taxLoadError}</p>
          </div>
        ) : taxRoute && !taxReady ? (
          <div className="min-h-[40vh] flex items-center justify-center text-slate-600">
            Loading tax data…
          </div>
        ) : (
          <Outlet />
        )}
      </main>
      <footer className="border-t border-slate-200 py-4 text-center text-xs text-slate-400">
        YiSuan — Malaysia tax records, proforma, invoice, receipt & self-billed invoice generator
      </footer>
      <ScrollReturnButton />
    </div>
  );
}
