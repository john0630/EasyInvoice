import type { TaxLedgerLine } from "../taxStorage";
import type { AccountantContext } from "./accountantContext";
import { categoriseBankLines, needsInput } from "./aiAccountant";
import { matchInvoice, type OpenDocument } from "./invoiceMatch";
import { matchLedgerLine } from "./ledgerMatch";
import { builtInProposal, findPayeeRule, proposalFromRule } from "./payeeRules";
import type { BankLineRecord, PayeeRule, Proposal } from "./types";

export type ProposeInput = {
  lines: BankLineRecord[];
  /** Every stored bank line, so documents and ledger lines already linked are not offered twice. */
  allLines: BankLineRecord[];
  rules: PayeeRule[];
  documents: OpenDocument[];
  ledger: TaxLedgerLine[];
  context: AccountantContext;
  apiKey: string;
  /** Owner answers to earlier questions, by bank line id. */
  answers?: Record<string, string>;
  fetchImpl?: typeof fetch;
};

function claimedIds(lines: BankLineRecord[], skip: ReadonlySet<string>) {
  const documents = new Set<string>();
  const ledger = new Set<string>();
  for (const line of lines) {
    if (skip.has(line.id) || line.status === "rejected" || !line.proposal) continue;
    if (line.proposal.action === "link_invoice" && line.proposal.document_id) {
      documents.add(line.proposal.document_id);
    }
    if (line.proposal.action === "link_ledger" && line.proposal.ledger_line_id) {
      ledger.add(line.proposal.ledger_line_id);
    }
  }
  return { documents, ledger };
}

/**
 * Proposals by bank line id. Order: a quoted or named invoice, an entry the
 * user already made, a remembered payee, built-in bank items, an amount-only
 * invoice match, then the AI. Matches come first so nothing is counted twice.
 */
export async function proposeForLines(input: ProposeInput): Promise<Map<string, Proposal>> {
  const proposals = new Map<string, Proposal>();
  const skip = new Set(input.lines.map((line) => line.id));
  const claimed = claimedIds(input.allLines, skip);
  const forAi: BankLineRecord[] = [];

  for (const line of input.lines) {
    const invoice = matchInvoice(line, input.documents, claimed.documents);
    const strongInvoice = invoice && invoice.confidence !== "low" ? invoice : null;
    const ledger = strongInvoice ? null : matchLedgerLine(line, input.ledger, claimed.ledger);
    const rule = findPayeeRule(line, input.rules);
    const proposal =
      strongInvoice ??
      ledger ??
      (rule ? proposalFromRule(rule, line) : null) ??
      builtInProposal(line, input.context.owner_name) ??
      invoice;
    if (proposal?.action === "link_invoice" && proposal.document_id) {
      claimed.documents.add(proposal.document_id);
    }
    if (proposal?.action === "link_ledger" && proposal.ledger_line_id) {
      claimed.ledger.add(proposal.ledger_line_id);
    }
    if (proposal) proposals.set(line.id, proposal);
    else forAi.push(line);
  }

  if (forAi.length === 0) return proposals;
  if (!input.apiKey.trim()) {
    for (const line of forAi) {
      proposals.set(
        line.id,
        needsInput("Enter an OpenAI API key so the AI accountant can suggest how to record this line."),
      );
    }
    return proposals;
  }
  const numbered = forAi.map((line, index) => ({ ...line, seq: index + 1 }));
  const answers: Record<number, string> = {};
  const answerFor = (line: BankLineRecord) => input.answers?.[line.id] || line.proposal?.owner_answer || "";
  numbered.forEach((line) => {
    const answer = answerFor(line);
    if (answer) answers[line.seq] = answer;
  });
  const bySeq = await categoriseBankLines({
    apiKey: input.apiKey,
    context: input.context,
    lines: numbered,
    answers,
    fetchImpl: input.fetchImpl,
  });
  for (const line of numbered) {
    const proposal = bySeq.get(line.seq) ?? needsInput("The AI did not answer for this line.");
    const answer = answerFor(line);
    proposals.set(line.id, answer ? { ...proposal, owner_answer: answer } : proposal);
  }
  return proposals;
}
