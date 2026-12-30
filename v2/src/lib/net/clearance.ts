/**
 * Turnstile's clearance for the data routes: when to get it, how long it lasts, and what a request waits for.
 *
 * WHY. Cloudflare's managed-challenge rule guards the data routes the list marks (scripts/data/data_routes.json). A
 * fetch can't answer a challenge page, so a browser has to pass Cloudflare's check first: Turnstile, run on our own
 * page with pre-clearance on, sets Cloudflare's cf_clearance cookie, and every checked route then answers that
 * browser without asking again for the zone's challenge passage (30 minutes). A script faking a browser's headers
 * has no cookie and gets the challenge.
 *
 * WHEN. The piece mounted in the layouts (components/security/DataClearance.tsx) runs the widget; this module says
 * when, and every data request asks it through `dataFetch` (./dataFetch.ts):
 * - a page whose tables or search read data holds clearance (`holdClearance`), which runs the check out of sight soon
 *   after the page opens and again as the passage runs out, so most people never wait;
 * - a checked request with no clearance waits for that run, at most CLEARANCE_WAIT_MS, and then goes anyway;
 * - a request Cloudflare answers with its challenge (`cf-mitigated: challenge`) asks the person (`afterChallenge`):
 *   the piece shows the widget in a small panel, and the request is sent once more if the check passes.
 *
 * NEVER STUCK. A check out of sight never asks the person: when Turnstile wants a click, the run ends and the request
 * goes as it is. A check that can't run (the script blocked, an old browser) ends the same way, so the request is
 * still tried, and a refused one fails with the list's own wording. Every wait settles, and stops at once when its
 * request is called off. A page with no piece mounted (an embed on another site) never waits at all.
 *
 * The clearance's end is kept in this browser's storage, so a reload within the passage doesn't run the check again.
 * It's a reminder only: the cookie is Cloudflare's (HttpOnly, out of the page's reach), and a challenge always wins.
 */

/** The zone's challenge passage: how long Cloudflare honours a clearance. Set in the Cloudflare dashboard. */
export const CLEARANCE_PASSAGE_MS = 30 * 60_000;
/** How long a clearance is remembered here: two minutes short of the passage, so a refresh lands before it ends. */
export const CLEARANCE_KEPT_MS = CLEARANCE_PASSAGE_MS - 2 * 60_000;
/** The longest a checked request waits for the check running out of sight before it goes anyway. */
export const CLEARANCE_WAIT_MS = 5_000;
/**
 * After a person closes the panel, how long a refused request fails without asking again. A page loading its parts one
 * after another reopened the panel the moment it was closed (Dec 20 2026).
 */
export const DISMISSED_QUIET_MS = 2 * 60_000;

const STORE_KEY = "pt:clearance-until";

/**
 * How a run of the check ended. "cleared": Turnstile passed, so the cookie is set. "needs-person": Cloudflare wanted
 * a click from a run out of sight, which never asks. "unavailable": the check couldn't run. "dismissed": the person
 * closed the panel.
 */
export type ClearanceRun = "cleared" | "needs-person" | "unavailable" | "dismissed";

/** What runs the widget: the piece in the layouts. "person" shows the panel; "background" never does. */
export interface ClearanceHost {
  run(mode: "background" | "person"): Promise<ClearanceRun>;
}

let host: ClearanceHost | null = null;
let clearedUntil = 0;
let background: Promise<ClearanceRun> | null = null;
let person: Promise<ClearanceRun> | null = null;
/** Until when a closed panel keeps refused requests from asking again. */
let dismissedUntil = 0;
/** How the last run out of sight ended when it didn't clear: no other runs out of sight until a person passes. */
let quiet: ClearanceRun | null = null;
let holds = 0;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let onVisible: (() => void) | null = null;

function stored(): number {
  try {
    const n = Number(window.localStorage.getItem(STORE_KEY));
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

function store(until: number): void {
  try {
    if (until > 0) window.localStorage.setItem(STORE_KEY, String(until));
    else window.localStorage.removeItem(STORE_KEY);
  } catch {
    // Storage blocked (a private window): the clearance lives in memory for this page only.
  }
}

/** Whether this browser holds a clearance Cloudflare should still honour, as far as this page knows. */
export function hasClearance(now = Date.now()): boolean {
  return Math.max(clearedUntil, typeof window === "undefined" ? 0 : stored()) > now;
}

function stopRefresh(): void {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = null;
  if (onVisible) document.removeEventListener("visibilitychange", onVisible);
  onVisible = null;
}

/** As the passage runs out, run the check again out of sight while something on the page holds clearance. */
function scheduleRefresh(): void {
  stopRefresh();
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    if (holds === 0) return;
    if (document.visibilityState !== "hidden") {
      primeClearance();
      return;
    }
    // A tab in the background waits until it's looked at again: no check runs for a page nobody is reading.
    onVisible = () => {
      if (document.visibilityState === "hidden") return;
      stopRefresh();
      if (holds > 0) primeClearance();
    };
    document.addEventListener("visibilitychange", onVisible);
  }, CLEARANCE_KEPT_MS);
}

