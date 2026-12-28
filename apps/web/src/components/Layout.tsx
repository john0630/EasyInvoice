import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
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

  const nav = [
    { to: "/", label: "Home" },
    { to: "/tax/wizard", label: "Tax" },
    { to: "/tax/vault", label: "Vault" },
    { to: "/tax/ledger", label: "Ledger" },
    ...(showStatements
      ? [
          { to: "/tax/assets", label: "Assets" },
          { to: "/tax/statements", label: "Statements" },
        ]
      : []),
    { to: "/documents", label: "Documents" },
    { to: "/self-billed", label: "Self-billed" },
    { to: "/settings", label: "Settings" },
    ...(isSupabaseConfigured ? [{ to: "/team", label: "Team" }] : []),
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 font-bold text-brand text-lg">
            <span className="w-8 h-8 bg-brand rounded-lg flex items-center justify-center text-white text-sm">
              EI
            </span>
            EasyInvoice
          </Link>
          <nav className="hidden sm:flex items-center gap-1">
            {nav.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  location.pathname === item.to
                    ? "bg-blue-50 text-brand"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2 text-sm">
            {!isSupabaseConfigured && (
              <span className="text-amber-600 bg-amber-50 px-2 py-1 rounded text-xs">
                Local mode
              </span>
            )}
            {user ? (
              <span className="text-slate-500">{user.email}</span>
            ) : isSupabaseConfigured ? (
              <Link to="/login" className="text-brand font-medium">
                Sign in
              </Link>
            ) : null}
          </div>
        </div>
      </header>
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
        EasyInvoice — simple proforma, invoice, receipt & self-billed invoice generator
      </footer>
    </div>
  );
}
