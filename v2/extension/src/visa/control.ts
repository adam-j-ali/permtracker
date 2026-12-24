/**
 * Turning the reading of State's visa status page on and off in this browser, saving a read, and asking which case one
 * is for. The Chrome calls live here; page.ts does the reading and the site does the matching and keeping.
 *
 * On: the person ticks the consent line and chooses Turn on; Chrome asks them for State's status site (an optional
 * permission, never asked at install); the consent is recorded; the page script is registered.
 * Off, or signed out: all of it undone, and the read waiting for a case forgotten.
 *
 * A read that fits no saved case waits in `chrome.storage.session`, which Chrome empties when it closes, until the
 * person picks the case in the popup. One that can't be saved (offline, or our site busy) waits there too, tried again
 * once a minute for five minutes; after that the popup says so and offers to try again. Every request here goes to
 * permtracker.app; none goes to State.
 */
import type { VisaPageNote } from "../../../convex/lib/visaLooks";
import { VISA_READING_CONSENT_VERSION } from "../../../convex/lib/visaReadingConsent";
import { isObj, isStr, sendJson, sendJsonData, type Fetch } from "../client";
import { VISA_HOST, VISA_ORIGIN, VISA_PAGES } from "./flags";
import { asVisaRead, type VisaRead } from "./page";

export const VISA_SCRIPT_ID = "pt-visa-page";
export const VISA_PENDING_KEY = "pt-visa-pending";
/** Reads that couldn't be saved, oldest first. */
export const VISA_UNSAVED_KEY = "pt-visa-unsaved";
export const VISA_RETRY_ALARM = "pt-visa-retry";
export const RETRY_TIMES = 5;
/** The most unsaved reads kept; past it the oldest goes. */
const MAX_UNSAVED = 10;
const PATH = "/api/extension/visa";

export interface VisaDeps {
  /** `chrome.storage.session`. */
  store: { get(key: string): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void>; remove(key: string): Promise<void> };
  fetch: Fetch;
  version: string;
}

/** A read waiting for the person to pick its case, or the last save's words. */
export interface VisaPending {
  message: string;
  read: VisaRead | null;
  choose: { id: string; label: string }[];
  /** State showed a result we can't read: the popup offers the person's cases, to pick one by hand. */
  unknown?: boolean;
  /** Earlier looks still waiting for their case (a family's, one after another), each asked about in turn. */
  waiting?: { message: string; read: VisaRead; choose: { id: string; label: string }[] }[];
}

export const UNKNOWN_STATUS_LINE = "State shows a status we don't know yet. Open your case and pick the closest one.";

export const LAYOUT_LINE = "State's page has changed, and we can't read your status on it yet. Open your case and pick the status yourself.";

/** Say it in the popup, and tell PERM Tracker only that it happened, so a status or a page State changed gets put right. */
export async function noteUnreadPage(deps: VisaDeps, token: string | null, what: VisaPageNote): Promise<VisaPending> {
  const note: VisaPending = { message: what === "layout" ? LAYOUT_LINE : UNKNOWN_STATUS_LINE, read: null, choose: [], unknown: true };
  await storePending(deps.store, note);
  if (token) await sendJson(deps.fetch, PATH, "POST", { do: "note", what }, { version: deps.version, token });
  return note;
}

/** The person has seen the note: it goes, and a look still waiting for its case is asked about next. */
export async function dropNote(store: VisaDeps["store"]): Promise<void> {
  const waiting = [...((await loadPending(store))?.waiting ?? [])];
  const next = waiting.pop();
  if (next) await store.set({ [VISA_PENDING_KEY]: { ...next, waiting } });
  else await store.remove(VISA_PENDING_KEY);
}

export interface VisaUnsaved {
  read: VisaRead;
  /** Tries after the first; at RETRY_TIMES it's left for the person. */
  tries: number;
}

export async function loadUnsaved(store: VisaDeps["store"]): Promise<VisaUnsaved[]> {
  const v = (await store.get(VISA_UNSAVED_KEY).catch(() => ({}) as Record<string, unknown>))[VISA_UNSAVED_KEY];
  if (!Array.isArray(v)) return [];
  return v.flatMap((u) => {
    const read = isObj(u) ? asVisaRead(u.read) : null;
    return read && isObj(u) && typeof u.tries === "number" ? [{ read, tries: u.tries }] : [];
  });
}

