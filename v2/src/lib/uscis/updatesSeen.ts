/**
 * Which of a receipt's account updates are new since the person last looked at them on this device. The browser keeps
 * the days and codes shown last time, under the case and the step, never the receipt number, and nothing is sent.
 * Signing out clears it.
 *
 * On while the Privacy Policy's list of what the browser keeps names it (policy-covers-switches.test.ts).
 */
import type { AccountUpdateLine } from "@convex/lib/uscisAccountUpdates";

export const UPDATES_SEEN_ON: boolean = true;

const PREFIX = "pt:updates-seen:";

export const lineKey = (l: Pick<AccountUpdateLine, "on" | "code" | "silent">): string => `${l.on}|${l.code ?? ""}|${l.silent ? 1 : 0}`;

/** The keys shown last time, or null when this device has never shown the list: a first look marks nothing new. */
export function readSeen(place: string, store: Pick<Storage, "getItem"> | null): ReadonlySet<string> | null {
  try {
    const kept: unknown = JSON.parse(store?.getItem(PREFIX + place) ?? "null");
    return Array.isArray(kept) ? new Set(kept.filter((k): k is string => typeof k === "string")) : null;
  } catch {
    return null;
  }
}

export function keepSeen(place: string, lines: readonly AccountUpdateLine[], store: Pick<Storage, "setItem"> | null): void {
  try {
    store?.setItem(PREFIX + place, JSON.stringify(lines.map(lineKey)));
  } catch {
    // A full or blocked store only means nothing is marked new next time.
  }
}

/** The lines not shown last time. One the person typed in is never news to them. */
export function newLines(lines: readonly AccountUpdateLine[], seen: ReadonlySet<string> | null): ReadonlySet<string> {
  return new Set(seen ? lines.filter((l) => !l.typed).map(lineKey).filter((k) => !seen.has(k)) : []);
}

/** Forget every list on this device, on signing out. */
export function clearSeen(store: Storage | null): void {
  try {
    for (const k of Object.keys(store ?? {})) if (k.startsWith(PREFIX)) store?.removeItem(k);
  } catch {
    // Storage blocked: there's nothing to clear.
  }
}

/** This browser's storage, or null where it's blocked or there's none. */
export function deviceStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
