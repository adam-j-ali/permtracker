/**
 * A K-1 fiancé(e)'s road (Form I-129F, the visa, the wedding, then the I-485): the day to marry by, as the road, the case
 * page and the Monday email say it. The switch that keeps a K-1 road closed until its Privacy Policy line is live is
 * K1_ROAD (./roadSwitches.ts).
 *
 * The day is the one rule the public calculator uses (./perm/calculators/k1Marriage.ts, with the law it rests on): 90
 * days from the entry, the day of entry counted as day one.
 *
 * A K-2 is the K-1's child on the same petition (8 CFR 214.2(k)(3)): a household member of the K-1's case
 * (./derivative.ts) with a visa, an entry and an I-485 of their own. The wedding is the parent's, so nothing here
 * counts days on the child's case.
 *
 * Pure: the road (./road/caseRoadView.ts), the case page and the Monday email read the same rule.
 */
import { isDerivative } from "./derivative";
import { formatDays } from "./format";
import { k1MarriageDeadline, type K1MarriageResult } from "./perm/calculators/k1Marriage";
import { isValidISODate } from "./perm/dates";

/** What the day to marry by is called wherever it's listed. */
export const K1_MARRY_LABEL = "Marry by";

/** The guide's part with the public calculator for this day, linked wherever the road says it. */
export const K1_MARRY_PAGE = "/guides/marrying-a-us-citizen#the-day-to-marry-by-on-a-k-1";

/** A case, read for its K-1 facts: any object, its other fields ignored. */
type K1Facts = object;

const dayOf = (c: K1Facts, field: string): string | null => {
  const v = (c as Record<string, unknown>)[field];
  return typeof v === "string" && isValidISODate(v) ? v : null;
};

/** Where `today` sits against the day to marry by; null before the entry is in, once they've married, or on a K-2's case. */
function waitingToMarry(c: K1Facts, today: string): K1MarriageResult | null {
  const entered = dayOf(c, "k1EntryDate");
  if (!entered || dayOf(c, "k1MarriageDate") || isDerivative(c) || !isValidISODate(today)) return null;
  return k1MarriageDeadline({ entered, today });
}

/** The last day to marry; null when there's none to give (waitingToMarry). */
export function k1MarryBy(c: K1Facts): string | null {
  const entered = dayOf(c, "k1EntryDate");
  return entered ? (waitingToMarry(c, entered)?.marryBy ?? null) : null;
}

/** Beside the road's wedding step until the wedding is in: the day to marry by. */
export function k1MarryEvents(c: K1Facts): { label: string; date: string }[] {
  const by = k1MarryBy(c);
  return by ? [{ label: K1_MARRY_LABEL, date: by }] : [];
}

/**
 * What a K-1 case's page says under the wedding step, in sentences: the day to marry by and the days left, or that it
 * has passed. Empty without the day of entry and once they've married. `day` writes a date the way the page does.
 */
export function k1MarryLines(c: K1Facts, today: string, day: (iso: string) => string): string[] {
  const r = waitingToMarry(c, today);
  if (!r) return [];
  if (r.stage === "open") {
    return [
      `Marry by ${day(r.marryBy)}: ${r.daysLeft === 0 ? "that's today" : `${formatDays(r.daysLeft)} left`}.`,
      "That's 90 days with the day you entered as the first. If your I-94 ends sooner, go by that day.",
      "It has to be the citizen who filed the I-129F. The I-485 can be filed after the wedding.",
    ];
  }
  return [`The day to marry by was ${day(r.marryBy)}.`, "K-1 status ends after 90 days and can't be extended, so talk to an immigration attorney now."];
}

/**
 * What a K-1 road says this week, for the Monday email: the day to marry by, from the day of entry through that day,
 * until the wedding is in. Nothing otherwise. `day` writes a date the way the email does.
 */
export function k1WeekLines(c: K1Facts, today: string, day: (iso: string) => string): string[] {
  const r = waitingToMarry(c, today);
  const entered = dayOf(c, "k1EntryDate");
  return r?.stage === "open" && entered && today >= entered ? [`Your 90 days to marry are running. Marry by ${day(r.marryBy)}.`] : [];
}
