/**
 * What an H-1B petition (Form I-129) costs an employer in all: the form's fee plus the fees the law adds, by the
 * employer's size and what the petition asks for. Every amount is FEE_SCHEDULE's; this file only says which are due.
 * When each is due: USCIS's page on H and L filing fees (H1B_FEE_RULES) and the I-129's instructions, read Dec 25 2026.
 */
import { FEE_SCHEDULE as S } from "@/lib/perm";

export const H1B_FEE_RULES = "https://www.uscis.gov/forms/h-and-l-filing-fees-for-form-i-129-petition-for-a-nonimmigrant-worker";
export const H1B_FEE_ENTRY = `${S.source}?topic_id=97264`;

/** `nonprofit` is one with more than 25 employees that isn't a school, a college or a research nonprofit (those pay no training fee). */
export type H1bEmployer = "regular" | "small" | "nonprofit";
/** `new`: a first H-1B petition for the worker, or a change of employer. The other two are the same employer extending. */
export type H1bFiling = "new" | "first-extension" | "later-extension";

export interface H1bFees {
  form: number;
  asylum: number;
  training: number;
  fraud: number;
  total: number;
}

export function h1bPetitionFees(employer: H1bEmployer, filing: H1bFiling, online = false): H1bFees {
  const form = employer === "regular" ? (online ? S.i129H1bOnline : S.i129H1bPaper) : S.i129H1bSmall;
  const asylum = S.asylumProgramFee[employer];
  const training = filing === "later-extension" ? 0 : employer === "small" ? S.h1bTraining.small : S.h1bTraining.regular;
  const fraud = filing === "new" ? S.h1bFraud : 0;
  return { form, asylum, training, fraud, total: form + asylum + training + fraud };
}
