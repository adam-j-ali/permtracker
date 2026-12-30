/**
 * Dates worked out in the public deadline calculator, carried into the app
 * when the visitor signs up or signs in to keep them as a case (Oct 19 2026).
 *
 * They travel two ways at once, because either can be lost: in the address
 * (`?calc=`), which survives a browser that blocks site storage, and in
 * localStorage, which survives the sign-up form and the email code. The app
 * reads the address first.
 *
 * Only the dates travel. A case also needs the employer, the job and the
 * person, which the calculator never asks for, so nothing is saved until
 * someone fills those in: the new-case form and the setup wizard's "Create your
 * first case" step arrive with the dates already in place.
 *
 * A NUMBER TRAVELS THE SAME WAY. "Save it to my road" at the end of a lookup
 * (src/components/tools/LookupFollowBox.tsx) carries the number looked up, a
 * PERM case, a wage request or a USCIS receipt, in the address (`?road=`) and
 * in localStorage. Setup's number box starts with it, and an account that
 * already exists finds it on its dashboard beside "Add to my road"
 * (CarriedNumberCard). Nothing is added until the person presses the button.
 */

import { ROAD_FORMS, classifyRoadNumber, type RoadForm } from "@convex/lib/roadNumbers";
import { formatAsOf } from "@/lib/dolFormat";
import { isIsoDate } from "@/lib/dateCoverage";
import { dolCarryHref, readDolCarry, type DolCarried } from "@/lib/dolCarried";

export interface CarriedDates {
  /** The prevailing wage determination date. */
  pwd: string;
  /** The first recruitment step. */
  first?: string;
  /** The last recruitment step; only with a first step on or before it. */
  last?: string;
}

export const CARRIED_PARAM = "calc";
const STORE_KEY = "pt:calculator-case";
/** Fired on window when the carried dates are stored or dropped (useCarriedDates listens). */
export const CARRIED_EVENT = "pt:carried-change";
/** A carried set older than this is a visit long over, not a sign-up in progress. */
export const CARRIED_KEEP_MS = 14 * 24 * 60 * 60 * 1000;

const sane = (d: string | undefined): d is string =>
  d !== undefined && isIsoDate(d) && d >= "1990-01-01" && d <= "2100-12-31";

/** Only what the calculator itself would accept, in a shape that can't contradict itself. */
export function cleanCarried(d: { pwd?: string; first?: string; last?: string }): CarriedDates | null {
  if (!sane(d.pwd)) return null;
  const out: CarriedDates = { pwd: d.pwd };
  if (sane(d.first)) {
    out.first = d.first;
    if (sane(d.last) && d.last >= d.first) out.last = d.last;
  }
  return out;
}

/** `2026-01-15_2026-02-01_2026-03-10`: no character a URL has to escape. */
export function encodeCarried(d: CarriedDates): string {
  return [d.pwd, d.first, d.last].filter(Boolean).join("_");
}

export function decodeCarried(raw: string | null | undefined): CarriedDates | null {
  if (!raw || raw.length > 40) return null;
  const [pwd, first, last, extra] = raw.split("_");
  if (extra !== undefined) return null;
  return cleanCarried({ pwd, first, last });
}

/**
 * Where sign-up or sign-in sends someone who came from the calculator: a new
 * account to the dashboard, where the setup wizard's first case takes the
 * dates; an existing one straight to the new-case form. Someone who came from a
 * lookup's "Save it to my road" goes to the dashboard with the number, for
 * setup's number box or the dashboard's card. Read from the address only, so
 * anything stored on an earlier visit never redirects an ordinary sign-in.
 */
export function afterAuthPath(
  kind: "signup" | "login",
  search: string = typeof window === "undefined" ? "" : window.location.search,
): string {
  const params = new URLSearchParams(search);
  const d = decodeCarried(params.get(CARRIED_PARAM));
  if (d) return carriedHref(kind === "signup" ? "/dashboard" : "/cases/new", d);
  const n = decodeCarriedNumber(params.get(ROAD_PARAM));
  return n ? carriedNumberHref("/dashboard", n) : "/dashboard";
}

/** A path with the dates on it, for the sign-up, sign-in and new-case links. */
export function carriedHref(path: string, d: CarriedDates): string {
  return `${path}?${CARRIED_PARAM}=${encodeCarried(d)}`;
}

