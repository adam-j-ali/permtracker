/**
 * What an H-1B petition (Form I-129) costs an employer in all: the form's fee plus the fees the law adds, by the
 * employer's size and kind and what the petition asks for. Every amount is FEE_SCHEDULE's; this file only says which are
 * due. When each is due: USCIS's page on H and L filing fees (H1B_FEE_RULES) and 8 CFR 106.1(f) and 106.2, read with
 * the schedule on FEE_SCHEDULE.h1bReadIso.
 */
import { FEE_SCHEDULE as S } from "@/lib/perm";

export const H1B_FEE_RULES = "https://www.uscis.gov/forms/h-and-l-filing-fees-for-form-i-129-petition-for-a-nonimmigrant-worker";
export const H1B_FEE_ENTRY = `${S.source}?topic_id=97264`;

export type H1bEmployerSize = "over-25" | "up-to-25";
/** `exempt`: a nonprofit that pays no training fee either (a school, a college, a research group, clinical training). */
export type H1bEmployerKind = "company" | "nonprofit" | "exempt";
/** `new`: a first H-1B petition for the worker, or a change of employer. The other two are the same employer extending. */
export type H1bFiling = "new" | "first-extension" | "later-extension";

export interface H1bPetition {
  size: H1bEmployerSize;
  kind: H1bEmployerKind;
  filing: H1bFiling;
  /** Over 50% of the employer's 50 or more US employees are on H-1B or L-1. */
  mostlyVisaStaff?: boolean;
  online?: boolean;
}

export interface H1bFees {
  form: number;
  asylum: number;
  training: number;
  fraud: number;
  staff: number;
  total: number;
}

export function h1bPetitionFees({ size, kind, filing, mostlyVisaStaff = false, online = false }: H1bPetition): H1bFees {
  const small = size === "up-to-25";
  const company = kind === "company";
  const form = small || !company ? S.i129H1bSmall : online ? S.i129H1bOnline : S.i129H1bPaper;
  const asylum = S.asylumProgramFee[!company ? "nonprofit" : small ? "small" : "regular"];
  const training = kind === "exempt" || filing === "later-extension" ? 0 : S.h1bTraining[small ? "small" : "regular"];
  const fraud = filing === "new" ? S.h1bFraud : 0;
  const staff = mostlyVisaStaff && !small ? S.h1bMostlyVisaStaff : 0;
  return { form, asylum, training, fraud, staff, total: form + asylum + training + fraud + staff };
}
