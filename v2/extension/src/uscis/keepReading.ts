/**
 * Reading the person's own USCIS account while its tab is closed, when they choose it. Written against injected
 * storage, fetch, clock and Chrome calls (`KeepOps`), so every rule is tested without Chrome; control.ts makes the
 * Chrome calls and background.ts wires them to the service worker's events.
 *
 * WHEN IT RUNS. Only while all of these hold (`keepActive`): the build carries it (flags.ts USCIS_BACKGROUND_READING),
 * reading is on, the person ticked this feature's own consent line, its switch is on, and the site's timing hasn't
 * turned it off. It never signs in, never sends a password or a code, and never reads or keeps a cookie: the browser
 * attaches the person's own session to the request, as it does for their account page.
 *
 * WHAT EACH CHECK ASKS. A check runs every KEEP_EVERY_MINUTES, half USCIS's own idle limit, so a check that runs late
 * still lands inside it. Most checks ask one of the addresses the person's account page asked (the newest), which is
 * what keeps the session signed in; once per FULL_READ_EVERY (the site can make that rarer) a check asks every one.
 * Each answer runs through the same allowlist as the page's own reads (capture.ts `cleanItems`) and goes to the site
 * through the same save, only when it changed or the last save is SEND_UNCHANGED_EVERY old. With notice reading built
 * in (flags.ts USCIS_NOTICE_READING), a check that asks every address also reads each listed case's documents and
 * receipt details (reading.ts `readCaseAddresses`), never the ten-minute check that keeps the session signed in.
 *
 * SIGNED OUT. A sign-in redirect, a 401 or 403, or a page where JSON should be means USCIS ended the session: the
 * checks stop, the toolbar badge says so, one notification asks the person to sign in again (never a second for the
 * same sign-out), and the site is told so it can show it too. A network error, a 404, a 429 or a 5xx isn't a sign-out:
 * the next check tries again. The person's next signed-in visit to their account starts the checks again on its own.
 */
import { addressKind, caseAddresses, listedCases, type PastPage } from "../../../src/lib/uscis/accountAddresses";
import { BUILT } from "./capture";
import { sendJson } from "../client";
import { cleanItems, type CaptureItem } from "./capture";
import { USCIS_ACCOUNT_ORIGIN, USCIS_BACKGROUND_READING } from "./flags";
import { DEFAULT_POLICY, HOUR, loadState, readCaseAddresses, save, saveState, type Deps, type Policy, type ReadingState, type Store } from "./reading";

export const KEEP_ALARM = "pt-uscis-keep";
/** USCIS's own account page signs a person out after 20 minutes without activity (its idle timer is 1,201,000 ms). */
export const USCIS_IDLE_MINUTES = 20;
/** Half the idle limit: one check that runs late still lands inside it. */
export const KEEP_EVERY_MINUTES = 10;
/** An unchanged answer is sent again after this long, so the site knows the reading is still alive. */
export const SEND_UNCHANGED_EVERY = 6 * HOUR;
export const NOTICE_ID = "pt-uscis-signed-out";

/** The consent's version: a new wording is a new version, and asks again. */
export const KEEP_CONSENT_VERSION = "2026-12-09";
/** The consent line under the switch, unticked until the person ticks it. The number matches KEEP_EVERY_MINUTES. */
export const KEEP_CONSENT_TEXT =
  "Keep reading my USCIS account while its tab is closed. The extension asks USCIS for my cases every 10 minutes, which keeps me signed in. USCIS's terms may not allow that. USCIS could sign me out, ask me to sign in again, or close an account that uses a tool like this.";
export const KEEP_SWITCH_LABEL = "Keep reading while the tab is closed";
export const SIGNED_OUT_TITLE = "Signed out of USCIS";
export const SIGNED_OUT_NOTICE = "Sign in to your USCIS account again so we can keep reading your updates.";
export const SIGNED_OUT_LINE = "Signed out of USCIS. Open your account and sign in, and reading starts again on its own.";

