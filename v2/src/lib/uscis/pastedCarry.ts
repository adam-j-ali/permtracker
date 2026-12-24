/**
 * A pasted account history on its way from the public account reader to the person's own cases: kept only in this
 * browser tab's session storage between the reader's Save to my case and the app's save, and cleared once saved or
 * declined, on sign-out (AuthContext), or after CARRY_FOR_MS, so the next person on a shared computer never meets it.
 * Nothing reaches us until the person presses Save in the app (convex/uscisAccountReads.ts savePaste).
 */
import type { PastedRead } from "./accountReader";

export const PASTED_KEY = "pt.pastedReads";
/**
 * Where the reader sends the person: sign-up, which passes someone already signed in on to their dashboard. The
 * dashboard and the cases page both ask to save what this tab holds.
 */
export const PASTED_SAVE_PATH = "/signup?side=waiting";
export const PASTED_SIGN_IN_PATH = "/login?next=%2Fdashboard";

/** Long enough to sign up and find an emailed code. */
export const CARRY_FOR_MS = 2 * 60 * 60_000;

export function carryPasted(reads: readonly PastedRead[]): boolean {
  try {
    sessionStorage.setItem(PASTED_KEY, JSON.stringify({ at: Date.now(), reads }));
    return true;
  } catch {
    return false;
  }
}

/** What was carried, or none; anything malformed or old is dropped rather than half-read. */
export function carriedPasted(): PastedRead[] {
  try {
    const raw = sessionStorage.getItem(PASTED_KEY);
    if (!raw) return [];
    const { at, reads } = JSON.parse(raw) as { at?: unknown; reads?: unknown };
    if (typeof at !== "number" || Date.now() - at > CARRY_FOR_MS || !Array.isArray(reads)) {
      dropPasted();
      return [];
    }
    return reads.filter(
      (r): r is PastedRead =>
        !!r && typeof r === "object" && typeof (r as PastedRead).receipt === "string" && Array.isArray((r as PastedRead).updates),
    );
  } catch {
    return [];
  }
}

export function dropPasted(): void {
  try {
    sessionStorage.removeItem(PASTED_KEY);
  } catch {
    // Storage the browser refuses holds nothing to drop.
  }
}
