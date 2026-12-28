/**
 * Reading the person's own USCIS account, in the service worker: when it reads, what it sends, when it waits.
 * Written against injected storage, fetch and clock, so every rule is tested without Chrome.
 *
 * WHEN IT READS.
 * - When the person opens their USCIS account themselves: the page's own requests are read as they arrive
 *   (uscis-main.ts), and nothing extra is asked.
 * - Opportunistically, while a session from their own visit is plainly live: when they open any account page, or
 *   within LIVE_WINDOW of their last visit when the browser wakes the extension, it repeats the same GET requests
 *   their page made, no more than once every REFRESH_EVERY. It never signs in, never sends a password or a code, and
 *   never makes a request to hold a session open: a session left idle for hours is long gone by the next try.
 * - While the tab is closed, only when the person ticks that consent line and its switch is on: keepReading.ts asks
 *   every ten minutes, which keeps their session signed in. The rules above are the reading when it's off.
 * - Any answer that isn't the page's JSON (a sign-in redirect, a 401 or 403, a challenge page, an error) means stop:
 *   it waits longer each time (BACKOFF_MIN doubling to BACKOFF_MAX) and never retries past it. The person's own next
 *   visit starts it fresh.
 * - With notice reading built in (flags.ts USCIS_NOTICE_READING), each read of the page's addresses also reads, for each
 *   case the account's own case service named, that case's documents and receipt details, and with USCIS_ESTIMATE_READING
 *   USCIS's own estimate for it (`readCaseAddresses`), with the same request and in the same read, never on its own and
 *   never for a number from anywhere else.
 *
 * THE NUDGE. When the saved details are older than STALE_AFTER, the toolbar's badge says so once a week, and the popup
 * offers one click to open their account; the read then happens on its own. It can be turned off, and it's never a
 * system notification.
 */
import { addressKind, caseAddresses, listedCases, type ListedCase, type PastPage } from "../../../src/lib/uscis/accountAddresses";
import { sendJsonData, type Fetch } from "../client";
import { BUILT, MAX_ITEMS, caseBody, captureBody, cleanItems, type CaptureItem } from "./capture";
import { USCIS_ACCOUNT_ORIGIN } from "./flags";

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;
/** The least time between two refreshes the extension makes itself: a floor the site can raise, never lower. */
export const REFRESH_EVERY = 4 * HOUR;
/** How long after the person's own visit a session counts as plainly live: a ceiling the site can lower, never raise. */
export const LIVE_WINDOW = 2 * HOUR;
export const BACKOFF_MIN = 4 * HOUR;
export const BACKOFF_MAX = 3 * DAY;
export const STALE_AFTER = 7 * DAY;
/** While the tab is closed (keepReading.ts): the least time between two reads of every address the page asked. */
export const FULL_READ_EVERY = HOUR;

/** The reading's timing. The site sends its own (`policy` in a save's answer), held to the limits above. */
export interface Policy {
  refreshEvery: number;
  liveWindow: number;
  backoffMin: number;
  backoffMax: number;
  staleAfter: number;
  /** While the tab is closed: how often every address is read, not just the one that keeps the session signed in. */
  fullReadEvery: number;
  /** False turns reading while the tab is closed off from the site, for everyone, with no new extension. */
  background: boolean;
}
export const DEFAULT_POLICY: Policy = {
  refreshEvery: REFRESH_EVERY,
  liveWindow: LIVE_WINDOW,
  backoffMin: BACKOFF_MIN,
  backoffMax: BACKOFF_MAX,
  staleAfter: STALE_AFTER,
  fullReadEvery: FULL_READ_EVERY,
  background: true,
};