/** The Chrome side of the checks: the alarm, the one notification and the badge. */
export interface KeepOps {
  schedule(): Promise<void>;
  unschedule(): Promise<void>;
  notifySignedOut(): Promise<void>;
  clearNotice(): Promise<void>;
  badge(s: ReadingState): Promise<void>;
}

/** The site's timing over the defaults, so a policy saved by an older version still has every field. */
export function policyOf(s: ReadingState): Policy {
  return { ...DEFAULT_POLICY, ...(s.policy ?? {}) };
}

/** Whether reading while the tab is closed may run at all. */
export function keepActive(s: ReadingState, built: boolean = USCIS_BACKGROUND_READING): boolean {
  return built && s.on && s.background && s.backgroundConsentAt !== null && policyOf(s).background;
}

/** Whether the checks should be scheduled: allowed, and not waiting for the person to sign in again. */
export function shouldSchedule(s: ReadingState, built: boolean = USCIS_BACKGROUND_READING): boolean {
  return keepActive(s, built) && s.session !== "signed-out";
}

/** Whether the checks are waiting for the person to sign in to USCIS again. */
export function needsSignIn(s: ReadingState, built: boolean = USCIS_BACKGROUND_READING): boolean {
  return keepActive(s, built) && s.session === "signed-out";
}

export async function syncSchedule(s: ReadingState, ops: KeepOps, built: boolean = USCIS_BACKGROUND_READING): Promise<void> {
  if (shouldSchedule(s, built)) await ops.schedule();
  else await ops.unschedule();
}

export type SessionAnswer = "json" | "signed-out" | "error";

/**
 * What one answer from the account's site says about the session. USCIS's own account page treats a 401 as an expired
 * session; a sign-in redirect (seen as an opaque redirect, since none is followed), a 403 and a page in place of JSON
 * are read the same way. Anything else that isn't the page's JSON is an error to try again.
 */
export function sessionAnswer(res: { type: string; status: number; headers: { get(name: string): string | null } }): SessionAnswer {
  if (res.type === "opaqueredirect" || res.status === 401 || res.status === 403) return "signed-out";
  if (res.status !== 200) return "error";
  return /json/i.test(res.headers.get("content-type") ?? "") ? "json" : "signed-out";
}

/** A short fingerprint of what an address answered (FNV-1a over its JSON), to tell a changed answer from the last. */
export function fingerprint(body: unknown): string {
  const text = JSON.stringify(body) ?? "";
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Read the newest state, change it, save it: the popup and the service worker both write this state. */
async function update(store: Store, change: (cur: ReadingState) => ReadingState): Promise<ReadingState> {
  const next = change(await loadState(store));
  await saveState(store, next);
  return next;
}

/**
 * Ask the given addresses with the person's own session, as their page does; a redirect is never followed (it means
 * sign-in). Signed out at the first sign of it; otherwise what answered, scrubbed exactly as a page's own read is.
 */
export async function ask(deps: Deps, paths: readonly string[]): Promise<{ session: "signed-in" | "signed-out" | "unknown"; items: CaptureItem[] }> {
  const items: CaptureItem[] = [];
  let answered = false;
  for (const path of paths) {
    let res: Response;
    try {
      res = await deps.fetch(`${USCIS_ACCOUNT_ORIGIN}${path}`, { method: "GET", credentials: "include", redirect: "manual", cache: "no-store" });
    } catch {
      continue;
    }
    const kind = sessionAnswer(res);
    if (kind === "signed-out") return { session: "signed-out", items: [] };
    if (kind === "error") continue;
    answered = true;
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      continue;
    }
    items.push(...cleanItems([{ url: path, body: json }]));
  }
  return { session: answered ? "signed-in" : "unknown", items };
}

