import { unstable_cache } from "next/cache";

/**
 * A read a page can live without: its failure returns the page's fallback, as `.catch(() => null)` did, and is
 * recorded, which `.catch(() => null)` never was (audit, Nov 4 2026: 287 such reads on the server, a failure in any
 * of them silent, and the degraded page then cached for its whole window). The line goes to the server's journal
 * and, through Sentry's console capture, to Sentry's logs. One line per read per ten minutes per process, so a read
 * failing on every render can't flood either.
 *
 * A page drawn with a fallback is drawn again at the first visit after FALLBACK_LIFE_S. Its own window (a week on an
 * office's page) is for a page that has everything on it: one dropped request at 4:40 AM on Dec 31 2026 left "can't be
 * read right now" on the San Francisco office's page until something else refreshed it.
 *
 *   getPermLine().catch(softFail("getPermLine", null))
 */
const QUIET_MS = 10 * 60_000;
/** Long enough that a database in trouble isn't asked for the same page over and over. */
const FALLBACK_LIFE_S = 120;
const lastLogged = new Map<string, number>();

/**
 * Forgets what has been recorded. For tests: the quiet window lives for the whole process, so without this a test
 * that expects a read's line passes or fails by which test failed that read first, and only a shuffled run shows it.
 */
export function forgetSoftReads(): void {
  lastLogged.clear();
}

/**
 * Next gives a page the shortest life any cached read made while it's drawn asks for, so a read that only names one
 * shortens this page's. A page drawn on every visit, or a call outside a page, is left as it is.
 */
function shortenPageLife(): void {
  const named = unstable_cache(async () => null, ["soft-read"], { revalidate: FALLBACK_LIFE_S });
  named().catch(() => undefined);
}

export function softFail<T>(label: string, fallback: T): (error: unknown) => T {
  return (error: unknown) => {
    try {
      const now = Date.now();
      if (now - (lastLogged.get(label) ?? 0) >= QUIET_MS) {
        if (lastLogged.size > 500) lastLogged.clear();
        lastLogged.set(label, now);
        const why = error instanceof Error ? error.message : String(error);
        console.warn(`[soft-read] ${label} failed, so the page shows its fallback: ${why.slice(0, 300)}`);
      }
      shortenPageLife();
    } catch {
      // Neither recording nor shortening may become a second failure.
    }
    return fallback;
  };
}
