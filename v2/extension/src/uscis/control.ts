/**
 * Turning USCIS account reading on and off in this browser, and the toolbar badge's weekly nudge. The Chrome calls
 * live here; the rules they follow are reading.ts's, tested there.
 *
 * On: the person ticks the consent line and chooses Turn on. Chrome asks them to let the extension read
 * my.uscis.gov (an optional permission, never asked at install); the consent is recorded with its version; the two
 * account-page scripts are registered; a check every six hours wakes the worker for the nudge and a refresh.
 * Off: everything undone, in the other order, and what it saved deleted when they ask.
 */
import { sendJson, type Fetch } from "../client";
import { USCIS_READING_CONSENT_VERSION } from "../../../convex/lib/uscisAccountReads";
import { USCIS_MATCH } from "./flags";
import { OFF, loadState, nudgeDue, saveState, type ReadingState, type Store } from "./reading";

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

/** Must run inside the click on Turn on: Chrome asks for the permission only from a person's own gesture. */
export async function turnOn(deps: ControlDeps, token: string): Promise<{ ok: boolean; message: string }> {
  const granted = await chrome.permissions.request({ origins: [USCIS_MATCH] }).catch(() => false);
  if (!granted) return { ok: false, message: "Chrome didn't let the extension read your USCIS account, so it's still off." };
  const r = await sendJson(deps.fetch, "/api/extension/uscis", "POST", { do: "consent", version: USCIS_READING_CONSENT_VERSION }, { version: deps.version, token });
  if (!r.ok) {
    await chrome.permissions.remove({ origins: [USCIS_MATCH] }).catch(() => false);
    return { ok: false, message: r.message };
  }
  await chrome.scripting.unregisterContentScripts({ ids: SCRIPT_IDS }).catch(() => undefined);
  await chrome.scripting.registerContentScripts(SCRIPTS);
  await chrome.alarms.create(ALARM, { periodInMinutes: 360 });
  const s = await loadState(deps.store);
  await saveState(deps.store, { ...s, on: true });
  return { ok: true, message: "On. Open your USCIS account in this browser, and what it shows is read and saved." };
}

export async function turnOff(deps: ControlDeps, token: string | null, deleteSaved: boolean): Promise<{ ok: boolean; message: string }> {
  const r = token ? await sendJson(deps.fetch, "/api/extension/uscis", "POST", { do: "off", deleteSaved }, { version: deps.version, token }) : null;
  await chrome.scripting.unregisterContentScripts({ ids: SCRIPT_IDS }).catch(() => undefined);
  await chrome.alarms.clear(ALARM).catch(() => false);
  await chrome.permissions.remove({ origins: [USCIS_MATCH] }).catch(() => false);
  const s = await loadState(deps.store);
  await saveState(deps.store, { ...OFF, nudgeOn: s.nudgeOn });
  await clearBadge();
  return r ?? { ok: true, message: "Turned off in this browser." };
}

/** The badge, when the weekly nudge is due; never a system notification. */
export async function updateBadge(s: ReadingState, now: number): Promise<void> {
  if (!nudgeDue(s, now)) return clearBadge();
  await chrome.action.setBadgeBackgroundColor({ color: "#2ECC40" }).catch(() => undefined);
  await chrome.action.setBadgeTextColor({ color: "#000000" }).catch(() => undefined);
  await chrome.action.setBadgeText({ text: "1" }).catch(() => undefined);
  await chrome.action.setTitle({ title: "PERM Tracker: your USCIS account details are over a week old" }).catch(() => undefined);
}

export async function clearBadge(): Promise<void> {
  await chrome.action.setBadgeText({ text: "" }).catch(() => undefined);
  await chrome.action.setTitle({ title: "PERM Tracker" }).catch(() => undefined);
}