function noteCleared(): void {
  clearedUntil = Date.now() + CLEARANCE_KEPT_MS;
  store(clearedUntil);
  quiet = null;
  scheduleRefresh();
}

function forget(): void {
  clearedUntil = 0;
  store(0);
  stopRefresh();
}

/** One run of the widget. A host that throws is a check that couldn't run. */
function runHost(mode: "background" | "person"): Promise<ClearanceRun> {
  const h = host;
  if (!h) return Promise.resolve("unavailable");
  const couldntRun = (error: unknown): ClearanceRun => {
    console.warn("[clearance] the check couldn't run", error);
    return "unavailable";
  };
  try {
    return h.run(mode).catch(couldntRun);
  } catch (error) {
    return Promise.resolve(couldntRun(error));
  }
}

function abortError(): DOMException {
  return new DOMException("The request was called off.", "AbortError");
}

/** `promise`'s answer, or nothing once `ms` pass; rejects the moment `signal` aborts. Always settles. */
function wait<T>(promise: Promise<T>, signal?: AbortSignal | null, ms?: number): Promise<T | undefined> {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise<T | undefined>((resolve, reject) => {
    const timer = ms === undefined ? null : setTimeout(() => done(() => resolve(undefined)), ms);
    const onAbort = () => done(() => reject(abortError()));
    signal?.addEventListener("abort", onAbort);
    function done(settle: () => void) {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      settle();
    }
    promise.then(
      (value) => done(() => resolve(value)),
      () => done(() => resolve(undefined)),
    );
  });
}

/**
 * The piece in the layouts offers to run the widget. Returns the way to withdraw. On a page load React mounts the page
 * before the piece, so a page already holding clearance is served now.
 */
export function registerClearanceHost(h: ClearanceHost): () => void {
  host = h;
  if (holds > 0) primeClearance();
  return () => {
    if (host === h) host = null;
  };
}

/** Run the check out of sight now, unless the browser is cleared, a run is going, or one already wanted a person. */
export function primeClearance(): void {
  if (!host || hasClearance() || background || person || quiet) return;
  const by = host;
  background = runHost("background").then((result) => {
    background = null;
    if (result === "cleared") noteCleared();
    else if (host === by) quiet = result;
    // The piece left mid-run (from the site into the app): that says nothing about the check, so the next one runs it.
    else if (holds > 0) primeClearance();
    return result;
  });
}

/**
 * A table or search that reads data is on the page: get clearance now and keep it fresh while it stays. Returns
 * the release, for when it goes.
 */
export function holdClearance(): () => void {
  holds += 1;
  primeClearance();
  if (hasClearance() && !refreshTimer) {
    // Cleared on an earlier page or before a reload: refresh when this clearance runs out.
    const left = Math.max(clearedUntil, stored()) - Date.now();
    stopRefresh();
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      if (holds > 0) primeClearance();
    }, left);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
  };
}

/** What a checked request waits for before it's sent. Never longer than CLEARANCE_WAIT_MS unless a person is answering. */
export async function beforeCheckedRequest(signal?: AbortSignal | null): Promise<void> {
  if (signal?.aborted) throw abortError();
  if (hasClearance() || !host) return;
  if (person) {
    await wait(person, signal);
    return;
  }
  primeClearance();
  if (background) await wait(background, signal, CLEARANCE_WAIT_MS);
}

/**
 * Cloudflare answered a request with its challenge: ask the person, once for every request refused at the same time.
 * True when the check passed and the request is worth sending again.
 */
export async function afterChallenge(signal?: AbortSignal | null): Promise<boolean> {
  forget();
  if (!host) return false;
  if (!person && Date.now() < dismissedUntil) return false;
  if (!person) {
    person = runHost("person").then((result) => {
      person = null;
      if (result === "cleared") noteCleared();
      if (result === "dismissed") dismissedUntil = Date.now() + DISMISSED_QUIET_MS;
      return result;
    });
  }
  return (await wait(person, signal)) === "cleared";
}

/** For tests: forget everything, and the stored clearance too unless a reload is being imitated. */
export function resetClearanceForTests(opts: { keepStorage?: boolean } = {}): void {
  stopRefresh();
  host = null;
  clearedUntil = 0;
  background = null;
  person = null;
  dismissedUntil = 0;
  quiet = null;
  holds = 0;
  if (!opts.keepStorage && typeof window !== "undefined") store(0);
}
