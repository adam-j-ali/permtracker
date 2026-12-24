/**
 * The day a wage determination expires, as the master search lists it and filters by it. The day is worked out from the
 * determination's own by the one rule (calculatePWDExpiration, 20 CFR 656.40(c)); DOL's file lists it a day early, so
 * it's never read from there. A later determination never expires sooner, so a range of expiry days is exactly a range of
 * decision days: the search reads the decision day's own indexes and nothing more is stored.
 *
 * Only a wage DOL issued has one, and only once DOL's own decision day is known: the day our check first saw a request
 * decided can be later than DOL's, which would print a last day that's too late.
 */
import { calculatePWDExpiration } from "@convex/lib/perm/calculators/pwd";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

import { wageIssued } from "@/lib/employerWageRequests";
import type { SearchQuery } from "./query";
import { statusWordsFor } from "./statusWords";

/** DOL's words for a wage request with an issued wage. */
const ISSUED_WORDS = statusWordsFor(["pwd"]).filter(wageIssued);

/** No determination lasts longer than this (July 1 to June 30 is 364 days). */
const LONGEST_DAYS = 400;

const ONLY_WAGES =
  "Only a wage DOL issued on a wage request has an expiry day, so no other case is listed";

export const expiryAsked = (q: Pick<SearchQuery, "expiresFrom" | "expiresTo">): boolean => q.expiresFrom !== null || q.expiresTo !== null;

/** A row's expiry day, or null for any case but a wage request DOL decided on a day it published. */
export function wageExpiresOn(r: { program: string; status: string | null; decided_on: string | null; decided_seen: unknown }): string | null {
  if (r.program !== "pwd" || !r.decided_on || Number(r.decided_seen) === 1 || !wageIssued(r.status)) return null;
  try {
    return calculatePWDExpiration(r.decided_on);
  } catch {
    return null; // a day that isn't one: no expiry can be worked out from it
  }
}

/** The first decision day whose wage expires on `day` or later. */
function firstDecidedFor(day: string): string {
  let lo = dayNumber(day) - LONGEST_DAYS;
  let hi = dayNumber(day);
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (calculatePWDExpiration(dayFromNumber(mid)) >= day) hi = mid;
    else lo = mid + 1;
  }
  return dayFromNumber(lo);
}

/** The decision days whose wages expire from `from` to `to`, either end open. */
export function decidedDaysFor(from: string | null, to: string | null): { from: string | null; to: string | null } {
  return {
    from: from ? firstDecidedFor(from) : null,
    to: to ? dayFromNumber(dayNumber(firstDecidedFor(dayFromNumber(dayNumber(to) + 1))) - 1) : null,
  };
}

const later = (a: string | null, b: string | null) => (a && b ? (a > b ? a : b) : (a ?? b));
const earlier = (a: string | null, b: string | null) => (a && b ? (a < b ? a : b) : (a ?? b));

/**
 * The search its expiry days ask for: wage requests with an issued wage, decided on the days that expire then, within
 * every other filter. One whose other filters leave no such request matches nothing (an empty list of numbers), and
 * says why. A search with no expiry days is given back as it was.
 */
export function byExpiry(q: SearchQuery): { query: SearchQuery; refused: string[] } {
  if (!expiryAsked(q)) return { query: q, refused: [] };
  const statuses = q.statuses.length ? ISSUED_WORDS.filter((w) => q.statuses.includes(w)) : ISSUED_WORDS;
  const asksWages = (q.programs.length === 0 || q.programs.includes("pwd")) && (q.groups.length === 0 || q.groups.includes("approved")) && statuses.length > 0;
  const days = decidedDaysFor(q.expiresFrom, q.expiresTo);
  const decidedFrom = later(q.decidedFrom, days.from);
  const decidedTo = earlier(q.decidedTo, days.to);
  const none = !asksWages || (decidedFrom !== null && decidedTo !== null && decidedFrom > decidedTo);
  if (none) return { query: { ...q, programs: ["pwd"], numbers: [] }, refused: asksWages ? [] : [ONLY_WAGES] };
  return { query: { ...q, programs: ["pwd"], groups: ["approved"], statuses, decidedFrom, decidedTo }, refused: [] };
}
