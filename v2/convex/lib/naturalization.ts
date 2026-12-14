/**
 * Naturalization (Form N-400), the road after the green card: the first day the person can file, as the road, the case
 * page and the Monday email say it. The switch that keeps an N-400 road closed until its Privacy Policy line is live is
 * N400_ROAD (./roadSwitches.ts).
 *
 * The day is the one rule the public calculator uses (./perm/calculators/naturalization.ts n400EarliestFiling: INA
 * 334(a), 8 CFR 334.2(b) and the USCIS Policy Manual, each quoted there). 8 CFR 334.2(b), read again on Monday,
 * December 14 2026 through the eCFR's own API (title 8 current to December 10 2026), still says: "An application for
 * naturalization may be filed up to 90 days prior to the completion of the required period of residence".
 *
 * The day counts from "Resident since" on the green card. The person's own entry of it wins. Without it, the green
 * card's day already on the case: USCIS Policy Alert PA-2016-03 (July 27 2016), "A person is generally considered to be
 * an LPR at the time USCIS approves the applicant's adjustment application or at the time the applicant enters and is
 * admitted into the United States with an immigrant visa", and "For certain classifications, however, the effective
 * date of becoming an LPR may be a date that is earlier" (it names a refugee's entry, and an asylee's year before the
 * approval). The approval or the entry is never earlier than the card's own day, so a first day counted from it is
 * never too early; the card's day, once typed, replaces it.
 *
 * On the three-year rule the day also waits for three years married to a citizen, counted from the wedding or the day
 * the spouse became a citizen, whichever came later (the calculator's rule). With either day missing no day is shown:
 * one counted from the residence alone could be too early, and an application filed before its day can be denied.
 *
 * And once filed, 8 CFR 337.9(a) (read the same day): "An applicant for naturalization shall be deemed a citizen of the
 * United States as of the date on which the applicant takes the prescribed oath of allegiance". The road's last step is
 * that day, kept only once it has come (a day after today is refused on save, convex/lib/perm/validators/dates.ts).
 *
 * Pure: the road (convex/lib/road/caseRoadView.ts), the case page and the Monday email read the same rules.
 */
import { WEEK_NOTE_LEAD_DAYS } from "./digestHelpers";
import { n400EarliestFiling, type N400EarlyFilingResult, type NaturalizationPath } from "./perm/calculators/naturalization";
import { dayNumber } from "./time";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A case, read for its naturalization facts: any object, its other fields ignored. */
type N400Facts = object;
const get = (c: N400Facts, field: string): unknown => (c as Record<string, unknown>)[field];
const dayOf = (v: unknown): string | null => (typeof v === "string" && DAY.test(v) ? v : null);

/**
 * The day a green card case's card took effect, as PA-2016-03 says it generally does: its I-485's approval, or for a
 * case at the consulate the day the person entered the United States with the immigrant visa. Null when the case
 * holds neither.
 */
export function greenCardDay(c: N400Facts): string | null {
  return get(c, "greenCardPath") === "consular" ? dayOf(get(c, "usEntryDate")) : dayOf(get(c, "i485ApprovalDate"));
}

/** Where the "Resident since" day came from: the person's own entry from the card, or the green card's day on the case. */
export interface ResidentSince {
  day: string;
  from: "card" | "greenCard";
}

/** The day permanent residence began: the card's "Resident since" when typed, else the green card's day on the case. */
export function residentSinceOf(c: N400Facts): ResidentSince | null {
  const typed = dayOf(get(c, "residentSinceDate"));
  if (typed) return { day: typed, from: "card" };
  const day = greenCardDay(c);
  return day ? { day, from: "greenCard" } : null;
}

/** The N-400 is filed: its receipt or its filing day is saved. */
export function n400Filed(c: N400Facts): boolean {
  const receipt = get(c, "n400ReceiptNumber");
  return (typeof receipt === "string" && receipt.trim() !== "") || !!dayOf(get(c, "n400FilingDate"));
}

