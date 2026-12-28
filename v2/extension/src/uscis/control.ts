/**
 * Turning USCIS account reading on and off in this browser, reading while the tab is closed, and the toolbar badge.
 * The Chrome calls live here; the rules they follow are reading.ts's and keepReading.ts's, tested there.
 *
 * On: the person ticks the consent line and chooses Turn on. Chrome asks them to let the extension read
 * my.uscis.gov (an optional permission, never asked at install); the consent is recorded with its version; the two
 * account-page scripts are registered; a check every six hours wakes the worker for the nudge and a refresh.
 * Off: everything undone, in the other order, and what it saved deleted when they ask.
 *
 * While the tab is closed (only in a build with USCIS_BACKGROUND_READING): its own consent line and switch, a check
 * every ten minutes (`KEEP_ALARM`), and Chrome's `notifications`, an optional permission asked for in the click that
 * ticks the consent and given back when it's unticked or reading is turned off.
 */
import { sendJson, type Fetch } from "../client";
import { USCIS_READING_CONSENT_VERSION } from "../../../convex/lib/uscisAccountReads";
import { USCIS_ACCOUNT_HOME, USCIS_MATCH } from "./flags";
import {
  KEEP_ALARM,
  KEEP_EVERY_MINUTES,
  NOTICE_ID,
  SIGNED_OUT_NOTICE,
  SIGNED_OUT_TITLE,
  needsSignIn,
  type KeepOps,
} from "./keepReading";
import { VISA_STATUS_READING } from "../visa/flags";
import { loadPending, visaBadge } from "../visa/control";
import { OFF, forgetReading, loadState, nudgeDue, saveState, type ReadingState, type Store } from "./reading";

export const SCRIPT_IDS = ["pt-uscis-main", "pt-uscis-relay"];
export const ALARM = "pt-uscis";

export const SCRIPTS: chrome.scripting.RegisteredContentScript[] = [
  { id: "pt-uscis-main", matches: [USCIS_MATCH], js: ["uscis-main.js"], runAt: "document_start", world: "MAIN" },
  { id: "pt-uscis-relay", matches: [USCIS_MATCH], js: ["uscis-relay.js"], runAt: "document_start" },
];

export interface ControlDeps {
  store: Store;
  fetch: Fetch;
  version: string;
}

/**
 * Chrome's permission prompt can close the popup that asked for it, so the popup only asks; the service worker finishes
 * the job (finishTurnOn), from the popup's message or, if the popup has gone, from Chrome saying the access was given.
 */
export const TURN_ON_MESSAGE = "pt-uscis-turn-on";
export const TURN_ON_PENDING = "pt-uscis-turning-on";
export const REFUSED_LINE = "Chrome didn't let the extension read your USCIS account, so it's still off.";
const ON_LINE = "On. Open your USCIS account in this browser, and what it shows is read and saved.";

/** Must run inside the click on Turn on: Chrome asks for the permission only from a person's own gesture. */
export async function askToTurnOn(): Promise<{ ok: boolean; message: string }> {
  void chrome.storage.session.set({ [TURN_ON_PENDING]: true });
  const granted = await chrome.permissions.request({ origins: [USCIS_MATCH] }).catch(() => false);
  if (!granted) {
    await chrome.storage.session.remove(TURN_ON_PENDING).catch(() => undefined);
    return { ok: false, message: REFUSED_LINE };
  }
  const r = (await chrome.runtime.sendMessage({ type: TURN_ON_MESSAGE }).catch(() => null)) as { ok: boolean; message: string } | null;
  return r ?? { ok: false, message: "That didn't finish. Try again." };
}

/** The service worker's half: records the consent with the site, registers the account-page scripts and the check. Safe to run twice. */
export async function finishTurnOn(deps: ControlDeps, token: string): Promise<{ ok: boolean; message: string }> {
  await chrome.storage.session.remove(TURN_ON_PENDING).catch(() => undefined);
  const s = await loadState(deps.store);
  if (s.on) return { ok: true, message: ON_LINE };
  if (!(await chrome.permissions.contains({ origins: [USCIS_MATCH] }).catch(() => false))) return { ok: false, message: REFUSED_LINE };
  const r = await sendJson(deps.fetch, "/api/extension/uscis", "POST", { do: "consent", version: USCIS_READING_CONSENT_VERSION }, { version: deps.version, token });
  if (!r.ok) {
    await chrome.permissions.remove({ origins: [USCIS_MATCH] }).catch(() => false);
    return { ok: false, message: r.message };
  }
  await chrome.scripting.unregisterContentScripts({ ids: SCRIPT_IDS }).catch(() => undefined);
  await chrome.scripting.registerContentScripts(SCRIPTS);
  await chrome.alarms.create(ALARM, { periodInMinutes: 360 });
  await saveState(deps.store, { ...s, on: true });
  return { ok: true, message: ON_LINE };
}

export async function turnOff(deps: ControlDeps, token: string | null, deleteSaved: boolean): Promise<{ ok: boolean; message: string }> {
  const r = token ? await sendJson(deps.fetch, "/api/extension/uscis", "POST", { do: "off", deleteSaved }, { version: deps.version, token }) : null;
  await chrome.scripting.unregisterContentScripts({ ids: SCRIPT_IDS }).catch(() => undefined);
  await chrome.alarms.clear(ALARM).catch(() => false);
  await chrome.alarms.clear(KEEP_ALARM).catch(() => false);
  await chrome.notifications?.clear(NOTICE_ID).catch(() => false);
  await chrome.permissions.remove({ origins: [USCIS_MATCH] }).catch(() => false);
  await chrome.permissions.remove({ permissions: ["notifications"] }).catch(() => false);
  const s = await loadState(deps.store);
  await saveState(deps.store, { ...OFF, nudgeOn: s.nudgeOn });
  await clearBadge();
  return r ?? { ok: true, message: "Turned off in this browser." };
}

