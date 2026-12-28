/**
 * The choices a person can make about a case's two newspaper ads. No other file decides what day an ad may run.
 *
 * A professional journal ad in place of one of them. 20 CFR 656.17(e)(1)(i)(B)(4), read from eCFR on Dec 22 2026: "If
 * the job involved in the application requires experience and an advanced degree, and a professional journal normally
 * would be used to advertise the job opportunity, the employer may, in lieu of one of the Sunday advertisements, place
 * an advertisement in the professional journal most likely to bring responses from able, willing, qualified, and
 * available U.S. workers."
 *
 * The rule sits under professional occupations, (e)(1), so the choice counts only while the case is marked as one. The
 * case keeps the journal ad where the second ad's date is, so everything that counts two ads still counts two. What
 * changes is what the rule says about that ad: it needn't run on a Sunday, or a week from the other ad, or after it. It
 * is still one of the mandatory steps, at least 30 and no more than 180 days before the filing.
 *
 * No Sunday newspaper. 656.17(e)(1)(i)(B)(2), professional jobs, read from eCFR on Dec 28 2026: "If the job
 * opportunity is located in a rural area of intended employment that does not have a newspaper with a Sunday edition,
 * the employer may use the edition with the widest circulation in the area of intended employment." 656.17(e)(2)(ii)(B)
 * says the same for every other job ("may use the newspaper edition with the widest circulation"), so this choice holds
 * for both kinds. Neither ad then has to be on a Sunday; the second still runs after the first.
 *
 * Both are the person's own choice on the case: nothing here works them out from a date, a place or a job title.
 */
import { SUNDAY_ADS_MIN_GAP_DAYS } from "../constants";

export interface AdChoices {
  isProfessionalOccupation?: boolean | null;
  /** The second ad ran, or will run, in a professional journal. */
  sundayAdSecondInJournal?: boolean | null;
  /** The job is in a rural area whose newspaper has no Sunday edition. */
  noSundayPaper?: boolean | null;
}

export type Ad = "first" | "second";

/** Whether the case's second ad is a professional journal's. */
export function secondAdInJournal(c: AdChoices): boolean {
  return c.isProfessionalOccupation === true && c.sundayAdSecondInJournal === true;
}

/** Whether that ad has to run on a Sunday. */
export function adOnSunday(ad: Ad, c: AdChoices): boolean {
  if (c.noSundayPaper === true) return false;
  return ad === "first" || !secondAdInJournal(c);
}

/** The ad whose day a case field holds. */
export const AD_OF_FIELD: Partial<Record<string, Ad>> = { sundayAdFirstDate: "first", sundayAdSecondDate: "second" };

/** Whether a case field takes Sundays only. */
export function dayMustBeSunday(field: string, c: AdChoices): boolean {
  const ad = AD_OF_FIELD[field];
  return !!ad && adOnSunday(ad, c);
}

/**
 * The least days from the first newspaper ad to the second: a week between two Sundays. With no Sunday paper the rule
 * asks only that the second runs after the first.
 */
export function secondAdMinGapDays(c: AdChoices): number {
  return c.noSundayPaper === true ? 1 : SUNDAY_ADS_MIN_GAP_DAYS;
}

/** Words written for Sunday ads, as this case has them: "First Sunday ad" reads "First newspaper ad" with no Sunday paper. */
export function adWords(text: string, c: AdChoices): string {
  if (c.noSundayPaper !== true) return text;
  return text.replace(/Sunday (?:newspaper )?ad/g, (_, at: number) => (at === 0 ? "Newspaper ad" : "newspaper ad"));
}

export const JOURNAL_AD_NAME = "Professional journal ad";

/**
 * An ad's name where the case's choices change it, else undefined: a journal ad's own, and with no Sunday paper the
 * newspaper's ("Newspaper ad" beside a journal ad, where there's only one).
 */
export function otherAdName(ad: Ad, c: AdChoices): string | undefined {
  if (ad === "second" && secondAdInJournal(c)) return JOURNAL_AD_NAME;
  if (c.noSundayPaper !== true) return undefined;
  if (secondAdInJournal(c)) return "Newspaper ad";
  return ad === "first" ? "First newspaper ad" : "Second newspaper ad";
}

/** Any ad's name on this case. */
export function adName(ad: Ad, c: AdChoices): string {
  return otherAdName(ad, c) ?? (ad === "first" ? "First Sunday ad" : "Second Sunday ad");
}

/** A changed name where space is short or inside a sentence: the journal's is "Journal ad". */
export function shortAdName(name: string): string {
  return name === JOURNAL_AD_NAME ? "Journal ad" : name;
}

/** When the journal is allowed, for whoever is asked to choose it. */
export const JOURNAL_AD_RULE =
  "Allowed only when the job needs both experience and an advanced degree, and a professional journal is where such a job is normally advertised.";

/** When the widest-read edition is allowed, for whoever is asked to choose it. */
export const NO_SUNDAY_PAPER_RULE =
  "Allowed only when the job is in a rural area whose newspaper has no Sunday edition. The ads then run in the edition with the widest circulation there.";

export const NO_SUNDAY_PAPER_LABEL = "The area has no Sunday newspaper";