export interface N400FirstDay extends N400EarlyFilingResult {
  /** The rule the day is counted under; "five" when the case doesn't say (never earlier than the three-year day). */
  path: NaturalizationPath;
  /** The case didn't say which rule: the day is the five-year rule's. */
  pathAssumed: boolean;
  since: ResidentSince;
}

/**
 * The first day the person can file their N-400 (n400EarliestFiling), or null when it can't be known safely: no
 * "Resident since" day, or the three-year rule without both the wedding and the day the spouse became a citizen.
 */
export function n400FirstDay(c: N400Facts): N400FirstDay | null {
  const since = residentSinceOf(c);
  if (!since) return null;
  const three = get(c, "naturalizationPath") === "three";
  const marriedOn = dayOf(get(c, "n400MarriageDate"));
  const spouseCitizenSince = dayOf(get(c, "n400SpouseCitizenDate"));
  if (three && (!marriedOn || !spouseCitizenSince)) return null;
  try {
    const result = three
      ? n400EarliestFiling({ residentSince: since.day, path: "three", marriedOn: marriedOn!, spouseCitizenSince: spouseCitizenSince! })
      : n400EarliestFiling({ residentSince: since.day, path: "five" });
    return { ...result, path: three ? "three" : "five", pathAssumed: !three && get(c, "naturalizationPath") !== "five", since };
  } catch {
    // A saved day that isn't a real calendar day dates nothing.
    return null;
  }
}

/** The first day to file, beside the road's first step until the N-400 is filed. Never a stage of the road. */
export function n400EligibilityEvents(c: N400Facts): { label: string; date: string }[] {
  const first = n400Filed(c) ? null : n400FirstDay(c);
  return first ? [{ label: "First day to file", date: first.earliest }] : [];
}

/**
 * What an N-400 case's page says under its first step until it's filed, in sentences: the first day to file (or that
 * it has come), what it's counted from, and the rule when the case doesn't say. Empty when no day can be known. `day`
 * writes a date the way the page does.
 */
export function n400EligibilityLines(c: N400Facts, today: string, day: (iso: string) => string): string[] {
  if (n400Filed(c)) return [];
  const first = n400FirstDay(c);
  if (!first) return [];
  const out: string[] = [];
  out.push(first.earliest > today ? `You can file your N-400 from ${day(first.earliest)}.` : `You can file your N-400 now. Your first day was ${day(first.earliest)}.`);
  if (first.setByMarriage && first.marriageComplete) {
    out.push(`That's the day you'll have been married to a U.S. citizen for three years, ${day(first.marriageComplete)}.`);
  } else {
    const years = first.path === "three" ? "three" : "five";
    out.push(`That's 90 days before you reach ${years} years as a permanent resident, on ${day(first.residenceComplete)}.`);
  }
  if (first.since.from === "greenCard") {
    out.push(`Counted from your green card's start on ${day(first.since.day)}. If Resident since on your card says another day, add it and this updates.`);
  }
  if (first.pathAssumed) out.push("That's the five-year rule. If you're married to a U.S. citizen, the three-year rule may let you file sooner.");
  if (first.leapDay) out.push("A February 29 is counted on March 1 in a year without one, so the day is never early.");
  return out;
}

/**
 * What an N-400 road says this week, for the Monday email: the first day to file while it's still ahead and within
 * WEEK_NOTE_LEAD_DAYS, and the N-400 isn't filed. Nothing otherwise. `day` writes a date the way the email does.
 */
export function n400WeekLines(c: N400Facts, today: string, day: (iso: string) => string): string[] {
  if (n400Filed(c) || !DAY.test(today)) return [];
  const first = n400FirstDay(c);
  if (!first) return [];
  const ahead = dayNumber(first.earliest) - dayNumber(today);
  return ahead >= 0 && ahead <= WEEK_NOTE_LEAD_DAYS ? [`You can file your N-400 from ${day(first.earliest)}.`] : [];
}