/** Keep what's still unsaved, and wake in a minute while any of it has tries left. */
async function storeUnsaved(store: VisaDeps["store"], list: VisaUnsaved[]): Promise<void> {
  if (list.length === 0) await store.remove(VISA_UNSAVED_KEY);
  else await store.set({ [VISA_UNSAVED_KEY]: list.slice(-MAX_UNSAVED) });
  if (list.some((u) => u.tries < RETRY_TIMES)) await chrome.alarms.create(VISA_RETRY_ALARM, { delayInMinutes: 1 });
  else await chrome.alarms.clear(VISA_RETRY_ALARM).catch(() => false);
}

/** Our side, or the connection: worth asking again. Anything else is an answer about this read. */
const worthRetrying = (status: number) => status === 0 || status === 429 || status >= 500;
const sameRead = (a: VisaRead, b: VisaRead | null | undefined) => JSON.stringify(a) === JSON.stringify(b);

export async function loadPending(store: VisaDeps["store"]): Promise<VisaPending | null> {
  const v = (await store.get(VISA_PENDING_KEY).catch(() => ({}) as Record<string, unknown>))[VISA_PENDING_KEY];
  if (!isObj(v) || !isStr(v.message)) return null;
  const waiting = (Array.isArray(v.waiting) ? v.waiting : []).flatMap((w) => {
    const read = isObj(w) ? asVisaRead(w.read) : null;
    return read && isObj(w) && isStr(w.message) ? [{ message: w.message, read, choose: choices(w.choose) }] : [];
  });
  return { message: v.message, read: asVisaRead(v.read), choose: choices(v.choose), ...(v.unknown === true ? { unknown: true } : {}), ...(waiting.length > 0 ? { waiting } : {}) };
}

/** Keep the newest answer without dropping a look still waiting for its case; `picked` is the one just answered. */
async function storePending(store: VisaDeps["store"], next: VisaPending, picked = false): Promise<void> {
  const now = await loadPending(store);
  const waiting = [...(now?.waiting ?? [])];
  if (!picked && now?.read && now.choose.length > 0) waiting.push({ message: now.message, read: now.read, choose: now.choose });
  const still = waiting.filter((w) => !sameRead(w.read, next.read)).slice(-MAX_UNSAVED);
  const shown = next.read || next.unknown ? next : (still.pop() ?? next);
  await store.set({ [VISA_PENDING_KEY]: { ...shown, ...(still.length > 0 ? { waiting: still } : {}) } });
}

function choices(v: unknown): VisaPending["choose"] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((c) => (isObj(c) && isStr(c.id) && isStr(c.label) ? [{ id: c.id, label: c.label.slice(0, 160) }] : []));
}

/** A message from State's status page, and only from there: not another site, and not the visa forms beside it. */
export function fromVisaPage(sender: chrome.runtime.MessageSender): boolean {
  try {
    const u = new URL(sender.url ?? "");
    return u.origin === VISA_ORIGIN && u.pathname.toLowerCase().startsWith("/ceacstattracker/");
  } catch {
    return false;
  }
}

const NOT_SAVED: VisaPending = { message: "Your last look isn't saved yet.", read: null, choose: [] };

/** Save one read, to the case picked or the one that holds its number; with no such case, keep it until one is picked. */
export async function saveVisaRead(deps: VisaDeps, token: string, read: VisaRead, caseId?: string): Promise<VisaPending> {
  const r = await post(deps, token, read, caseId);
  if (!r.ok && !caseId && worthRetrying(r.status)) {
    const others = (await loadUnsaved(deps.store)).filter((u) => !sameRead(u.read, read));
    await storeUnsaved(deps.store, [...others, { read, tries: 0 }]);
    return NOT_SAVED;
  }
  return await settle(deps, read, r, caseId);
}

/** Try the unsaved reads again: on the alarm those with tries left, on the person's click (`all`) every one. */
export async function retryUnsaved(deps: VisaDeps, token: string, all = false): Promise<{ last: VisaPending | null; left: VisaUnsaved[] }> {
  const left: VisaUnsaved[] = [];
  let last: VisaPending | null = null;
  for (const u of await loadUnsaved(deps.store)) {
    if (!all && u.tries >= RETRY_TIMES) {
      left.push(u);
      continue;
    }
    const r = await post(deps, token, u.read);
    if (!r.ok && worthRetrying(r.status)) left.push({ read: u.read, tries: Math.min(u.tries + 1, RETRY_TIMES) });
    else last = await settle(deps, u.read, r);
  }
  await storeUnsaved(deps.store, left);
  return { last, left };
}

