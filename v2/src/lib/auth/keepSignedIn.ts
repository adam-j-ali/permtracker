/**
 * "Keep me signed in on this device", ticked on the sign-in page: the 30 minutes without activity (idleClock.ts) don't
 * sign this browser out. Unticked, and for every other way of signing in, nothing changes.
 *
 * - The choice belongs to one session. The page notes the ask as sign-in starts, and the first page of the app ties it to
 *   the session that came of it, so the next person to sign in here starts with 30 minutes again.
 * - It ends with the session: signing out, a password reset, a locked account, an email changed on another device or
 *   changed back. A change of email made here keeps this session, so it stays.
 * - It never outlasts the sign-in library's own session, 30 days from the sign-in, and it makes that session no longer.
 * - Where storage is refused, the 30 minutes count.
 *
 * Two marks: which session, in this browser's storage, and a cookie with no detail in it that has the proxy
 * (src/proxy.ts) write the session's cookies to last past closing the browser. An iPhone clears a site's storage, and
 * shortens any cookie a page writes, after seven days away, so the proxy writes that cookie again beside the session's
 * own, and it alone still says "kept" when the storage is gone.
 */
import { browserStore, type KeyValueStore } from "@/lib/caseWatchMemory";

/** On in a build made with NEXT_PUBLIC_KEEP_SIGNED_IN=on, once its lines are in the Privacy Policy (sections 5 and 12). */
export const KEEP_SIGNED_IN_OPEN = process.env.NEXT_PUBLIC_KEEP_SIGNED_IN === "on";

/** The library's own limit on a session (DEFAULT_SESSION_TOTAL_DURATION_MS). */
export const KEEP_SECONDS = 30 * 24 * 60 * 60;
export const KEEP_COOKIE = "pt-keep";
export const KEEP_KEY = "pt:keep-signed-in";

type Kept = { asked: number } | { session: string };

function read(store: KeyValueStore | null): Kept | null {
  try {
    const kept = JSON.parse(store?.getItem(KEEP_KEY) ?? "null") as Partial<{ asked: number; session: string }> | null;
    if (typeof kept?.session === "string") return { session: kept.session };
    return typeof kept?.asked === "number" ? { asked: kept.asked } : null;
  } catch {
    return null;
  }
}

const cookieSaysKept = (): boolean => document.cookie.split("; ").includes(`${KEEP_COOKIE}=1`);

function write(kept: Kept | null, store: KeyValueStore | null): boolean {
  let wrote = kept === null;
  try {
    if (kept) store?.setItem(KEEP_KEY, JSON.stringify(kept));
    else store?.removeItem(KEEP_KEY);
    wrote = wrote || store !== null;
  } catch {
    wrote = false;
  }
  // Written over only when it changes: the one our server wrote outlasts anything a page may write.
  if (Boolean(kept && wrote) === cookieSaysKept()) return wrote;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${KEEP_COOKIE}=1; Path=/; SameSite=Lax; Max-Age=${kept && wrote ? KEEP_SECONDS : 0}${secure}`;
  return wrote;
}

/** Sign-in starts: with the box ticked or not. */
export function askToKeep(want: boolean, now: number = Date.now(), store: KeyValueStore | null = browserStore()): void {
  write(want && KEEP_SIGNED_IN_OPEN ? { asked: now } : null, store);
}

/** A sign-in, sign-up or reset page opened: an ask whose sign-in never finished, or a cookie left alone, isn't the next person's. */
export function dropOldAsk(store: KeyValueStore | null = browserStore()): void {
  const kept = read(store);
  if (!kept || "asked" in kept) write(null, store);
}

/** Whether this session is kept; the first time, it takes the ask that led to it. Anything else left here is cleared. */
export function keepsSession(session: string | null, now: number = Date.now(), store: KeyValueStore | null = browserStore()): boolean {
  const kept = read(store);
  const mine =
    KEEP_SIGNED_IN_OPEN && session !== null && (kept === null ? cookieSaysKept() : "session" in kept ? kept.session === session : now >= kept.asked);
  return write(mine ? { session } : null, store) && mine;
}

/** Whether a session was asked to stay on this device, for a page that holds no session of its own. */
export const someoneKept = (store: KeyValueStore | null = browserStore()): boolean => read(store) !== null || cookieSaysKept();

/** The session is over, or may not be kept. */
export const stopKeeping = (store: KeyValueStore | null = browserStore()): void => void write(null, store);
