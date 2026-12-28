import { useCallback, useEffect, useMemo, useState } from "react";
import { useDocumentOps } from "@/hooks/useDocument";
import type { OrganizationSettings } from "@/lib/supabase";
import { resolveDocumentSeller } from "@/lib/bulkDownloadDocuments";
import { isSupabaseConfigured } from "@/lib/supabase";
import { listBusinesses, otherPartyBusinessIds } from "@/lib/localCatalog";
import { importDocumentAsBusinessIncome } from "@/lib/taxImport";
import { attachInvoiceEvidence } from "@/lib/taxInvoiceEvidence";
import { saveManualLedgerLineWithAttachment } from "@/lib/taxManualLedgerSave";
import {
  deleteLedgerLine,
  loadTaxState,
  saveLedgerLine,
  TAX_STATE_EVENT,
  type TaxLedgerLine,
  type TaxState,
} from "@/lib/taxStorage";
import { persistUploadedTaxVaultFile, resolveUploadMimeType, uploadTaxFile } from "@/lib/taxUploads";
import { buildAccountantContext } from "@/lib/bank/accountantContext";
import { readReceiptWithAi, type ReceiptReading } from "@/lib/bank/aiAccountant";
import { openDocumentsFrom, type SourceDocument } from "@/lib/bank/bankPage";
import {
  deleteBankStatement,
  deletePayeeRule,
  loadBankState,
  saveBankLines,
  saveBankStatement,
  savePayeeRule,
} from "@/lib/bank/bankStorage";
import { missingEvidenceItems, type MissingEvidenceItem } from "@/lib/bank/evidence";
import { importStatementFile, type ImportFileResult } from "@/lib/bank/importStatement";
import { ruleFromProposal } from "@/lib/bank/payeeRules";
import { extractPdfTextItems, itemsToPageText } from "@/lib/bank/pdfText";
import { browserPdfjs, renderPdfFirstPage } from "@/lib/bank/pdfjsBrowser";
import { acceptBankLine, rejectBankLine, unpostBankLine, type PostDeps } from "@/lib/bank/post";
import { proposeForLines } from "@/lib/bank/propose";
import type { BankLineRecord, BankState, Proposal } from "@/lib/bank/types";

export type RememberOption = { contains: string } | null;

function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}