function post(deps: VisaDeps, token: string, read: VisaRead, caseId?: string) {
  // Once the person picked the case, the number has nothing left to do and isn't sent again.
  const body = { do: "save", status: read.status, ...(read.kind ? { kind: read.kind } : {}), ...(read.statedOn ? { statedOn: read.statedOn } : {}), ...(read.createdOn ? { createdOn: read.createdOn } : {}), ...(caseId ? { caseId } : read.caseNumber ? { caseNumber: read.caseNumber } : {}) };
  return sendJsonData(deps.fetch, PATH, "POST", body, { version: deps.version, token });
}

/** What an answer leaves for the popup: its words, and the read with its cases when one must be picked. */
async function settle(deps: VisaDeps, read: VisaRead, r: Awaited<ReturnType<typeof post>>, caseId?: string): Promise<VisaPending> {
  const choose = r.ok ? choices(r.data?.choose) : [];
  // A failed pick keeps the read and its cases, so the person can try again.
  const before = !r.ok && caseId ? await loadPending(deps.store) : null;
  const next: VisaPending = before ? { ...before, message: r.message } : { message: r.message, read: choose.length > 0 ? read : null, choose };
  // The same look, told of twice, is one look: a save of it answers the one that waited.
  const answered = caseId !== undefined || sameRead(read, (await loadPending(deps.store))?.read);
  await storePending(deps.store, next, answered);
  return next;
}

const unregister = () => chrome.scripting.unregisterContentScripts({ ids: [VISA_SCRIPT_ID] }).catch(() => undefined);
const giveBack = () => chrome.permissions.remove({ origins: [VISA_HOST] }).catch(() => false);

/** Must run inside the click on Turn on: Chrome asks for the permission only from a person's own gesture. */
export async function turnOnVisa(deps: VisaDeps, token: string): Promise<{ ok: boolean; message: string }> {
  const granted = await chrome.permissions.request({ origins: [VISA_HOST] }).catch(() => false);
  if (!granted) return { ok: false, message: "Chrome didn't let the extension read State's status page, so it's still off." };
  const r = await sendJson(deps.fetch, PATH, "POST", { do: "consent", version: VISA_READING_CONSENT_VERSION }, { version: deps.version, token });
  if (!r.ok) {
    await giveBack();
    return { ok: false, message: r.message };
  }
  await unregister();
  await chrome.scripting.registerContentScripts([{ id: VISA_SCRIPT_ID, matches: VISA_PAGES, js: ["visa-page.js"], runAt: "document_idle" }]);
  return { ok: true, message: "On. Check your status on State's page in this browser, and the result is saved to your case." };
}

/** `token` null: this browser's side alone, nothing sent (signed out, or already off on the account). */
export async function turnOffVisa(deps: VisaDeps, token: string | null, deleteSaved: boolean): Promise<{ ok: boolean; message: string }> {
  const r = token ? await sendJson(deps.fetch, PATH, "POST", { do: "off", deleteSaved }, { version: deps.version, token }) : null;
  await unregister();
  await giveBack();
  await deps.store.remove(VISA_PENDING_KEY).catch(() => undefined);
  await storeUnsaved(deps.store, []).catch(() => undefined);
  return r ?? { ok: true, message: "Turned off in this browser." };
}

export async function visaScriptOn(): Promise<boolean> {
  return (await chrome.scripting.getRegisteredContentScripts({ ids: [VISA_SCRIPT_ID] }).catch(() => [])).length > 0;
}

/** The badge while a read waits for its case, or for the person because it couldn't be saved. */
export async function visaBadge(pending: VisaPending | null, unsaved: readonly VisaUnsaved[] = []): Promise<void> {
  if (unsaved.some((u) => u.tries >= RETRY_TIMES)) await mark("!", "your visa status wasn't saved");
  else if (pending?.unknown) await mark("?", "pick your visa status by hand");
  else if (pending && pending.choose.length > 0) await mark("?", "pick the case your visa status is for");
}

/** This browser's sign-in ran out, so a look can't be saved: said on the button, since the popup's card needs an account. */
export const visaSignedOutBadge = () => mark("!", "sign in again, then look at your visa status once more to save it");

async function mark(text: string, title: string): Promise<void> {
  await chrome.action.setBadgeBackgroundColor({ color: "#F5C400" }).catch(() => undefined);
  await chrome.action.setBadgeTextColor({ color: "#000000" }).catch(() => undefined);
  await chrome.action.setBadgeText({ text }).catch(() => undefined);
  await chrome.action.setTitle({ title: `PERM Tracker: ${title}` }).catch(() => undefined);
}
