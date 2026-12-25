/**
 * What a saved case has filed with DOL, from its own fields alone: the filing day of its PERM and of its wage request,
 * and whether one of them is still undecided. The case page's estimate (caseStepEstimate.ts) and the line that sets a
 * case beside the month DOL is deciding (convex/lib/dolPlace.ts) read one rule. Pure, so Convex can import it without
 * the estimators.
 */
import { programOf } from "@/lib/flagCaseNumber";
import { parseCaseNumber } from "@/lib/permCaseNumber";
import { isFinalDolStatus } from "@convex/lib/dolFinal";
import { eta9089Filed, i140Filed, i485Filed, type FiledInput } from "@convex/lib/perm/filed";

/** The fields of a saved case this reads. */
export interface DolWaitCase extends Omit<FiledInput, "caseBasis"> {
  caseStatus?: string | null;
  caseNumber?: string | null;
  pwdCaseNumber?: string | null;
  eta9089CaseNumber?: string | null;
  pwdFilingDate?: string | null;
  pwdDeterminationDate?: string | null;
  eta9089FilingDate?: string | null;
  eta9089CertificationDate?: string | null;
  eta9089DenialDate?: string | null;
  liveStatus?: string | null;
  liveStatusIsFinal?: boolean | null;
}

/** A step after DOL's, held on the case: an I-140 or I-485 filed, by its day, its number or a decision, or NVC's case made. */
export const pastDol = (c: DolWaitCase & { nvcReceivedDate?: string | null; nvcCaseNumber?: string | null }): boolean =>
  i140Filed(c) || i485Filed(c) || !!c.nvcReceivedDate || !!c.nvcCaseNumber;

/** Decode a FLAG number's filing day, or null for an empty or malformed one. */
function decodeDay(num: string | null | undefined): string | null {
  if (!num) return null;
  return parseCaseNumber(num)?.filingDate ?? null;
}

/**
 * The day each DOL filing was made: the entered date first, then the day in the step's own number, then the day in the
 * watched number when it's that program's.
 */
export function dolFiledDays(c: DolWaitCase): { perm: string | null; pwd: string | null } {
  const watched = c.caseNumber?.trim() || null;
  const program = watched ? programOf(watched) : null;
  return {
    perm: c.eta9089FilingDate?.trim() || decodeDay(c.eta9089CaseNumber) || (program === "perm" ? decodeDay(watched) : null),
    pwd: c.pwdFilingDate?.trim() || decodeDay(c.pwdCaseNumber) || (program === "pwd" ? decodeDay(watched) : null),
  };
}

/**
 * Whether a case has something filed with DOL and undecided, from its own fields alone: when the figures behind the
 * estimate couldn't be read, the case page says so for these cases and stays quiet for the rest.
 */
export function waitsOnDol(input: DolWaitCase & { pastDol?: boolean }): boolean {
  if (input.caseStatus === "closed" || input.pastDol) return false;
  const watched = input.caseNumber?.trim() || null;
  const program = watched ? programOf(watched) : null;
  if (input.eta9089FilingDate?.trim() || eta9089Filed(input) || program === "perm") {
    if (input.eta9089CertificationDate || input.eta9089DenialDate) return false;
    return !(program === "perm" && (input.liveStatusIsFinal === true || isFinalDolStatus(input.liveStatus ?? "")));
  }
  return !input.pwdDeterminationDate && !!(input.pwdFilingDate?.trim() || input.pwdCaseNumber?.trim() || program === "pwd");
}
