import type { IncomeSources, TaxForm } from "./types";

export function resolveTaxForm(sources: IncomeSources): TaxForm {
  return sources.has_business ? "B" : "BE";
}