/**
 * Signed out of PERM Tracker in this browser (the popup's Sign out, or the site saying this browser's sign-in is gone):
 * reading stops here as Turn off stops it, nothing sent, and forgets everything it kept, so another account signing in
 * on this browser never receives what this one's USCIS account showed.
 */
export async function forgetOnSignOut(deps: ControlDeps): Promise<void> {
  await turnOff(deps, null, false);
  await forgetReading(deps.store);
}

/** The alarm, the notification and the badge for reading while the tab is closed. */
export function keepOps(): KeepOps {
  return {
    async schedule() {
      // Asked first, so a worker that wakes doesn't push a running check back by a whole period.
      const have = await chrome.alarms.get(KEEP_ALARM).catch(() => undefined);
      if (!have) await chrome.alarms.create(KEEP_ALARM, { periodInMinutes: KEEP_EVERY_MINUTES });
    },
    async unschedule() {
      await chrome.alarms.clear(KEEP_ALARM).catch(() => false);
    },
    async notifySignedOut() {
      // Only with the person's yes to notifications; the badge says it either way.
      await chrome.notifications
        ?.create(NOTICE_ID, {
          type: "basic",
          iconUrl: "icons/icon-128.png",
          title: SIGNED_OUT_TITLE,
          message: SIGNED_OUT_NOTICE,
          buttons: [{ title: "Open my USCIS account" }],
          requireInteraction: true,
        })
        .catch(() => undefined);
    },
    async clearNotice() {
      await chrome.notifications?.clear(NOTICE_ID).catch(() => false);
    },
    badge: (s) => updateBadge(s, Date.now()),
  };
}

/** The notification's button, or the notification itself: the account's own front door, which signs the person in. */
export async function openAccountFromNotice(id: string): Promise<void> {
  if (id !== NOTICE_ID) return;
  await chrome.tabs.create({ url: USCIS_ACCOUNT_HOME }).catch(() => undefined);
  await chrome.notifications?.clear(NOTICE_ID).catch(() => false);
}

export const KEEP_ON_LINE = `On. It reads your USCIS account every ${KEEP_EVERY_MINUTES} minutes while Chrome is open, and tells you if USCIS signs you out.`;
export const KEEP_ON_NO_NOTICE_LINE =
  "On. Chrome won't show a notice if USCIS signs you out, so watch for the mark on the PERM Tracker button instead.";
export const KEEP_OFF_LINE = "Off. Your account is read only when you open it.";

/** What the popup asks the service worker to change (background.ts runs it with setConsent or setSwitch). */
export const KEEP_MESSAGE = "pt-uscis-keep";

/**
 * The consent line ticked or unticked, from the popup. Must be called inside that click, and both calls start before
 * anything is awaited: Chrome asks for notifications only from a person's own gesture, and the change goes to the
 * service worker, which finishes it even when the permission prompt closes the popup.
 */
export async function keepConsent(given: boolean): Promise<string> {
  const asked = given
    ? chrome.permissions.request({ permissions: ["notifications"] }).catch(() => false)
    : chrome.permissions.remove({ permissions: ["notifications"] }).catch(() => false);
  const done = chrome.runtime.sendMessage({ type: KEEP_MESSAGE, consent: given }).catch(() => null);
  const [granted] = await Promise.all([asked, done]);
  if (!given) return KEEP_OFF_LINE;
  return granted ? KEEP_ON_LINE : KEEP_ON_NO_NOTICE_LINE;
}

/** The switch turned on or off, from the popup. */
export async function keepSwitch(on: boolean): Promise<string> {
  await chrome.runtime.sendMessage({ type: KEEP_MESSAGE, on }).catch(() => null);
  if (!on) return KEEP_OFF_LINE;
  const notices = await chrome.permissions.contains({ permissions: ["notifications"] }).catch(() => false);
  return notices ? KEEP_ON_LINE : KEEP_ON_NO_NOTICE_LINE;
}

/**
 * The badge: a mark when USCIS signed the person out and reading while the tab is closed waits for them, else the
 * weekly nudge when it's due, else nothing. Never a notification of its own.
 */
export async function updateBadge(s: ReadingState, now: number): Promise<void> {
  if (needsSignIn(s)) {
    await chrome.action.setBadgeBackgroundColor({ color: "#F5C400" }).catch(() => undefined);
    await chrome.action.setBadgeTextColor({ color: "#000000" }).catch(() => undefined);
    await chrome.action.setBadgeText({ text: "!" }).catch(() => undefined);
    await chrome.action.setTitle({ title: "PERM Tracker: sign in to your USCIS account again to keep reading your updates" }).catch(() => undefined);
    return;
  }
  if (!nudgeDue(s, now)) return clearBadge();
  await chrome.action.setBadgeBackgroundColor({ color: "#2ECC40" }).catch(() => undefined);
  await chrome.action.setBadgeTextColor({ color: "#000000" }).catch(() => undefined);
  await chrome.action.setBadgeText({ text: "1" }).catch(() => undefined);
  await chrome.action.setTitle({ title: "PERM Tracker: your USCIS account details are over a week old" }).catch(() => undefined);
}

export async function clearBadge(): Promise<void> {
  await chrome.action.setBadgeText({ text: "" }).catch(() => undefined);
  await chrome.action.setTitle({ title: "PERM Tracker" }).catch(() => undefined);
  // A visa status still waiting for its case keeps its own mark (visa/control.ts).
  if (VISA_STATUS_READING) await visaBadge(await loadPending(chrome.storage.session));
}
