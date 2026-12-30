/**
 * A signed-in person's own numbers in the public site's lookup boxes: the case numbers, USCIS receipts and bulletin
 * lines on their saved cases (convex/lookupNumbers.ts, read through /api/my-numbers), offered before anything else.
 *
 * PUBLIC PAGES STAY STATIC. Nothing here runs on the server: a page never reads the session, so it stays prerendered.
 * The numbers are asked for in the browser, after the page has loaded.
 *
 * SIGNED OUT, NO REQUEST. The session cookies can't be read by the page's scripts, so the signed-in app leaves a mark
 * in this browser's storage when it has a session (`markSignedIn`, from LoginTracker), and sign-out removes it with
 * the numbers (`forgetSignedIn`, from AuthContext.beginSignOut). Without the mark nothing is asked. A mark left by a
 * session that has since ended costs one answer of "sign in", and goes with it.
 *
 * KEPT IN MEMORY ONLY. The answer lives in this tab for a few minutes so every box on a page and the next page share
 * one request; it's never written to storage.
 *
 * GUARDED. Storage that throws (a private window, blocked site data) reads as no mark: the boxes work as before. A
 * part framed inside another site's page (/embed/) never asks.
 */

import { timeIsUp } from "@/lib/auth/idleClock";
import { browserStore, type KeyValueStore } from "@/lib/caseWatchMemory";

/** Where a page asks for the account's proved address, and posts a follow at it (src/lib/postFollow.ts). */
export const OWN_FOLLOW_PATH = "/api/follow";
/** Where a page asks for the numbers. */
export const OWN_NUMBERS_PATH = "/api/my-numbers";
/** The mark the signed-in app leaves. Holds no detail of the account. */
export const SIGNED_IN_MARK = "pt:signed-in";
/** How long one answer serves the boxes in this tab before it's asked again. */
export const OWN_NUMBERS_FRESH_MS = 5 * 60 * 1000;

export interface OwnNumber {
  number: string;
  label: string;
  /** The case it's on; absent from an answer that didn't name one. */
  caseId?: string;
}

/**
 * Whether a lookup's result tells a signed-in reader the number is already theirs. On while the Privacy Policy's
 * line for the mark names a lookup's result (privacy-own-numbers.test.ts).
 */
export const OWN_RESULTS_OPEN: boolean = true;

/** The bulletin categories and countries a saved case's line can be in (convex/lib/perm/greenCard.ts). */
export type OwnLineCategory = "EB1" | "EB2" | "EB3" | "EW3" | "EB4" | "EB5";
export type OwnLineCountry = "worldwide" | "china" | "india" | "mexico" | "philippines";

export interface OwnLine {
  category: OwnLineCategory;
  country: OwnLineCountry;
  /** YYYY-MM-DD, or null while the case has none. */
  priorityDate: string | null;
  label: string;
}

export interface OwnNumbers {
  cases: OwnNumber[];
  receipts: OwnNumber[];
  lines: OwnLine[];
}

const CATEGORIES = new Set<string>(["EB1", "EB2", "EB3", "EW3", "EB4", "EB5"]);
const COUNTRIES = new Set<string>(["worldwide", "china", "india", "mexico", "philippines"]);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const CASE_ID = /^[A-Za-z0-9_;-]{1,64}$/;
const MAX = 30;

export function markSignedIn(store: KeyValueStore | null = browserStore()): void {
  try {
    store?.setItem(SIGNED_IN_MARK, "1");
  } catch {
    // Storage refused: the boxes offer recent searches alone.
  }
}

/** Whether this browser's reader is signed in, as far as a page with no session can tell. */
export function hasSignedInMark(store: KeyValueStore | null = browserStore()): boolean {
  try {
    return store?.getItem(SIGNED_IN_MARK) === "1" && !timeIsUp(Date.now(), undefined, store);
  } catch {
    return false;
  }
}

/** Sign-out: the mark goes, and so do the numbers held in this tab. */
export function forgetSignedIn(store: KeyValueStore | null = browserStore()): void {
  held = null;
  heldAddress = null;
  try {
    store?.removeItem(SIGNED_IN_MARK);
  } catch {
    // Nothing could be kept, so nothing is left to remove.
  }
}

const isText = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 200;

