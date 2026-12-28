import type { TaxBooks, TaxLedgerLine } from "./taxStorage";

export type WizardBooksKind = "capital_purchase" | "drawing";

export function wizardBooksLineId(ya: number, kind: WizardBooksKind): string {
  return `wizard-${ya}-${kind.replace("_", "-")}`;
}

export function wizardBooksAmountFromLedger(
  ledger: TaxLedgerLine[],
  ya: number,
  kind: WizardBooksKind,
): number {
  const line = ledger.find((item) => item.id === wizardBooksLineId(ya, kind));
  return line?.amount ?? 0;
}

export function otherBooksAmountFromLedger(
  ledger: TaxLedgerLine[],
  ya: number,
  kind: WizardBooksKind,
): number {
  const wizardId = wizardBooksLineId(ya, kind);
  return ledger
    .filter(
      (line) => line.ya === ya && line.kind === kind && line.id !== wizardId,
    )
    .reduce((sum, line) => sum + line.amount, 0);
}

/** The ledger with the wizard's unsaved capital-purchase and drawing amounts in place of the saved ones. */
export function ledgerWithWizardBooks(
  ledger: TaxLedgerLine[],
  ya: number,
  amounts: Record<WizardBooksKind, number>,
): TaxLedgerLine[] {
  const kinds: WizardBooksKind[] = ["capital_purchase", "drawing"];
  const ids = new Set(kinds.map((kind) => wizardBooksLineId(ya, kind)));
  const next = ledger.filter((line) => !ids.has(line.id));
  for (const kind of kinds) {
    if (amounts[kind] <= 0) continue;
    const existing = ledger.find((line) => line.id === wizardBooksLineId(ya, kind));
    next.push(buildWizardBooksLine({ ya, kind, amount: amounts[kind], existing }));
  }
  return next;
}

export function suggestedOpeningCapital(books: TaxBooks): number {
  return Math.max(
    0,
    books.opening_cash +
      books.opening_receivables +
      books.opening_assets -
      books.opening_payables,
  );
}

export function booksBalanceHint(difference: number): string {
  if (difference === 0) {
    return "The books balance. Assets equal payables plus owner's capital.";
  }
  const amount = Math.abs(difference).toLocaleString("en-MY", {
    maximumFractionDigits: 2,
  });
  if (difference > 0) {
    return `The books are RM${amount} apart. Common causes: closing receivables or cash are higher than the records, or drawings / opening capital are too low.`;
  }
  return `The books are RM${amount} apart. Common causes: closing payables or opening capital are too high, or a drawing or expense is missing.`;
}

export function buildWizardBooksLine(input: {
  ya: number;
  kind: WizardBooksKind;
  amount: number;
  existing?: TaxLedgerLine | null;
}): TaxLedgerLine {
  const label =
    input.kind === "capital_purchase"
      ? "Equipment and assets bought this year"
      : "Money taken out for personal use";
  return {
    id: wizardBooksLineId(input.ya, input.kind),
    ya: input.ya,
    date: input.existing?.date ?? `${input.ya}-12-31`,
    description: input.existing?.description || label,
    amount: input.amount,
    kind: input.kind,
    tax_treatment: "taxable",
    relief_type: null,
    source: input.existing?.source ?? "manual",
    vault_file_id: input.existing?.vault_file_id ?? null,
    source_document_id: input.existing?.source_document_id ?? null,
    claimed:
      input.kind === "capital_purchase" ? Boolean(input.existing?.claimed) : false,
    claimed_at:
      input.kind === "capital_purchase" && input.existing?.claimed
        ? input.existing.claimed_at ?? null
        : null,
  };
}
