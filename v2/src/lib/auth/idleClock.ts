/**
 * When anyone last did something in this browser, one time for every tab. Each tab works out from it how long is left
 * before the idle sign-out, so no tab can sign out another that's in use, and one that slept reads the truth on waking.
 *
 * Kept in this browser's storage; where storage is refused it lives in this tab alone.
 */

import { IDLE_SIGN_OUT_MINUTES, IDLE_WARNING_LEAD_MINUTES } from "@/lib/auth/session";
import { browserStore, type KeyValueStore } from "@/lib/caseWatchMemory";
import { MS_PER_MINUTE } from "@/lib/time";

export const IDLE_CLOCK_KEY = "perm-tracker-last-activity";
/** Signed out after this long without activity (src/lib/auth/session.ts says why). */
export const IDLE_LIMIT_MS = IDLE_SIGN_OUT_MINUTES * MS_PER_MINUTE;
/** The warning shows for this long before it. */
export const IDLE_WARNING_MS = IDLE_WARNING_LEAD_MINUTES * MS_PER_MINUTE;
/** Activity is written at most this often. */
const WRITE_GAP_MS = 5_000;

let inThisTab = 0;

function lastActive(store: KeyValueStore | null): number {
  try {
    const kept = Number(store?.getItem(IDLE_CLOCK_KEY));
    if (Number.isFinite(kept) && kept > 0) return kept;
  } catch {
    // Storage refused: this tab's own time.
  }
  return inThisTab;
}

/** Starts the clock again: a page of the app opened, "Stay signed in", or a sign-in. */
export function startIdleClock(now: number, store: KeyValueStore | null = browserStore()): void {
  inThisTab = now;
  try {
    store?.setItem(IDLE_CLOCK_KEY, String(now));
  } catch {
    // Kept in this tab.
  }
}

/** How long until the idle sign-out; zero or less once it's due. A clock never started, or one set back, has it all. */
export function idleTimeLeft(now: number, store: KeyValueStore | null = browserStore()): number {
  const last = lastActive(store);
  return last === 0 || last > now ? IDLE_LIMIT_MS : last + IDLE_LIMIT_MS - now;
}

/**
 * Someone did something. It counts for every tab, but never once the time is up: whoever comes to a computer left
 * past it can't bring the session back by moving the mouse.
 */
export function noteActivity(now: number, store: KeyValueStore | null = browserStore()): void {
  const left = idleTimeLeft(now, store);
  if (left > 0 && (left <= IDLE_LIMIT_MS - WRITE_GAP_MS || lastActive(store) > now)) startIdleClock(now, store);
}

/** How long since anyone did something in this browser. */
export const idleFor = (now: number, store: KeyValueStore | null = browserStore()): number => IDLE_LIMIT_MS - idleTimeLeft(now, store);

/** What counts as doing something. Captured, so a scroll inside a table or a dialog counts as well. */
const ACTIVITY = ["pointerdown", "pointermove", "keydown", "scroll", "touchmove", "wheel"] as const;
const LISTEN = { passive: true, capture: true } as const;

/** Calls `did` when someone does something on this page, at most once a second. Returns the way to stop. */
export function onActivity(did: () => void): () => void {
  let last = 0;
  const heard = () => {
    const now = Date.now();
    if (now - last < 1_000 && now >= last) return;
    last = now;
    did();
  };
  for (const kind of ACTIVITY) window.addEventListener(kind, heard, LISTEN);
  return () => {
    for (const kind of ACTIVITY) window.removeEventListener(kind, heard, LISTEN);
  };
}
