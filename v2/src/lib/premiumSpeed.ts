/**
 * How long premium I-140s take ('uscis_premium_speed', written nightly by scripts/lib_premium_speed.py): I-140 approvals
 * by business days since USCIS received them, week by week. USCIS never says a case is premium, so speed is what
 * identifies one, and every place that shows this says so.
 */
import { formatInt } from "@/lib/format";
import { casePremium, premiumBusinessDays, premiumDeadline, type CasePremiumFacts } from "@/lib/perm";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { longDate } from "@convex/lib/months";

export interface PremiumSpeedDoc {
  as_of: string;
  /** The Sunday the newest week ends. */
  through: string | null;
  /** The most business days an approval can have taken and still be read as premium. */
  cap: number;
  min_week: number;
  /** [Monday, approvals on business day 0, 1, ... cap], oldest first; a week with too few is left out. */
  weeks: [string, number[]][];
  /** How the cases got their received day: [USCIS's own words, the receipt numbers around them]. */
  dated: [number, number];
  undated: number;
  /** The neighbours' day against USCIS's own, where a case has both: [cases, the same business day, one off]. */
  rule: [number, number, number];
}

/** The page's bars and range are the newest four weeks together. */
const SHOWN_WEEKS = 4;
export const PREMIUM_SPEED_ID = "i140-speed";

const total = (counts: readonly number[]) => counts.reduce((a, b) => a + b, 0);

/** The business day by which `share` of the cases were approved. */
function dayAt(counts: readonly number[], share: number): number {
  const want = share * total(counts);
  let seen = 0;
  for (const [day, n] of counts.entries()) {
    seen += n;
    if (n > 0 && seen >= want) return day;
  }
  return counts.length - 1;
}

export interface PremiumWeek {
  monday: string;
  n: number;
  median: number;
  /** The days the median's 95% range runs between. */
  low: number;
  high: number;
}

function weekOf([monday, counts]: PremiumSpeedDoc["weeks"][number]): PremiumWeek {
  const n = total(counts);
  // The order statistics a 95% range for the median sits between: n/2 give or take 0.98 times the root of n.
  const reach = 0.98 / Math.sqrt(n);
  return { monday, n, median: dayAt(counts, 0.5), low: dayAt(counts, Math.max(0, 0.5 - reach)), high: dayAt(counts, Math.min(1, 0.5 + reach)) };
}

export interface PremiumSpeedView {
  /** The middle half's first and last business day. */
  low: number;
  high: number;
  n: number;
  from: string;
  to: string;
  days: { day: number; n: number; usual: boolean }[];
  weeks: PremiumWeek[];
}

/** What the pages show, or null before there's a week to show. */
export function premiumSpeed(doc: PremiumSpeedDoc | null): PremiumSpeedView | null {
  const weeks = doc?.weeks.slice(-SHOWN_WEEKS) ?? [];
  if (!doc || weeks.length === 0) return null;
  const counts = Array.from({ length: doc.cap + 1 }, (_, day) => total(weeks.map(([, c]) => c[day] ?? 0)));
  const [low, high] = [dayAt(counts, 0.25), dayAt(counts, 0.75)];
  const first = counts.findIndex((n) => n > 0);
  return {
    low,
    high,
    n: total(counts),
    from: weeks[0]![0],
    to: addDaysToISO(weeks.at(-1)![0], 6),
    days: counts.map((n, day) => ({ day, n, usual: day >= low && day <= high })).slice(first),
    weeks: doc.weeks.map(weekOf),
  };
}

export const businessDays = (low: number, high: number) =>
  low === high ? `${high} business ${high === 1 ? "day" : "days"}` : `${low} to ${high} business days`;

/** "Most premium I-140s are approved in 9 to 13 business days": the middle half, which with its two end days is over half. */
export const premiumSpeedTitle = (v: PremiumSpeedView) => `Most premium I-140s are approved in ${businessDays(v.low, v.high)}`;

/** How we know, for under the title. */
export const premiumSpeedHow = (v: PremiumSpeedView) =>
  `USCIS never says which cases are premium. We count the I-140s approved within ${v.days.at(-1)!.day} business days of being received, since regular ones take months.`;

/** The newest week against the one before it; null unless the two are side by side. */
export function premiumSpeedMove(v: PremiumSpeedView): { text: string; dir: "up" | "down" | "level"; tone: "good" | "bad" | "neutral" } | null {
  const now = v.weeks.at(-1)!;
  const before = v.weeks.at(-2);
  if (!before || addDaysToISO(before.monday, 7) !== now.monday) return null;
  // A change only when the two medians' ranges don't meet: a day either way is noise otherwise.
  if (now.low <= before.high && before.low <= now.high) return { text: "About the same as the week before", dir: "level", tone: "neutral" };
  const by = Math.abs(now.median - before.median);
  const faster = now.median < before.median;
  return { text: `${by} business ${by === 1 ? "day" : "days"} ${faster ? "faster" : "slower"} than the week before`, dir: faster ? "down" : "up", tone: faster ? "good" : "bad" };
}

/** The newest week in a sentence. */
export function premiumSpeedWeek(v: PremiumSpeedView): string {
  const w = v.weeks.at(-1)!;
  return `In the week of ${longDate(w.monday)}, half were approved within ${businessDays(w.median, w.median)}.`;
}

/** What the count can't see, and how good its received days are. */
export function premiumSpeedLimits(doc: PremiumSpeedDoc): string[] {
  const [own, near] = doc.dated;
  const [n, same, one] = doc.rule;
  return [
    "This is the 15-business-day kind. National interest waivers and EB-1C petitions have 45 business days, and we can't tell those from regular cases. Petitions that were denied, asked for evidence first, or moved to premium after filing aren't in it either.",
    `The cases are our own sample of USCIS's Case Status page. Across every week we hold, ${formatInt(own)} show the day USCIS received them. The other ${formatInt(near)} take it from the receipt numbers around them.${n > 0 ? ` Checked on ${formatInt(n)} cases that show their own day, that gave the same business day for ${formatInt(same)} and was one day off for ${formatInt(one)}.` : ""}`,
  ];
}

/**
 * The usual days for a saved case with a premium I-140, beside the clock it never changes. Null unless its first
 * 15-day period is running from the filing: the count has no 45-day petitions, none asked for evidence and none moved
 * to premium later. Null too once the usual days have passed.
 */
export function premiumUsualFor(facts: CasePremiumFacts, usual: readonly [number, number] | null | undefined, today: string): string | null {
  const premium = usual ? casePremium(facts, today) : null;
  if (!usual || !premium || premium.kind !== "i140" || premium.from === "answer") return null;
  const received = facts.i140ReceiptDate || facts.i140FilingDate;
  if (facts.i140I907ReceivedDate && received && facts.i140I907ReceivedDate > received) return null;
  const { phase, periodStart, days } = premium.clock;
  if (phase !== "running" || !periodStart || days !== premiumBusinessDays("I-140")) return null;
  const [first, last] = [premiumDeadline(periodStart, usual[0]), premiumDeadline(periodStart, usual[1])];
  if (today > last) return null;
  const when = first === last ? `on ${longDate(last)}` : `between ${longDate(first)} and ${longDate(last)}`;
  return `Most premium I-140s are approved in ${businessDays(usual[0], usual[1])}. For this one, that's ${when}.`;
}
