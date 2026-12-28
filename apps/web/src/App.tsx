import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Layout } from "@/components/Layout";
import { TaxDashboardPage } from "@/pages/TaxDashboardPage";
import { LoginPage } from "@/pages/LoginPage";
import { SignupPage } from "@/pages/SignupPage";
import { DocumentsPage } from "@/pages/DocumentsPage";
import { DocumentPage } from "@/pages/DocumentPage";
import { ImportPage } from "@/pages/ImportPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { TeamPage } from "@/pages/TeamPage";
import { SelfBilledListPage } from "@/pages/SelfBilledListPage";
import { SelfBilledPage } from "@/pages/SelfBilledPage";
import { TaxWizardPage } from "@/pages/TaxWizardPage";
import { TaxVaultPage } from "@/pages/TaxVaultPage";
import { TaxLedgerPage } from "@/pages/TaxLedgerPage";
import { TaxStatementsPage } from "@/pages/TaxStatementsPage";
import { TaxAssetsPage } from "@/pages/TaxAssetsPage";
import { TaxBankPage } from "@/pages/TaxBankPage";
import { TaxPackPage } from "@/pages/TaxPackPage";
import { isSupabaseConfigured } from "@/lib/supabase";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<TaxDashboardPage />} />
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/self-billed" element={<SelfBilledListPage />} />
          <Route path="/self-billed/new" element={<SelfBilledPage />} />
          <Route path="/self-billed/:id" element={<SelfBilledPage />} />
          <Route path="/documents/import" element={<ImportPage />} />
          <Route path="/documents/new/:kind" element={<DocumentPage />} />
          <Route path="/documents/:id" element={<DocumentPage />} />
          <Route path="/tax/wizard" element={<TaxWizardPage />} />
          <Route path="/tax/vault" element={<TaxVaultPage />} />
          <Route path="/tax/ledger" element={<TaxLedgerPage />} />
          <Route path="/tax/statements" element={<TaxStatementsPage />} />
          <Route path="/tax/assets" element={<TaxAssetsPage />} />
          <Route path="/tax/bank" element={<TaxBankPage />} />
          <Route path="/tax/pack" element={<TaxPackPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/team" element={<TeamPage />} />
          {isSupabaseConfigured && (
            <>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
            </>
          )}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
