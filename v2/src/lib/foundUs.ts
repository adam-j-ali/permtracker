/**
 * The browser's own note of how it first reached the site, kept only where analytics storage may be
 * (src/lib/visitConsent.ts) and sent to the account at sign-up (convex/foundUs.ts). The rules for what it may hold are
 * convex/lib/visit.ts's.
 */
import { cleanVisit, type Visit } from "@convex/lib/visit";
import { easternDay } from "@convex/lib/time";
import { outsideHost, trueReferrer } from "@/lib/cameFrom";

export const FOUND_US_KEY = "pt_found_us";

type Kept = Visit & { lastDay?: string };

/** The page this load landed on, held in memory only: moving around the site doesn't change it. */
const landing =
  typeof window === "undefined"
    ? null
    : { path: window.location.pathname, search: window.location.search, referrer: document.referrer };

function read(): Kept | null {
  try {
    const value = window.localStorage.getItem(FOUND_US_KEY);
    return value ? (JSON.parse(value) as Kept) : null;
  } catch {
    return null;
  }
}

/** Note this visit: the first one is kept as it was, a later day adds to the count. Only for a browser allowed. */
export function noteVisit(today: string = easternDay(), from = landing): void {
  if (!from) return;
  const kept = read();
  if (kept?.lastDay === today) return;
  const params = new URLSearchParams(from.search);
  const next: Kept = kept
    ? { ...kept, visitDays: (kept.visitDays ?? 1) + 1, lastDay: today }
    : {
        ...cleanVisit({
          site: outsideHost(trueReferrer(from.referrer)) ?? undefined,
          page: from.path,
          campaign: params.get("utm_campaign") ?? params.get("utm_source") ?? undefined,
          firstDay: today,
          visitDays: 1,
        }),
        lastDay: today,
      };
  try {
    window.localStorage.setItem(FOUND_US_KEY, JSON.stringify(next));
  } catch {
    // Storage refused: nothing is kept.
  }
}

/** What an account may be told, or null when this browser holds no note. */
export function visitRecord(): Visit | null {
  const kept = read();
  return kept?.firstDay ? cleanVisit(kept) : null;
}

export function forgetVisit(): void {
  try {
    window.localStorage.removeItem(FOUND_US_KEY);
  } catch {
    // Nothing to forget.
  }
}
