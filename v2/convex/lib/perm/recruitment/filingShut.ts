/**
 * Whether an ETA 9089 not filed yet can still go in on the case's own wage determination and recruitment, and the one
 * sentence that says why it can't and what the case needs. The case page, the form and the assistant all read this, so
 * none of them calls a window open that never opened. It adds no rule of its own: the days come from
 * recruitmentStanding, and what the determination limits from pwdValidity.ts (20 CFR 656.40(c), 656.17(e)).
 */
import { easternDay } from "../../time";
import { shortDate } from "../../months";
import { FILING_WINDOW_CLOSE_DAYS } from "../constants";
import { calculateRecruitmentExpiration, getFirstRecruitmentDate } from "../dates/filingWindow";
import { getFirstRecruitmentStepForPwd, pwdBearingFromCase } from "../dates/pwdValidity";
import { eta9089Filed, type FiledInput } from "../filed";
import { needsLaborCertification } from "../greenCard";
import { caseTypeOf } from "../workVisa";
import { recruitmentDaysOf, recruitmentStanding } from "./standing";

export interface FilingShut {
  /**
   * "not-begun": the determination expired with no step entered. "began-late": the first step came after it expired.
   * "began-early": the first step came before DOL issued it, and it has expired. "issue-day-missing": whether the
   * expiry matters turns on the day DOL issued it, which isn't entered. "no-day": the first day to file falls after the
   * last. "too-old": the first step is over 180 days old.
   */
  why: "not-begun" | "began-late" | "began-early" | "issue-day-missing" | "no-day" | "too-old";
  /** The last day the ETA 9089 could go in: the determination's expiry for the first four, the window's close after. */
  on: string;
  /** The first recruitment step ("began-late", "began-early") or the first day to file ("no-day"). */
  from?: string;
  /** The case needs a new wage determination, beside or instead of new recruitment. */
  newWage?: boolean;
  /** The last day this recruitment can be filed on with a new determination. None once it's too old for one. */
  recruitmentLasts?: string;
}

/** Null while the ETA 9089 can go in, now or on a day ahead, once it's filed, and for a case that files none. */
export function filingShut(caseData: object, today: string = easternDay()): FilingShut | null {
  if (caseTypeOf(caseData) !== "green-card" || !needsLaborCertification(caseData)) return null;
  if (eta9089Filed(caseData as FiledInput)) return null;
  const days = recruitmentDaysOf(caseData as Record<string, unknown>);
  const expires = days.pwdExpirationDate;
  const bearing = pwdBearingFromCase(days);
  if (bearing === "not-begun") return expires! < today ? { why: "not-begun", on: expires! } : null;

  const firstStep = getFirstRecruitmentStepForPwd(days);
  const { opens, closes, noDayToFile } = recruitmentStanding(days, today);
  // The last day these steps can be filed on, whatever the determination does.
  const lasts = calculateRecruitmentExpiration(getFirstRecruitmentDate(days));
  if (!closes || !lasts) return null;
  const usable = lasts >= today && !(opens && opens > lasts);
  const needs = { newWage: true, ...(usable ? { recruitmentLasts: lasts } : {}) };

  if (bearing === "began-after") return { why: "began-late", on: closes, from: firstStep, ...needs };
  if (closes >= today && !noDayToFile) return null;
  if (closes < lasts && bearing === "began-before" && closes < today) return { why: "began-early", on: closes, from: firstStep, ...needs };
  if (closes < lasts && bearing === "determination-unknown" && usable) return { why: "issue-day-missing", on: closes };
  // Without its issue day the expiry may not limit these steps, and here their own last day settles it anyway.
  const last = bearing === "determination-unknown" ? lasts : closes;
  const expired = !!expires && (expires < today || last < lasts);
  if (opens && opens > last) return { why: "no-day", on: last, from: opens, ...(expired ? needs : {}) };
  return { why: "too-old", on: last, ...(expired ? needs : {}) };
}

const day = (iso: string) => shortDate(iso) ?? iso;

/** What a case that can't be filed needs, inside a sentence. */
function needsOf({ newWage, recruitmentLasts }: FilingShut): string {
  if (!newWage) return "new recruitment";
  return recruitmentLasts
    ? `a new wage determination, and new recruitment unless the ETA 9089 is filed by ${day(recruitmentLasts)}`
    : "a new wage determination and new recruitment";
}

/** The determination expired with no step entered: said here and beside the day recruitment has to begin by. */
export const notBegunLine = (expired: string) =>
  `The PWD expired ${day(expired)}, and no recruitment step is entered. If the first one began by then, enter its date. If not, the case needs a new wage determination.`;

/** Why the ETA 9089 can't be filed on these dates and what to do, or null while it can be. */
export function cantFileLine(caseData: object, today: string = easternDay()): string | null {
  const shut = filingShut(caseData, today);
  if (!shut) return null;
  const { why, on, from = on } = shut;
  const needs = needsOf(shut);
  const expiry = `The wage determination ${on < today ? "expired" : "expires"} ${day(on)}`;
  switch (why) {
    case "not-begun":
      return notBegunLine(on);
    case "began-late":
      return `${expiry}, before recruitment ${from <= today ? "began" : "begins"} on ${day(from)}, so the ETA 9089 can't be filed on that determination. The case needs ${needs}.`;
    case "began-early":
      return `${expiry}. Recruitment began ${day(from)}, before DOL issued the determination, so the ETA 9089 had to be filed by the expiration day. If so, add the filing day. If not, the case needs ${needs}.`;
    case "issue-day-missing":
      return `${expiry}, and DOL's issue day isn't entered. Add that day: if recruitment began on or after the issue day, the ETA 9089 can still be filed.`;
    case "no-day":
      return `These dates leave no day to file the ETA 9089. The first would be ${day(from)}, and the last ${on < today ? "was" : "is"} ${day(on)}. The case needs ${needs}.`;
    case "too-old":
      return `The filing window closed ${day(on)}, ${FILING_WINDOW_CLOSE_DAYS} days after the first recruitment step. If the ETA 9089 was filed by then, add the filing day. If not, the case needs ${needs}.`;
  }
}