function numbersOf(list: unknown): OwnNumber[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((n): n is OwnNumber => !!n && isText((n as OwnNumber).number) && typeof (n as OwnNumber).label === "string")
    .slice(0, MAX)
    .map((n) => ({
      number: n.number,
      label: n.label,
      ...(typeof n.caseId === "string" && CASE_ID.test(n.caseId) ? { caseId: n.caseId } : {}),
    }));
}

const plain = (n: string) => n.trim().toUpperCase();

/** The reader's own saved number that a looked-up one is, whichever kind it is, or null. */
export function ownMatch(own: OwnNumbers | null, number: string): OwnNumber | null {
  if (!own) return null;
  const wanted = plain(number);
  return [...own.cases, ...own.receipts].find((n) => plain(n.number) === wanted) ?? null;
}

/** Where a saved number's case opens: its own page, or the list when the answer didn't name it. */
export function ownCaseHref(n: OwnNumber): string {
  return n.caseId ? `/cases/${n.caseId}` : "/cases";
}

/** The route's answer as the boxes use it, past anything malformed; null for anything that isn't one. */
export function parseOwnNumbers(body: unknown): OwnNumbers | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const lines = Array.isArray(b.lines)
    ? b.lines
        .filter(
          (l): l is OwnLine =>
            !!l &&
            CATEGORIES.has((l as OwnLine).category) &&
            COUNTRIES.has((l as OwnLine).country) &&
            ((l as OwnLine).priorityDate === null || ISO_DAY.test(String((l as OwnLine).priorityDate))) &&
            typeof (l as OwnLine).label === "string",
        )
        .slice(0, MAX)
        .map((l) => ({ category: l.category, country: l.country, priorityDate: l.priorityDate, label: l.label }))
    : [];
  return { cases: numbersOf(b.cases), receipts: numbersOf(b.receipts), lines };
}

let held: { at: number; answer: Promise<OwnNumbers | null> } | null = null;

/**
 * The signed-in person's own numbers, or null: signed out (no request at all), a session that has ended (the mark
 * goes), or an answer that couldn't be read (asked again next time).
 */
export function loadOwnNumbers(now: number = Date.now()): Promise<OwnNumbers | null> {
  // A part framed inside another site's page (the embeds) never shows them.
  if (typeof window === "undefined" || window.location.pathname.startsWith("/embed/")) return Promise.resolve(null);
  if (!hasSignedInMark()) return Promise.resolve(null);
  if (held && now - held.at < OWN_NUMBERS_FRESH_MS) return held.answer;
  const answer = fetch(OWN_NUMBERS_PATH, { credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" } })
    .then(async (res) => {
      if (res.status === 401) {
        forgetSignedIn();
        return null;
      }
      if (!res.ok) throw new Error(`my-numbers answered ${res.status}`);
      return parseOwnNumbers(await res.json());
    })
    .catch((error: unknown) => {
      // Never read as "no numbers": asked again on the next focus, and the boxes meanwhile offer what they always did.
      console.warn("[own numbers] couldn't be read:", String(error));
      if (held?.at === now) held = null;
      return null;
    });
  held = { at: now, answer };
  return answer;
}

let heldAddress: { at: number; answer: Promise<string | null> } | null = null;

/**
 * The address a follow can start at once: the signed-in account's own proved one (convex/accountAddress.ts), or null
 * (signed out, never proved, or not answered). Asked and kept like the numbers above, and nothing is asked without the
 * mark. An address that couldn't be read is asked again next time, and the form meanwhile works as it does signed out.
 */
export function loadOwnAddress(now: number = Date.now()): Promise<string | null> {
  if (typeof window === "undefined" || window.location.pathname.startsWith("/embed/")) return Promise.resolve(null);
  if (!hasSignedInMark()) return Promise.resolve(null);
  if (heldAddress && now - heldAddress.at < OWN_NUMBERS_FRESH_MS) return heldAddress.answer;
  const answer = fetch(OWN_FOLLOW_PATH, { credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" } })
    .then(async (res) => {
      if (res.status === 401) {
        forgetSignedIn();
        return null;
      }
      if (!res.ok) throw new Error(`follow address answered ${res.status}`);
      const email = ((await res.json()) as { email?: unknown }).email;
      return typeof email === "string" && email ? email : null;
    })
    .catch((error: unknown) => {
      console.warn("[own address] couldn't be read:", String(error));
      if (heldAddress?.at === now) heldAddress = null;
      return null;
    });
  heldAddress = { at: now, answer };
  return answer;
}
