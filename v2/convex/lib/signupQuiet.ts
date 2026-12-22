/**
 * Whether new accounts have stopped arriving, judged against the pace just before (convex/signupWatch.ts).
 *
 * A broken sign-up is silent: nobody who can't make an account writes in. Email sign-ups were down from Nov 8 to
 * Nov 30 2026 (two widgets' keys) and were found by hand. The probe on the server signs in to an account that exists,
 * so it can't see this either.
 *
 * The pace is the 14 days up to the newest success, so a long outage never becomes the new normal. The alarm goes when
 * QUIET_AFTER accounts would have arrived since: replayed over the 75 days to Dec 22 2026 that raised one alarm, the
 * real outage. At that week's pace it's about 34 hours without an email sign-up, or 14 without one through Google.
 *
 * @module
 */
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Accounts that would have arrived at the usual pace before silence means something broke. */
export const QUIET_AFTER = 8;
/** Days the pace is measured over, and the fewest accounts in them for a pace to exist. */
export const PACE_DAYS = 14;
export const PACE_MIN = 8;

export interface Quiet {
  /** Whole hours since the newest success. */
  hours: number;
  /** Accounts a day before it. */
  perDay: number;
}

/** The silence at `now`, or null when it's within the usual pace (or there is no pace to judge by). */
export function quietAt(successes: readonly number[], now: number): Quiet | null {
  const before = successes.filter((t) => t <= now);
  if (before.length === 0) return null;
  const newest = Math.max(...before);
  const inPace = before.filter((t) => t > newest - PACE_DAYS * DAY_MS).length;
  if (inPace < PACE_MIN) return null;
  const perDay = inPace / PACE_DAYS;
  if (perDay * ((now - newest) / DAY_MS) < QUIET_AFTER) return null;
  return { hours: Math.floor((now - newest) / HOUR_MS), perDay };
}

export type QuietChange = { kind: "quiet"; quiet: Quiet } | { kind: "back"; hours: number };

/**
 * What changed in the hour that ends at the last full hour before `now`: the silence began, or it ended. Read from the
 * accounts alone, so nothing is stored: one hour can answer "quiet" once and "back" once, and no other hour can.
 */
export function quietChange(successes: readonly number[], now: number): QuietChange | null {
  const end = Math.floor(now / HOUR_MS) * HOUR_MS;
  const start = end - HOUR_MS;
  const was = quietAt(successes, start);
  const is = quietAt(successes, end);
  if (is && !was) return { kind: "quiet", quiet: is };
  // Quiet when the hour began, or quiet by the time the first new account ended it.
  const arrived = successes.filter((t) => t > start && t <= end).sort((a, b) => a - b)[0];
  if (arrived === undefined) return null;
  const broke = quietAt(successes.filter((t) => t < arrived), arrived);
  return was && broke ? { kind: "back", hours: broke.hours } : null;
}