export function useBankAccountant(orgId: string | null, settings: OrganizationSettings | null) {
  const { listDocuments, loadDocument } = useDocumentOps(orgId, settings);
  const [bank, setBank] = useState<BankState>(loadBankState);
  const [tax, setTax] = useState<TaxState>(loadTaxState);
  const [docs, setDocs] = useState<SourceDocument[]>([]);

  useEffect(() => {
    const refresh = () => {
      setBank(loadBankState());
      setTax(loadTaxState());
    };
    refresh();
    window.addEventListener(TAX_STATE_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(TAX_STATE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [orgId]);

  useEffect(() => {
    let cancelled = false;
    void listDocuments()
      .then((rows) => {
        if (!cancelled) setDocs(rows as SourceDocument[]);
      })
      .catch(() => {
        if (!cancelled) setDocs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [listDocuments]);

  const otherPartyIds = useMemo(
    () => (isSupabaseConfigured ? new Set<string>() : otherPartyBusinessIds(listBusinesses())),
    [],
  );
  const openDocuments = useMemo(() => openDocumentsFrom(docs, otherPartyIds), [docs, otherPartyIds]);

  const context = useMemo(() => {
    const latest = [...bank.statements].sort((a, b) => b.period_end.localeCompare(a.period_end))[0];
    const ya = latest ? Number(latest.period_end.slice(0, 4)) : new Date().getFullYear();
    const businesses = isSupabaseConfigured
      ? [settings?.seller_name ?? ""]
      : listBusinesses()
          .filter((business) => business.owned_by_me !== false)
          .map((business) => business.name);
    return buildAccountantContext({
      ya,
      ownerName: tax.profile?.full_name ?? "",
      businessNames: businesses,
      usageProfiles: tax.usageProfiles,
      openDocuments,
    });
  }, [bank.statements, tax.profile, tax.usageProfiles, openDocuments, settings]);

  const evidenceItems = useMemo(
    () => missingEvidenceItems(bank.lines, tax.ledger),
    [bank.lines, tax.ledger],
  );

  const propose = useCallback(
    async (lines: BankLineRecord[], apiKey: string, answers?: Record<string, string>) => {
      if (lines.length === 0) return;
      const current = loadBankState();
      const proposals = await proposeForLines({
        lines,
        allLines: current.lines,
        rules: current.rules,
        documents: openDocuments,
        ledger: loadTaxState().ledger,
        context,
        apiKey,
        answers,
      });
      await saveBankLines(
        lines.map((line) => ({ ...line, proposal: proposals.get(line.id) ?? line.proposal })),
      );
    },
    [openDocuments, context],
  );

  /** Re-runs the matching that needs no AI; earlier AI or user answers stay when nothing matches now. */
  const recheck = useCallback(
    async (lines: BankLineRecord[]) => {
      const targets = lines.filter((line) => line.status === "pending" && line.proposal?.origin !== "user");
      if (targets.length === 0) return;
      const current = loadBankState();
      const proposals = await proposeForLines({
        lines: targets,
        allLines: current.lines,
        rules: current.rules,
        documents: openDocuments,
        ledger: loadTaxState().ledger,
        context,
        apiKey: "",
      });
      await saveBankLines(
        targets.map((line) => {
          const next = proposals.get(line.id);
          const keep = next?.action === "needs_input" && line.proposal?.origin === "ai";
          return { ...line, proposal: keep ? line.proposal : (next ?? line.proposal) };
        }),
      );
    },
    [openDocuments, context],
  );

  const importFiles = useCallback(
    async (
      file: File,
      apiKey: string,
      replace: boolean,
    ): Promise<ImportFileResult> => {
      const result = await importStatementFile(
        file,
        loadBankState(),
        {
          pdfjs: await browserPdfjs(),
          apiKey,
          upload: uploadTaxFile,
          saveVaultFile: persistUploadedTaxVaultFile,
          saveStatement: saveBankStatement,
          saveLines: saveBankLines,
          deleteStatement: deleteBankStatement,
          newId: () => crypto.randomUUID(),
        },
        { replace },
      );
      if (result.status === "imported") {
        await propose(
          result.lines.filter((line) => line.status === "pending"),
          apiKey,
        );
      }
      return result;
    },
    [propose],
  );

  const importDocument = useCallback(
    async (documentId: string): Promise<TaxLedgerLine | null> => {
      const doc = docs.find((item) => item.id === documentId);
      if (!doc) return null;
      const result = await importDocumentAsBusinessIncome(
        {
          id: doc.id,
          kind: doc.kind,
          number: doc.number,
          issue_date: doc.issue_date,
          grand_total: Number(doc.grand_total),
          amount_paid: null,
          business_id: doc.business_id ?? null,
        },
        Number(doc.issue_date.slice(0, 4)),
      );
      if (!result.ok) throw new Error(result.reason);
      return result.line;
    },
    [docs],
  );

  const postDeps: PostDeps = useMemo(
    () => ({ saveLedgerLine, deleteLedgerLine, saveBankLines, importDocument }),
    [importDocument],
  );

  const attachInvoicePdf = useCallback(
    async (ledgerLineId: string) => {
      const line = loadTaxState().ledger.find((item) => item.id === ledgerLineId);
      if (!line || line.vault_file_id || !line.source_document_id) return;
      const form = await loadDocument(line.source_document_id);
      if (!form) return;
      await attachInvoiceEvidence(line, {
        form,
        seller: resolveDocumentSeller(line.source_document_id, orgId, settings),
      });
    },
    [loadDocument, orgId, settings],
  );

  const accept = useCallback(
    async (line: BankLineRecord, proposal: Proposal, remember: RememberOption = null) => {
      const statement = loadBankState().statements.find((item) => item.id === line.statement_id) ?? null;
      const accepted = await acceptBankLine(
        line,
        proposal,
        { statement, ledger: loadTaxState().ledger },
        postDeps,
      );
      if (remember && proposal.action === "post") {
        await savePayeeRule(
          ruleFromProposal(line, proposal, { id: crypto.randomUUID(), contains: remember.contains }),
        );
      }
      if (proposal.action === "link_invoice" && accepted.ledger_line_id) {
        try {
          await attachInvoicePdf(accepted.ledger_line_id);
        } catch {
          // The invoice can still be attached from the ledger page.
        }
      }
      return accepted;
    },
    [postDeps, attachInvoicePdf],
  );

  const reject = useCallback((line: BankLineRecord) => rejectBankLine(line, { saveBankLines }), []);

  const unpost = useCallback(
    (line: BankLineRecord) => unpostBankLine(line, loadTaxState().ledger, postDeps),
    [postDeps],
  );

  const removeStatement = useCallback(
    async (statementId: string) => {
      const posted = loadBankState().lines.filter(
        (line) => line.statement_id === statementId && line.ledger_line_id,
      );
      for (const line of posted) await unpostBankLine(line, loadTaxState().ledger, postDeps);
      await deleteBankStatement(statementId);
    },
    [postDeps],
  );

  const attachEvidence = useCallback(async (item: MissingEvidenceItem, file: File) => {
    await saveManualLedgerLineWithAttachment(item.ledgerLine, file);
  }, []);

  const readReceipt = useCallback(
    async (file: File, apiKey: string): Promise<ReceiptReading> => {
      let text = "";
      let imageDataUrl: string | undefined;
      if (resolveUploadMimeType(file) === "application/pdf") {
        const data = new Uint8Array(await file.arrayBuffer());
        text = itemsToPageText(await extractPdfTextItems(data.slice(), await browserPdfjs())).join("\n\n");
        if (!text.trim()) imageDataUrl = await renderPdfFirstPage(data.buffer);
      } else {
        imageDataUrl = await readDataUrl(file);
      }
      const result = await readReceiptWithAi({ apiKey, text: text || undefined, imageDataUrl });
      if (!result.ok) throw new Error(result.error);
      return result.receipt;
    },
    [],
  );

  const saveUnmatchedReceipt = useCallback(async (file: File) => {
    const ya = context.ya;
    const uploaded = await uploadTaxFile(file, { ya: String(ya) });
    await persistUploadedTaxVaultFile({
      id: uploaded.id,
      ya,
      original_filename: file.name,
      mime_type: resolveUploadMimeType(file),
      category: "",
      relief_type: null,
      date: null,
      amount: null,
      description: "",
      storage_path: uploaded.relativePath,
    });
  }, [context.ya]);

  return {
    bank,
    tax,
    openDocuments,
    context,
    evidenceItems,
    importFiles,
    propose,
    recheck,
    accept,
    reject,
    unpost,
    removeStatement,
    attachEvidence,
    readReceipt,
    saveUnmatchedReceipt,
    deletePayeeRule,
  };
}