function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function rememberCarried(d: CarriedDates, now: number = Date.now()): void {
  try {
    store()?.setItem(STORE_KEY, JSON.stringify({ calc: encodeCarried(d), at: now }));
  } catch {
    // A full or refusing store: the address still carries the dates.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CARRIED_EVENT));
}

/** The address's dates, else the stored ones while they're fresh. */
export function readCarried(search: string = typeof window === "undefined" ? "" : window.location.search, now: number = Date.now()): CarriedDates | null {
  const fromUrl = decodeCarried(new URLSearchParams(search).get(CARRIED_PARAM));
  if (fromUrl) return fromUrl;
  try {
    const raw = store()?.getItem(STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { calc?: unknown; at?: unknown };
    if (typeof parsed.at !== "number" || now - parsed.at > CARRIED_KEEP_MS || now < parsed.at) return null;
    return typeof parsed.calc === "string" ? decodeCarried(parsed.calc) : null;
  } catch {
    return null;
  }
}

/** Once the dates are on a case, or the person said no: drop them from storage and the address. */
export function forgetCarried(): void {
  try {
    store()?.removeItem(STORE_KEY);
  } catch {
    // Nothing stored, or nothing to remove.
  }
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has(CARRIED_PARAM)) {
      url.searchParams.delete(CARRIED_PARAM);
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
  } catch {
    // An address that can't be rewritten keeps its parameter; nothing reads it twice.
  }
  window.dispatchEvent(new Event(CARRIED_EVENT));
}

/** One line naming the dates, for the places that offer to save them. */
export function carriedSummary(d: CarriedDates): string {
  const parts = [`wage determination ${formatAsOf(d.pwd)}`];
  if (d.first && d.last) parts.push(`recruitment ${formatAsOf(d.first)} to ${formatAsOf(d.last)}`);
  else if (d.first) parts.push(`first recruitment step ${formatAsOf(d.first)}`);
  return parts.join(", ");
}

/** For useSyncExternalStore: what's carried changed here (CARRIED_EVENT) or the address moved (popstate). */
export function subscribeCarried(onChange: () => void): () => void {
  window.addEventListener(CARRIED_EVENT, onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener(CARRIED_EVENT, onChange);
    window.removeEventListener("popstate", onChange);
  };
}

/* ------------------------------------------------------------------ */
/* A number from a lookup, for the person's road.                      */
/* ------------------------------------------------------------------ */

export interface CarriedNumber {
  /** As the road stores it: a DOL number normalised, a receipt in capitals with no spaces. */
  number: string;
  /** A receipt's form, when the lookup knew it and it's one of the road's five. */
  form?: RoadForm;
}

export const ROAD_PARAM = "road";
const NUMBER_STORE_KEY = "pt:lookup-number";

/**
 * The road's forms a lookup's number carries with it. Never the I-485J: a case keeps its receipt only while
 * I485J_RECEIPTS_OPEN is on (convex/lib/i485jReceipts.ts), which a lookup can't see, so it isn't carried.
 */
const CARRIED_FORMS: readonly RoadForm[] = ROAD_FORMS.filter((f) => f !== "I-485J");
/** Longer than any number the road takes with its form: `IOE0912345678_I-140` is 19. */
const NUMBER_MAX = 40;

/**
 * Only what the road itself would take (classifyRoadNumber, the road's own rule): a PERM case, a wage request, or a
 * USCIS receipt, with its form when it's one of the road's. An LCA, an H-2 case or anything else carries nothing.
 */
export function cleanCarriedNumber(raw: string | null | undefined, form?: string | null): CarriedNumber | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > NUMBER_MAX) return null;
  const placed = classifyRoadNumber(raw, form ?? null);
  if (placed.kind === "perm" || placed.kind === "pwd" || placed.kind === "needsForm") return { number: placed.value };
  if (placed.kind === "receipt") return { number: placed.value, form: placed.form };
  return null;
}

/**
 * A USCIS receipt for the road, with the form a lookup read for it (our sample's, USCIS's). One of the road's five
 * travels with it; none read, and the road's box asks; a form the road doesn't have (an I-129, an N-400) isn't a step
 * of a green card road, so that receipt carries nothing.
 */
export function carriedReceipt(receipt: string, form: string | null | undefined): CarriedNumber | null {
  const read = form?.trim().toUpperCase() || null;
  if (!read) return cleanCarriedNumber(receipt);
  const known = CARRIED_FORMS.find((f) => f === read);
  return known ? cleanCarriedNumber(receipt, known) : null;
}

/** `G-100-26059-671463`, or a receipt and its form, `IOE0912345678_I-140`: no character a URL has to escape. */
export function encodeCarriedNumber(n: CarriedNumber): string {
  return n.form ? `${n.number}_${n.form}` : n.number;
}

export function decodeCarriedNumber(raw: string | null | undefined): CarriedNumber | null {
  if (!raw || raw.length > NUMBER_MAX) return null;
  const [number, form, extra] = raw.split("_");
  if (extra !== undefined) return null;
  // A form the road doesn't have is dropped, and the road's box asks: the number is still the person's.
  const known = CARRIED_FORMS.find((f) => f === form);
  return cleanCarriedNumber(number, known ?? null);
}

/** A path with the number on it, for the dashboard after sign-up or sign-in. */
export function carriedNumberHref(path: string, n: CarriedNumber): string {
  return `${path}?${ROAD_PARAM}=${encodeCarriedNumber(n)}`;
}