/** The site's timing, held to the extension's own limits: it can make reading gentler, never harder on the account. */
export function policyFrom(v: unknown): Policy {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const hours = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x * HOUR : null);
  const refreshEvery = Math.min(7 * DAY, Math.max(REFRESH_EVERY, hours(o.refreshEveryHours) ?? REFRESH_EVERY));
  const liveWindow = Math.min(LIVE_WINDOW, hours(o.liveWindowHours) ?? LIVE_WINDOW);
  const backoffMin = Math.min(7 * DAY, Math.max(BACKOFF_MIN, hours(o.backoffMinHours) ?? BACKOFF_MIN));
  const backoffMax = Math.min(14 * DAY, Math.max(BACKOFF_MAX, backoffMin, hours(o.backoffMaxHours) ?? BACKOFF_MAX));
  const staleAfter = Math.min(30 * DAY, Math.max(DAY, hours(o.staleAfterHours) ?? STALE_AFTER));
  const fullReadEvery = Math.min(DAY, Math.max(FULL_READ_EVERY, hours(o.fullReadEveryHours) ?? FULL_READ_EVERY));
  return { refreshEvery, liveWindow, backoffMin, backoffMax, staleAfter, fullReadEvery, background: o.background !== false };
}
export const NUDGE_EVERY = 7 * DAY;
/** The most request addresses kept for a refresh. */
export const MAX_URLS = 8;

export const STATE_KEY = "pt-uscis";

export interface ReadingState {
  on: boolean;
  /** The request addresses (path and query) on the account's site whose answers held cases. */
  urls: string[];
  lastVisitAt: number | null;
  lastReadAt: number | null;
  /** What the last save said, for the popup. */
  lastMessage: string | null;
  /** Why the last try didn't work, or null when it did: "sign-in" when USCIS wants them to sign in again. */
  failed: "sign-in" | "other" | null;
  nextTryAt: number | null;
  backoff: number;
  nudgeOn: boolean;
  nudgeShownAt: number | null;
  /** The site's timing from its last answer, already held to the limits; null until it sends one. */
  policy: Policy | null;
  /** Reading while the tab is closed (keepReading.ts): its switch, and the consent line ticked for it. */
  background: boolean;
  backgroundConsentAt: number | null;
  backgroundConsentVersion: string | null;
  /** What the person's USCIS session last answered while the tab was closed; null until a check has run. */
  session: "signed-in" | "signed-out" | null;
  sessionAt: number | null;
  /** When the one notice for the present sign-out went up; cleared when the person signs in again. */
  signedOutNoticeAt: number | null;
  lastFullReadAt: number | null;
  /** A fingerprint of what each address last saved, so an unchanged answer isn't sent again. */
  sent: Record<string, string>;
  lastSentAt: number | null;
}

export const OFF: ReadingState = {
  on: false,
  urls: [],
  lastVisitAt: null,
  lastReadAt: null,
  lastMessage: null,
  failed: null,
  nextTryAt: null,
  backoff: 0,
  nudgeOn: true,
  nudgeShownAt: null,
  policy: null,
  background: false,
  backgroundConsentAt: null,
  backgroundConsentVersion: null,
  session: null,
  sessionAt: null,
  signedOutNoticeAt: null,
  lastFullReadAt: null,
  sent: {},
  lastSentAt: null,
};

