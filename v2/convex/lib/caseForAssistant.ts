import { withoutCourtDetails } from "./courtHearings";
import { withoutFirmDetails } from "./firmDetails";
import { withoutPersonalOnlyDetails } from "./perm/greenCard";

/** A case's files as the assistant reads them: what each is, never where it opens or how storage names it. */
export function filesInWords<D extends { name: string; category?: string; step?: string; uploadedAt?: number }>(documents: readonly D[] | null | undefined) {
  return (documents ?? []).map(({ name, category, step, uploadedAt }) => ({ name, category, step, uploadedAt }));
}

/**
 * A whole case as the assistant may read it, however it got there: never the owner, the employer's FEIN (the assistant
 * has no use for a tax id), the immigration court and its hearings, what stays with the person's own pages, or the
 * firm's groups and who each to-do is given to.
 */
export function caseForAssistant(c: object): Record<string, unknown> {
  const { userId: _userId, employerFein: _fein, documents, ...rest } = withoutFirmDetails(c) as Record<string, unknown>;
  const read = withoutPersonalOnlyDetails(withoutCourtDetails(rest));
  return documents ? { ...read, documents: filesInWords(documents as Parameters<typeof filesInWords>[0]) } : read;
}