/**
 * "Save it to my road" and "Have an account? Sign in" under a lookup: sign-up on the waiting side, or sign-in, with
 * the number when there is one (a block page carries none). A visitor already signed in sees neither page: the proxy
 * sends them on to the dashboard with the number (afterAuthPath), where "Add to my road" waits.
 */
export function roadAuthHref(path: "/signup" | "/login", n: CarriedNumber | null): string {
  // Sign-in with no number still means the road, never the page the link was on (src/lib/auth/signInFrom.ts).
  const q = new URLSearchParams(path === "/signup" ? { side: "waiting" } : n ? {} : { next: "/dashboard" });
  if (n) q.set(ROAD_PARAM, encodeCarriedNumber(n));
  const query = q.toString();
  return query ? `${path}?${query}` : path;
}

export function rememberCarriedNumber(n: CarriedNumber, now: number = Date.now()): void {
  try {
    store()?.setItem(NUMBER_STORE_KEY, JSON.stringify({ road: encodeCarriedNumber(n), at: now }));
  } catch {
    // A full or refusing store: the address still carries the number.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CARRIED_EVENT));
}

/** The address's number, else the stored one while it's fresh. */
export function readCarriedNumber(
  search: string = typeof window === "undefined" ? "" : window.location.search,
  now: number = Date.now(),
): CarriedNumber | null {
  const fromUrl = decodeCarriedNumber(new URLSearchParams(search).get(ROAD_PARAM));
  if (fromUrl) return fromUrl;
  try {
    const raw = store()?.getItem(NUMBER_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { road?: unknown; at?: unknown };
    if (typeof parsed.at !== "number" || now - parsed.at > CARRIED_KEEP_MS || now < parsed.at) return null;
    return typeof parsed.road === "string" ? decodeCarriedNumber(parsed.road) : null;
  } catch {
    return null;
  }
}

/** Once the number is on the road, or the person said no: drop it from storage and the address. */
export function forgetCarriedNumber(): void {
  try {
    store()?.removeItem(NUMBER_STORE_KEY);
  } catch {
    // Nothing stored, or nothing to remove.
  }
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has(ROAD_PARAM)) {
      url.searchParams.delete(ROAD_PARAM);
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
  } catch {
    // An address that can't be rewritten keeps its parameter; nothing reads it twice.
  }
  window.dispatchEvent(new Event(CARRIED_EVENT));
}

/** What the number is, in a reader's words, from the road's own rule. */
export function carriedNumberNoun(n: CarriedNumber): string {
  const placed = classifyRoadNumber(n.number, n.form ?? null);
  if (placed.kind === "perm") return "PERM case";
  if (placed.kind === "pwd") return "wage request";
  return n.form ? `${n.form} receipt` : "USCIS receipt";
}

/* ------------------------------------------------------------------ */
/* DOL's record from "Add to my cases", until it's saved or dropped.   */
/* ------------------------------------------------------------------ */

const RECORD_STORE_KEY = "pt:carried-record";

/** The record an address carries: in its own query (`?add=`), or in the page it asks to come back to (`?next=`). */
export function recordIn(search: string): DolCarried | null {
  const params = new URLSearchParams(search);
  const direct = readDolCarry(params);
  if (direct) return direct;
  const next = params.get("next");
  const at = next?.indexOf("?") ?? -1;
  return next && at >= 0 ? readDolCarry(new URLSearchParams(next.slice(at))) : null;
}

export function rememberCarriedRecord(record: DolCarried, now: number = Date.now()): void {
  const href = dolCarryHref(record);
  if (!href) return;
  try {
    store()?.setItem(RECORD_STORE_KEY, JSON.stringify({ add: href.slice(href.indexOf("?")), at: now }));
  } catch {
    // A full or refusing store: the address still carries the record.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CARRIED_EVENT));
}

/** The stored record's query while it's fresh, "" otherwise: a string, so it compares equal between reads. */
export function storedRecordQuery(now: number = Date.now()): string {
  try {
    const raw = store()?.getItem(RECORD_STORE_KEY);
    if (!raw) return "";
    const parsed = JSON.parse(raw) as { add?: unknown; at?: unknown };
    if (typeof parsed.at !== "number" || now - parsed.at > CARRIED_KEEP_MS || now < parsed.at) return "";
    return typeof parsed.add === "string" ? parsed.add : "";
  } catch {
    return "";
  }
}

/** Once that number is on a case or the road, or the person said no. With a number, another record is left alone. */
export function forgetCarriedRecord(caseNumber?: string): void {
  if (caseNumber !== undefined && readDolCarry(new URLSearchParams(storedRecordQuery()))?.caseNumber !== caseNumber) return;
  try {
    store()?.removeItem(RECORD_STORE_KEY);
  } catch {
    // Nothing stored, or nothing to remove.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CARRIED_EVENT));
}