/**
 * Tell the site whether reading while the tab is closed is on and whether the person's USCIS session answered signed
 * in, so the site can show it. Best effort: the site's answer changes nothing here.
 */
export async function report(deps: Deps, s: ReadingState): Promise<void> {
  const token = await deps.token();
  if (!token) return;
  await sendJson(
    deps.fetch,
    "/api/extension/uscis",
    "POST",
    { do: "session", background: s.background, signedIn: s.session === null ? null : s.session === "signed-in", consentVersion: s.backgroundConsentVersion },
    { version: deps.version, token },
  );
}

/** One check, when the alarm fires. */
export async function tick(deps: Deps, ops: KeepOps, built: boolean = USCIS_BACKGROUND_READING, read: PastPage = BUILT): Promise<ReadingState> {
  const s = await loadState(deps.store);
  if (!shouldSchedule(s, built)) {
    await ops.unschedule();
    return s;
  }
  // Nothing to ask until the person's own visit showed where their cases are, and USCIS isn't asked while nothing
  // could be saved (this browser signed out of PERM Tracker).
  if (s.urls.length === 0 || !(await deps.token())) return s;
  const now = deps.now();
  const full = s.lastFullReadAt === null || now - s.lastFullReadAt >= policyOf(s).fullReadEvery;
  const got = await ask(deps, full ? s.urls : s.urls.slice(0, 1));
  if (got.session === "signed-out") return signOut(deps, ops);
  if (got.session === "unknown") return update(deps.store, (cur) => ({ ...cur, failed: "other" }));

  // Each listed case's documents, receipt details and estimate, on a check that asks every address only.
  const listed = full ? listedCases(got.items) : [];
  const asked = new Set(caseAddresses(listed, read));
  const more = asked.size > 0 ? (await readCaseAddresses(deps, listed, read)).items : [];
  const items = [...got.items, ...more];
  const due = s.lastSentAt === null || now - s.lastSentAt >= SEND_UNCHANGED_EVERY;
  const fresh = items.filter((i) => due || s.sent[i.url] !== fingerprint(i.body));
  const saved = fresh.length > 0 ? await save(deps, fresh) : null;
  const next = await update(deps.store, (cur) => {
    const sent = saved?.ok ? { ...cur.sent, ...Object.fromEntries(fresh.map((i) => [i.url, fingerprint(i.body)])) } : cur.sent;
    return {
      ...cur,
      session: "signed-in",
      sessionAt: now,
      // A read the site didn't take isn't a good read: the card keeps the day of the last one that was.
      ...(saved && !saved.ok ? { failed: "other" as const } : { lastReadAt: now, failed: null }),
      ...(full ? { lastFullReadAt: now } : {}),
      // Only the addresses still remembered keep a fingerprint, and a case's documents and receipt details only while
      // their case is listed (a check that asked them sets which; one that didn't leaves them be).
      sent: Object.fromEntries(Object.entries(sent).filter(([url]) => cur.urls.includes(url) || (addressKind(url) !== null && (full ? asked.has(url) : true)))),
      ...(saved?.ok ? { lastSentAt: now } : {}),
      ...(saved?.policy ? { policy: saved.policy } : {}),
      // Refused for good (turned off in Settings, or reading closed): it stops here too.
      ...(saved?.status === 422 ? { on: false } : {}),
      lastMessage: saved ? saved.message : cur.lastMessage,
    };
  });
  await syncSchedule(next, ops, built);
  await ops.badge(next);
  if (s.session !== "signed-in") await report(deps, next);
  return next;
}

/** USCIS ended the session: stop, mark the badge, notify once, tell the site. A second sign-out signal does nothing. */
async function signOut(deps: Deps, ops: KeepOps): Promise<ReadingState> {
  let first = false;
  const next = await update(deps.store, (cur) => {
    if (cur.session === "signed-out") return cur;
    first = true;
    const now = deps.now();
    return { ...cur, session: "signed-out", sessionAt: now, signedOutNoticeAt: now };
  });
  await ops.unschedule();
  if (!first) return next;
  await ops.badge(next);
  await ops.notifySignedOut();
  await report(deps, next);
  return next;
}

