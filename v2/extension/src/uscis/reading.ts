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
 * - Any answer that isn't the page's JSON (a sign-in redirect, a 401 or 403, a challenge page, an error) means stop:
 *   it waits longer each time (BACKOFF_MIN doubling to BACKOFF_MAX) and never retries past it. The person's own next
 *   visit starts it fresh.
 *
 * THE NUDGE. When the saved details are older than STALE_AFTER, the toolbar's badge says so once a week, and the popup
 * offers one click to open their account; the read then happens on its own. It can be turned off, and it's never a
 * system notification.
 */
import { sendJson, type Fetch } from "../client";
import { cleanReads, readsFrom, type ReadBody } from "./capture";
import { USCIS_ACCOUNT_ORIGIN } from "./flags";

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;
/** The least time between two refreshes the extension makes itself. */
export const REFRESH_EVERY = 4 * HOUR;
/** How long after the person's own visit a session counts as plainly live. */
export const LIVE_WINDOW = 2 * HOUR;
export const BACKOFF_MIN = 4 * HOUR;
export const BACKOFF_MAX = 3 * DAY;
export const STALE_AFTER = 7 * DAY;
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
  nextTryAt: number | null;
  backoff: number;
  nudgeOn: boolean;
  nudgeShownAt: number | null;
}

export const OFF: ReadingState = {
  on: false,
  urls: [],
  lastVisitAt: null,
  lastReadAt: null,
  lastMessage: null,
  nextTryAt: null,
  backoff: 0,
  nudgeOn: true,
  nudgeShownAt: null,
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

/** Send what was read to the person's PERM Tracker account, through the one save path. */
export async function save(deps: Deps, reads: readonly ReadBody[]): Promise<{ ok: boolean; message: string; status: number }> {
  const token = await deps.token();
  if (!token) return { ok: false, message: "Sign in to PERM Tracker in the extension to save what it reads.", status: 401 };
  return sendJson(deps.fetch, "/api/extension/uscis", "POST", { do: "save", reads }, { version: deps.version, token });
}

/** The person's page received case data, read there (uscis-main.ts): check it, save it, remember where it came from. */
export async function onCapture(deps: Deps, url: string, handed: unknown): Promise<ReadingState> {
  const s = await loadState(deps.store);
  if (!s.on) return s;
  const reads = cleanReads(handed);
  if (reads.length === 0) return s;
  const r = await save(deps, reads);
  const now = deps.now();
  const next: ReadingState = {
    ...s,
    urls: rememberUrl(s.urls, url),
    lastVisitAt: now,
    ...(r.ok ? { lastReadAt: now, backoff: 0, nextTryAt: null } : {}),
    // Refused for good (turned off in Settings, or reading closed): it stops here too.
    ...(r.status === 422 ? { on: false } : {}),
    lastMessage: r.message,
  };
  await saveState(deps.store, next);
  return next;
}

export type Trigger = "visit" | "wake";

/** Whether a refresh may run now, and why not when it may not. */
export function mayRefresh(s: ReadingState, now: number, trigger: Trigger): { ok: boolean; why: string } {
  if (!s.on) return { ok: false, why: "off" };
  if (s.urls.length === 0) return { ok: false, why: "no request seen yet" };
  if (s.nextTryAt !== null && now < s.nextTryAt) return { ok: false, why: "waiting after a refusal" };
  if (s.lastReadAt !== null && now - s.lastReadAt < REFRESH_EVERY) return { ok: false, why: "read recently" };
  // A wake counts only while the person's own visit is recent enough that its session is plainly still live.
  if (trigger === "wake" && (s.lastVisitAt === null || now - s.lastVisitAt > LIVE_WINDOW)) return { ok: false, why: "no live session" };
  return { ok: true, why: "" };
}

/** The wait after a refusal: twice the last, between BACKOFF_MIN and BACKOFF_MAX. */
export function nextBackoff(last: number): number {
  return Math.min(BACKOFF_MAX, Math.max(BACKOFF_MIN, last * 2));
}

/** Whether an answer is the page's own JSON, or the sign of a session that's gone or a check in the way. */
export function answerKind(res: { type: string; status: number; headers: { get(name: string): string | null } }): "json" | "stop" {
  if (res.type === "opaqueredirect" || res.status !== 200) return "stop";
  return /json/i.test(res.headers.get("content-type") ?? "") ? "json" : "stop";
}

/**
 * Repeat the person's page's own GET requests once, when `mayRefresh` allows. The first answer that isn't the page's
 * JSON stops the rest and starts the wait; nothing is retried.
 */
export async function refresh(deps: Deps, trigger: Trigger): Promise<ReadingState> {
  const s = await loadState(deps.store);
  const now = deps.now();
  if (!mayRefresh(s, now, trigger).ok) return s;
  const reads: ReadBody[] = [];
  let stopped = false;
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
      stopped = true;
      break;
    }
    try {
      reads.push(...readsFrom(await res.json()));
    } catch {
      stopped = true;
      break;
    }
  }
  if (stopped || reads.length === 0) {
    const backoff = nextBackoff(s.backoff);
    const next = { ...s, backoff, nextTryAt: now + backoff, lastMessage: "Your USCIS account wasn't open. It reads again the next time you open it." };
    await saveState(deps.store, next);
    return next;
  }
  const r = await save(deps, reads);
  const next = { ...s, ...(r.ok ? { lastReadAt: now, backoff: 0, nextTryAt: null } : {}), ...(r.status === 422 ? { on: false } : {}), lastMessage: r.message };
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
  if (now - s.lastReadAt <= STALE_AFTER) return false;
  return s.nudgeShownAt === null || now - s.nudgeShownAt > NUDGE_EVERY;
}
