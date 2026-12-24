/**
 * Turning the reading of State's visa status page on and off in this browser, saving a read, and asking which case one
 * is for. The Chrome calls live here; page.ts does the reading and the site does the matching and keeping.
 *
 * On: the person ticks the consent line and chooses Turn on; Chrome asks them for State's status site (an optional
 * permission, never asked at install); the consent is recorded; the page script is registered.
 * Off, or signed out: all of it undone, and the read waiting for a case forgotten.
 *
 * A read that fits no saved case waits in `chrome.storage.session`, which Chrome empties when it closes, until the
 * person picks the case in the popup. Every request here goes to permtracker.app; none goes to State.
 */
import { VISA_READING_CONSENT_VERSION } from "../../../convex/lib/visaReadingConsent";
import { isObj, isStr, sendJson, sendJsonData, type Fetch } from "../client";
import { VISA_HOST, VISA_ORIGIN, VISA_PAGES } from "./flags";
import { asVisaRead, type VisaRead } from "./page";

export const VISA_SCRIPT_ID = "pt-visa-page";
export const VISA_PENDING_KEY = "pt-visa-pending";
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
  /** State showed a status we have no name for: the popup offers the person's cases, to pick one by hand. */
  unknown?: boolean;
}

export const UNKNOWN_STATUS_LINE = "State shows a status we don't know yet. Open your case and pick the closest one.";

export async function noteUnknownStatus(store: VisaDeps["store"]): Promise<VisaPending> {
  const note: VisaPending = { message: UNKNOWN_STATUS_LINE, read: null, choose: [], unknown: true };
  await store.set({ [VISA_PENDING_KEY]: note });
  return note;
}

export async function loadPending(store: VisaDeps["store"]): Promise<VisaPending | null> {
  const v = (await store.get(VISA_PENDING_KEY).catch(() => ({}) as Record<string, unknown>))[VISA_PENDING_KEY];
  if (!isObj(v) || !isStr(v.message)) return null;
  return { message: v.message, read: asVisaRead(v.read), choose: choices(v.choose), ...(v.unknown === true ? { unknown: true } : {}) };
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

/** Save one read, to the case picked or the one that holds its number; with no such case, keep it until one is picked. */
export async function saveVisaRead(deps: VisaDeps, token: string, read: VisaRead, caseId?: string): Promise<VisaPending> {
  // Once the person picked the case, the number has nothing left to do and isn't sent again.
  const body = { do: "save", status: read.status, ...(read.kind ? { kind: read.kind } : {}), ...(read.statedOn ? { statedOn: read.statedOn } : {}), ...(read.createdOn ? { createdOn: read.createdOn } : {}), ...(caseId ? { caseId } : read.caseNumber ? { caseNumber: read.caseNumber } : {}) };
  const r = await sendJsonData(deps.fetch, PATH, "POST", body, { version: deps.version, token });
  const choose = r.ok ? choices(r.data?.choose) : [];
  // A failed pick keeps the read and its cases, so the person can try again.
  const before = !r.ok && caseId ? await loadPending(deps.store) : null;
  const next: VisaPending = before ? { ...before, message: r.message } : { message: r.message, read: choose.length > 0 ? read : null, choose };
  await deps.store.set({ [VISA_PENDING_KEY]: next });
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
  return r ?? { ok: true, message: "Turned off in this browser." };
}

export async function visaScriptOn(): Promise<boolean> {
  return (await chrome.scripting.getRegisteredContentScripts({ ids: [VISA_SCRIPT_ID] }).catch(() => [])).length > 0;
}

/** The badge while a read waits for its case. */
export async function visaBadge(pending: VisaPending | null): Promise<void> {
  if (!pending || (pending.choose.length === 0 && !pending.unknown)) return;
  await chrome.action.setBadgeBackgroundColor({ color: "#F5C400" }).catch(() => undefined);
  await chrome.action.setBadgeTextColor({ color: "#000000" }).catch(() => undefined);
  await chrome.action.setBadgeText({ text: "?" }).catch(() => undefined);
  await chrome.action.setTitle({ title: pending.unknown ? "PERM Tracker: pick your visa status by hand" : "PERM Tracker: pick the case your visa status is for" }).catch(() => undefined);
}