/**
 * The person's own account page answered signed in (its cases arrived): the checks run again, and the notice and the
 * badge go. Does nothing unless reading while the tab is closed is on.
 */
export async function signedIn(deps: Deps, ops: KeepOps, built: boolean = USCIS_BACKGROUND_READING): Promise<ReadingState> {
  const s = await loadState(deps.store);
  if (!keepActive(s, built)) return s;
  const next = await update(deps.store, (cur) => ({ ...cur, session: "signed-in", sessionAt: deps.now(), signedOutNoticeAt: null }));
  await ops.schedule();
  if (s.session !== "signed-in") {
    await ops.clearNotice();
    await ops.badge(next);
    await report(deps, next);
  }
  return next;
}

/**
 * The person opened a page on their account while the checks wait for a sign-in. Their page may make no request of
 * its own worth reading, so one address is asked; the checks resume if it answers signed in. A sign-in page answers
 * signed out, which changes nothing and notifies nobody again.
 */
export async function probe(deps: Deps, ops: KeepOps, built: boolean = USCIS_BACKGROUND_READING): Promise<ReadingState> {
  const s = await loadState(deps.store);
  if (!needsSignIn(s, built) || s.urls.length === 0) return s;
  const got = await ask(deps, s.urls.slice(0, 1));
  return got.session === "signed-in" ? signedIn(deps, ops, built) : s;
}

async function afterSwitch(deps: Deps, ops: KeepOps, s: ReadingState, built: boolean): Promise<ReadingState> {
  await syncSchedule(s, ops, built);
  await ops.clearNotice();
  await ops.badge(s);
  await report(deps, s);
  return s;
}

/** A fresh start for the checks: the next one finds out whether the session is signed in. */
const FRESH = { session: null, sessionAt: null, signedOutNoticeAt: null } as const;

/**
 * The consent line ticked or unticked. Ticked, the switch goes on with it; unticked, the consent is taken back and the
 * switch goes off.
 */
export async function setConsent(deps: Deps, ops: KeepOps, given: boolean, built: boolean = USCIS_BACKGROUND_READING): Promise<ReadingState> {
  const now = deps.now();
  const next = await update(deps.store, (cur) =>
    given
      ? { ...cur, ...FRESH, background: true, backgroundConsentAt: now, backgroundConsentVersion: KEEP_CONSENT_VERSION }
      : { ...cur, background: false, backgroundConsentAt: null, backgroundConsentVersion: null },
  );
  return afterSwitch(deps, ops, next, built);
}

/** The switch turned on or off. On needs the consent line ticked first; without it nothing changes. */
export async function setSwitch(deps: Deps, ops: KeepOps, on: boolean, built: boolean = USCIS_BACKGROUND_READING): Promise<ReadingState> {
  const s = await loadState(deps.store);
  if (on && s.backgroundConsentAt === null) return s;
  const next = await update(deps.store, (cur) => (on ? { ...cur, ...FRESH, background: true } : { ...cur, background: false }));
  return afterSwitch(deps, ops, next, built);
}

/** The line the popup shows about the session, when reading while the tab is closed is on. */
export function sessionLine(s: ReadingState, label: (ms: number) => string): { text: string; caution: boolean } | null {
  if (!s.background || s.backgroundConsentAt === null) return null;
  if (s.session === "signed-out") return { text: SIGNED_OUT_LINE, caution: true };
  if (s.session === "signed-in" && s.sessionAt !== null) return { text: `Signed in to USCIS at the last check, ${label(s.sessionAt)}.`, caution: false };
  return { text: `Not checked yet. The first check is within ${KEEP_EVERY_MINUTES} minutes.`, caution: false };
}
