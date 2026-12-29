/**
 * Something a visitor made on a public page, on its way into the account they're about to open: kept only in this
 * browser tab's session storage, so it comes through a sign-up, an emailed code or Google, and nothing reaches us until
 * the person presses Save in the app. It's dropped once used or declined, on sign-out (AuthContext), and after
 * CARRY_FOR_MS, so the next person on a shared computer never meets it.
 */

/** Long enough to sign up and find an emailed code. */
export const CARRY_FOR_MS = 2 * 60 * 60_000;

export interface TabCarry<T> {
  /** False when the browser refused it (storage blocked or full). */
  put: (value: T) => boolean;
  /** What was carried, or null; anything malformed or old is dropped. */
  read: () => T | null;
  drop: () => void;
}

/** `clean` returns the value it recognizes in what was stored, or null for anything else. */
export function tabCarry<T>(key: string, clean: (stored: unknown) => T | null): TabCarry<T> {
  const drop = () => {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Storage the browser refuses holds nothing to drop.
    }
  };
  return {
    put: (value) => {
      try {
        sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), value }));
        return true;
      } catch {
        return false;
      }
    },
    read: () => {
      try {
        const raw = sessionStorage.getItem(key);
        if (!raw) return null;
        const { at, value } = JSON.parse(raw) as { at?: unknown; value?: unknown };
        const kept = typeof at === "number" && Date.now() - at <= CARRY_FOR_MS ? clean(value) : null;
        if (kept === null) drop();
        return kept;
      } catch {
        return null;
      }
    },
    drop,
  };
}
