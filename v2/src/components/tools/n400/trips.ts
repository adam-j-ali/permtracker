/** One row of the trip list as typed, and the words each verdict of n400TripsCheck gets. */
import { n400RefileDay, overlappingTrips, type NaturalizationPath, type Trip, type TripResult } from "@/lib/perm";
import { formatInt } from "@/lib/format";
import { longDate } from "@convex/lib/months";

export interface TripRow extends Trip {
  countries: string;
}

export const emptyRow = (): TripRow => ({ left: "", returned: "", countries: "" });

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A row with both days, the second not before the first. */
export const isComplete = (t: Trip): boolean => DAY.test(t.left) && DAY.test(t.returned) && t.returned >= t.left;

export const isBackwards = (t: Trip): boolean => DAY.test(t.left) && DAY.test(t.returned) && t.returned < t.left;

/** The rows that can be counted, and the sentence saying why none can (two of them share days abroad). */
export function countable(rows: readonly TripRow[]): { done: TripRow[]; clash: string | null } {
  const done = rows.filter(isComplete);
  const pair = overlappingTrips(done);
  if (!pair) return { done, clash: null };
  const [a, b] = pair.map((i) => done[i]!) as [TripRow, TripRow];
  return {
    done,
    clash: `The trips that left on ${longDate(a.left)} and ${longDate(b.left)} overlap. A day abroad can only be in one trip, so fix one of them.`,
  };
}

/** Each verdict's words and status colour: red breaks, yellow waits on evidence, none when the trip changes nothing. */
export const VERDICT: Record<TripResult["verdict"], { words: string; tone: string }> = {
  fine: { words: "Doesn't break your residence", tone: "" },
  presumed: {
    words: "Over 180 days: USCIS presumes a break unless you show you kept your home, job and family here",
    tone: "bg-soft-wait",
  },
  breaks: { words: "A year or more: breaks your residence unless an approved N-470 kept it", tone: "bg-soft-bad" },
  outside: { words: "Before the years USCIS counts", tone: "" },
};

/** How long a trip was, and how much of it counts when it starts before the years USCIS counts or ends after the filing day. */
export function abroadWords(t: TripResult): string {
  const days = `${formatInt(t.daysAbroad)} ${t.daysAbroad === 1 ? "day" : "days"} abroad`;
  return t.inPeriod > 0 && t.inPeriod < t.daysAbroad ? `${days}, ${formatInt(t.inPeriod)} of them in the years USCIS counts.` : `${days}.`;
}

/** The line a trip that broke residence adds: the day filing opens again. */
export function refileWords(path: NaturalizationPath, t: TripResult): string | null {
  return t.verdict === "breaks" ? `You can file again from ${longDate(n400RefileDay(path, t))}, and still explain the trip then.` : null;
}

/** An ISO day as the form prints it, mm/dd/yyyy. */
export const formDay = (iso: string): string => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;

/**
 * The trips the N-400's time-outside-the-US part lists, as its instructions ask: those in the years counted, the most
 * recent first, without day trips (back the day they left).
 */
export function formTrips(rows: readonly TripRow[], periodStart: string, filingOn: string): TripRow[] {
  return rows
    .filter((t) => t.returned > t.left && t.returned >= periodStart && t.left < filingOn)
    .sort((a, b) => (a.left < b.left ? 1 : a.left > b.left ? -1 : 0));
}