export interface Store {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export async function loadState(store: Store): Promise<ReadingState> {
  const got = (await store.get(STATE_KEY).catch((): Record<string, unknown> => ({})))[STATE_KEY];
  return got && typeof got === "object" ? { ...OFF, ...(got as Partial<ReadingState>) } : { ...OFF };
}

export async function saveState(store: Store, s: ReadingState): Promise<void> {
  await store.set({ [STATE_KEY]: s });
}

/**
 * Signing out of PERM Tracker in this browser: everything reading kept here goes (the addresses it read, what it last
 * sent, its consent for reading with the tab closed, even the nudge's setting), so the next account to sign in starts
 * from nothing. The Chrome side is undone with it (control.ts `forgetOnSignOut`).
 */
export async function forgetReading(store: Store): Promise<void> {
  await saveState(store, { ...OFF });
}

export interface Deps {
  store: Store;
  fetch: Fetch;
  token: () => Promise<string | null>;
  version: string;
  now: () => number;
}

/** Remember an address whose answer held cases, newest first. */
export function rememberUrl(urls: readonly string[], url: string): string[] {
  return [url, ...urls.filter((u) => u !== url)].slice(0, MAX_URLS);
}

/**
 * Hand what the page received to the person's PERM Tracker account, through the one save path: the site reads it
 * (which case, which update, a timestamp that moved with no new update) and answers with its timing. The site takes
 * MAX_ITEMS answers a save, so more go in turns; the first refusal stops the rest and is the answer.
 *
 * Each answer goes as its scrubbed body alone (capture.ts). The address it came from, and that address's query, stay
 * here: the refresh needs them, the site doesn't.
 */
export async function save(deps: Deps, items: readonly CaptureItem[]): Promise<{ ok: boolean; message: string; status: number; policy: Policy | null }> {
  const token = await deps.token();
  if (!token) return { ok: false, message: "Sign in to PERM Tracker in the extension to save what it reads.", status: 401, policy: null };
  let last: { ok: boolean; message: string; status: number; policy: Policy | null } = { ok: true, message: "", status: 200, policy: null };
  for (let i = 0; i === 0 || i < items.length; i += MAX_ITEMS) {
    const bodies = items.slice(i, i + MAX_ITEMS).map((item) => ({ body: item.body }));
    const r = await sendJsonData(deps.fetch, "/api/extension/uscis", "POST", { do: "capture", items: bodies }, { version: deps.version, token });
    last = { ok: r.ok, message: r.message, status: r.status, policy: r.data && "policy" in r.data ? policyFrom(r.data.policy) : last.policy };
    if (!r.ok) break;
  }
  return last;
}

/**
 * Read each listed case's documents, receipt details and estimate (src/lib/uscis/accountAddresses.ts) with the person's own
 * session, exactly as the page's own reads: a GET with their cookies, no redirect followed, nothing cached. These
 * addresses never decide whether the person is signed in, since USCIS can refuse one of them alone: a redirect, a 401,
 * 403 or 429, or a page where JSON should be ends this round of them and changes nothing else; an address with nothing
 * for that case (a 204, a 404, an error) is skipped. What answers is scrubbed like every other answer (`captureBody`).
 */
export async function readCaseAddresses(deps: Deps, cases: readonly ListedCase[], read: PastPage = BUILT): Promise<{ items: CaptureItem[]; stopped: boolean }> {
  const items: CaptureItem[] = [];
  for (const path of caseAddresses(cases, read)) {
    let res: Response;
    try {
      res = await deps.fetch(`${USCIS_ACCOUNT_ORIGIN}${path}`, { method: "GET", credentials: "include", redirect: "manual", cache: "no-store" });
    } catch {
      continue;
    }
    if (res.type === "opaqueredirect" || res.status === 401 || res.status === 403 || res.status === 429) return { items, stopped: true };
    if (res.status !== 200) continue;
    if (!/json/i.test(res.headers.get("content-type") ?? "")) return { items, stopped: true };
    try {
      const body = captureBody(path, await res.json(), read);
      if (body !== null) items.push({ url: path, body });
    } catch {
      continue;
    }
  }
  return { items, stopped: false };
}

/** The person's page received case data, kept there (uscis-main.ts): check it, save it, remember where it came from. */
export async function onCapture(deps: Deps, url: string, handed: unknown): Promise<ReadingState> {
  const s = await loadState(deps.store);
  if (!s.on) return s;
  const items = cleanItems([{ url, body: handed }]);
  if (items.length === 0) return s;
  const r = await save(deps, items);
  const now = deps.now();
  const next: ReadingState = {
    ...s,
    // A case's documents and receipt details are read for each listed case, never remembered as one of the page's own.
    urls: addressKind(url) ? s.urls : rememberUrl(s.urls, url),
    lastVisitAt: now,
    ...(r.policy ? { policy: r.policy } : {}),
    ...(r.ok ? { lastReadAt: now, backoff: 0, nextTryAt: null } : {}),
    // Refused for good (turned off in Settings, or reading closed): it stops here too.
    ...(r.status === 422 ? { on: false } : {}),
    failed: r.ok ? null : "other",
    lastMessage: r.message,
  };
  await saveState(deps.store, next);
  return next;
}

export type Trigger = "visit" | "wake";

/** Whether a refresh may run now, and why not when it may not. */
export function mayRefresh(s: ReadingState, now: number, trigger: Trigger): { ok: boolean; why: string } {
  const p = s.policy ?? DEFAULT_POLICY;
  if (!s.on) return { ok: false, why: "off" };
  if (s.urls.length === 0) return { ok: false, why: "no request seen yet" };
  if (s.nextTryAt !== null && now < s.nextTryAt) return { ok: false, why: "waiting after a refusal" };
  if (s.lastReadAt !== null && now - s.lastReadAt < p.refreshEvery) return { ok: false, why: "read recently" };
  // A wake counts only while the person's own visit is recent enough that its session is plainly still live.
  if (trigger === "wake" && (s.lastVisitAt === null || now - s.lastVisitAt > p.liveWindow)) return { ok: false, why: "no live session" };
  return { ok: true, why: "" };
}

/** The wait after a refusal: twice the last, between the policy's least and most. */
export function nextBackoff(last: number, p: Policy = DEFAULT_POLICY): number {
  return Math.min(p.backoffMax, Math.max(p.backoffMin, last * 2));
}

/** Whether an answer is the page's own JSON, or the sign of a session that's gone or a check in the way. */
export function answerKind(res: { type: string; status: number; headers: { get(name: string): string | null } }): "json" | "stop" {
  if (res.type === "opaqueredirect" || res.status !== 200) return "stop";
  return /json/i.test(res.headers.get("content-type") ?? "") ? "json" : "stop";
}

/**
 * Repeat the person's page's own GET requests once, when `mayRefresh` allows. The first answer that isn't the page's
 * JSON stops the rest and starts the wait; nothing is retried. Then, with notice reading built in, each case those
 * answers listed has its documents and receipt details read once (`readCaseAddresses`).
 */
export async function refresh(deps: Deps, trigger: Trigger, read: PastPage = BUILT): Promise<ReadingState> {
  const s = await loadState(deps.store);
  const now = deps.now();
  if (!mayRefresh(s, now, trigger).ok) return s;
  const items: CaptureItem[] = [];
  let stopped = false;
  let failed: ReadingState["failed"] = "other";
  for (const path of s.urls) {
    let res: Response;
    try {
      // The person's own cookies, as their page sends them; a redirect is never followed (it means sign-in).
      res = await deps.fetch(`${USCIS_ACCOUNT_ORIGIN}${path}`, { method: "GET", credentials: "include", redirect: "manual", cache: "no-store" });
    } catch {
      stopped = true;
      break;
    }
    if (answerKind(res) !== "json") {
      // USCIS answering with its sign-in (a redirect, a refusal, a page) rather than a fault of its own.
      if (res.type === "opaqueredirect" || res.status === 401 || res.status === 403 || res.status === 200) failed = "sign-in";
      stopped = true;
      break;
    }
    try {
      const body = caseBody(await res.json());
      if (body !== null) items.push({ url: path, body });
    } catch {
      stopped = true;
      break;
    }
  }
  if (stopped || items.length === 0) {
    const backoff = nextBackoff(s.backoff, s.policy ?? DEFAULT_POLICY);
    const next = { ...s, backoff, nextTryAt: now + backoff, failed };
    await saveState(deps.store, next);
    return next;
  }
  items.push(...(await readCaseAddresses(deps, listedCases(items), read)).items);
  const r = await save(deps, items);
  const next = {
    ...s,
    ...(r.policy ? { policy: r.policy } : {}),
    ...(r.ok ? { lastReadAt: now, backoff: 0, nextTryAt: null } : {}),
    ...(r.status === 422 ? { on: false } : {}),
    failed: r.ok ? null : ("other" as const),
    lastMessage: r.message,
  };
  await saveState(deps.store, next);
  return next;
}

/**
 * The person opened a page on their account: their session is live and the wait starts fresh. The service worker
 * gives the page VISIT_SETTLE to make its own requests first, then calls `refresh(deps, "visit")`, which does nothing
 * when the page's own answers were just read.
 */
export const VISIT_SETTLE = 20_000;

export async function markVisit(deps: Deps): Promise<ReadingState> {
  const s = await loadState(deps.store);
  if (!s.on) return s;
  const next = { ...s, lastVisitAt: deps.now(), backoff: 0, nextTryAt: null };
  await saveState(deps.store, next);
  return next;
}

/** Whether the weekly nudge is due: the details are over a week old, and it hasn't shown in a week. */
export function nudgeDue(s: ReadingState, now: number): boolean {
  if (!s.on || !s.nudgeOn || s.lastReadAt === null) return false;
  if (now - s.lastReadAt <= (s.policy ?? DEFAULT_POLICY).staleAfter) return false;
  return s.nudgeShownAt === null || now - s.nudgeShownAt > NUDGE_EVERY;
}
