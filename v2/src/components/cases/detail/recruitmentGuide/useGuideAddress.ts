"use client";

import { useSearchParams } from "next/navigation";
import { useCallback } from "react";

/** How many pages of the guide were opened since the case page, kept in the browser's own history entry. */
const DEPTH = "guidePages";

const depthHere = (): number => Number((window.history.state as Record<string, unknown> | null)?.[DEPTH] ?? 0);

function addressWith(guide: string | null, at: string | null): string {
  const url = new URL(window.location.href);
  for (const [name, value] of [["guide", guide], ["at", at]] as const) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  return url.href;
}

/**
 * A guide's place in the page's address (`?guide=recruitment&at=job-order`), so a link, a reload and the browser's Back
 * land on the same page of it. Closing goes back past every page opened since, so Back never opens the guide again.
 */
export function useGuideAddress(guide: string): { at: string | null; open: (at: string) => void; close: () => void } {
  const params = useSearchParams();
  // Next adds its own keys to the entry. An entry that already holds them is taken for one of Next's, and useSearchParams
  // never hears of it, so the current state isn't copied in.
  const open = useCallback((at: string) => window.history.pushState({ [DEPTH]: depthHere() + 1 }, "", addressWith(guide, at)), [guide]);
  const close = useCallback(() => {
    const depth = depthHere();
    if (depth > 0) window.history.go(-depth);
    // Opened from a link: there's no case page behind it to go back to.
    else window.history.replaceState(null, "", addressWith(null, null));
  }, []);
  return { at: params.get("guide") === guide ? (params.get("at") ?? "") : null, open, close };
}
