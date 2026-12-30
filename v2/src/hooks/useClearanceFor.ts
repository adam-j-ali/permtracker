"use client";

import { useEffect } from "react";

import { holdClearance } from "@/lib/net/clearance";
import { isCheckedRequest } from "@/lib/net/dataRoutes";
import { whenIdle } from "@/lib/whenIdle";

/**
 * A table, search or chart on the page reads `route`: if it sits behind Cloudflare's browser check, get Turnstile's
 * clearance once the page has settled, and keep it fresh while this stays mounted (src/lib/net/clearance.ts). So the
 * check runs out of sight before the reader sorts, pages or types, and the request doesn't wait for it.
 *
 * Keyed on the route's path alone, so a query that changes with every keystroke doesn't start it over. A route
 * outside the check, or none, does nothing.
 */
export function useClearanceFor(route: string | null | undefined): void {
  const path = (() => {
    if (!route || typeof window === "undefined") return null;
    try {
      const url = new URL(route, window.location.origin);
      return isCheckedRequest(url, window.location.origin) ? url.pathname : null;
    } catch {
      return null;
    }
  })();

  useEffect(() => {
    if (!path) return;
    let release: (() => void) | null = null;
    const cancel = whenIdle(() => {
      release = holdClearance();
    });
    return () => {
      cancel();
      release?.();
    };
  }, [path]);
}

/**
 * For a page whose first screen shows figures behind that check (a case's step figures, the home's): run it beside the
 * account's own reads. Asked for by the first request instead, those figures wait for the whole check.
 */
export function useClearanceNow(): void {
  useEffect(() => holdClearance(), []);
}
