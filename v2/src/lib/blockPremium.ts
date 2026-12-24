import { I140_PREMIUM_BUSINESS_DAYS, premiumDeadline } from "@convex/lib/perm/calculators/premiumClock";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

/**
 * How many of a receipt block's I-140s were likely filed with premium processing. USCIS's status page never says, but a
 * block's cases are received within days of each other, so its approvals pile up as the 15 business days of 8 CFR
 * 106.4(e) run out, and in some blocks again as the 45 of a national interest waiver or an EB-1C do. Measured Dec 24
 * 2026 on four blocks counted in full (IOE09362, 09368, 09374, 09382): the first pile is in all four, the second is
 * clear in two. So the second is named only where the block shows it, and nothing is said where the first isn't plain.
 */
export interface PetitionDays {
  /** The block's I-140s. */
  cases: number;
  /** The ones still waiting, evidence requests among them. */
  open: number;
  /** Decided, with no day in USCIS's own words. */
  undated: number;
  /** [day, approved, denied], in order (scripts/lib_petition_days.py). */
  days: readonly (readonly [string, number, number])[];
}

export interface PremiumWeek {
  /** The week's last day. */
  to: string;
  fast: number;
  late: number;
  other: number;
  /** The sample hasn't seen the whole week yet. */
  partial?: true;
}

export interface BlockPremium {
  cases: number;
  /** Approved by the last of the 15 business days, counted from the block's last receipt day. */
  fast: { by: string; n: number };
  /** The second pile, in the two weeks to the last of the 45 business days; null where the block doesn't show one. */
  late: { by: string; n: number } | null;
  /** Every I-140 that isn't in `fast`: how many, and how many of them are still open. */
  rest: { n: number; open: number };
  weeks: PremiumWeek[];
}

const WINDOW = 14;
/** A pile is at least this many times the approvals of a usual two weeks beside it. */
const CLEAR = 2;
const FAST_MIN = 100;
const LATE_MIN = 50;
/** Past this many days between a block's first and last receipt, the two periods run into each other. */
const SPAN_MAX = 21;
/** How long past a period's end the sample needs to have seen its last decisions. */
const SETTLED = 7;

export function blockPremium(p: PetitionDays | null, received: { from: string; to: string } | undefined, asOf: string): BlockPremium | null {
  if (!p || !received || dayNumber(received.to) - dayNumber(received.from) > SPAN_MAX) return null;
  const approved = p.days.map(([day, n]) => [dayNumber(day), n] as const);
  const between = (from: number, to: number) => approved.reduce((sum, [day, n]) => (day >= from && day <= to ? sum + n : sum), 0);
  const newest = dayNumber(asOf);
  const fastBy = premiumDeadline(received.to, I140_PREMIUM_BUSINESS_DAYS.standard);
  const fastEnd = dayNumber(fastBy);
  // The two weeks after the pile have to be in, or there's nothing to set it against.
  if (newest < fastEnd + WINDOW) return null;
  const fast = between(-Infinity, fastEnd);
  if (fast < FAST_MIN || between(fastEnd - WINDOW + 1, fastEnd) < CLEAR * between(fastEnd + 1, fastEnd + WINDOW)) return null;

  const lateBy = premiumDeadline(received.to, I140_PREMIUM_BUSINESS_DAYS.e13OrNiw);
  const lateEnd = dayNumber(lateBy);
  const lateFrom = lateEnd - WINDOW + 1;
  const lateN = between(lateFrom, lateEnd);
  const usual = (between(fastEnd + 1, lateFrom - 1) / (lateFrom - fastEnd - 1)) * WINDOW;
  const late = newest >= lateEnd + SETTLED && lateN >= LATE_MIN && lateN >= CLEAR * usual ? { by: lateBy, n: lateN } : null;

  // Weeks that end on the first period's last day, so the pile never splits across two columns.
  const weeks = new Map<number, PremiumWeek>();
  const weekEnd = (day: number) => fastEnd + 7 * Math.ceil((day - fastEnd) / 7);
  const first = weekEnd(Math.min(dayNumber(received.to), ...approved.filter(([, n]) => n > 0).map(([day]) => day)));
  for (let to = first; to < newest + 7; to += 7) weeks.set(to, { to: dayFromNumber(to), fast: 0, late: 0, other: 0, ...(to > newest ? { partial: true as const } : {}) });
  for (const [day, n] of approved) {
    const week = weeks.get(weekEnd(day));
    if (week) week[day <= fastEnd ? "fast" : late && day >= lateFrom && day <= lateEnd ? "late" : "other"] += n;
  }
  return { cases: p.cases, fast: { by: fastBy, n: fast }, late, rest: { n: p.cases - fast, open: p.open }, weeks: [...weeks.values()] };
}
