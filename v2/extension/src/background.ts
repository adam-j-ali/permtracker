/**
 * The service worker: answers the content script's employer lookups, and, once the person turns it on, reads their
 * own USCIS account (uscis/reading.ts), and, once they also tick its consent line, keeps reading it while its tab is
 * closed (uscis/keepReading.ts).
 *
 * The lookup is made here rather than in the page, so the request goes from
 * the extension to permtracker.app with no cookies and nothing from the page
 * but the employer's name.
 *
 * The toolbar button opens the popup (popup.ts), whose "Check this page"
 * reads a posting on any other site, once, using the access Chrome grants for
 * that one click (activeTab); nothing runs on other sites otherwise.
 */
import { SIGN_IN_MESSAGE, savedToken, signInWith } from "./account";
import { createLookup } from "./lookup";
import { pageFor } from "./pageFor";
import { EXTENSION_VERSION } from "./manifest";
import { ALARM, KEEP_MESSAGE, TURN_ON_MESSAGE, TURN_ON_PENDING, finishTurnOn, keepOps, openAccountFromNotice, updateBadge } from "./uscis/control";
import { USCIS_ACCOUNT_ORIGIN, USCIS_BACKGROUND_READING, USCIS_READING_ENABLED } from "./uscis/flags";
import { KEEP_ALARM, keepActive, needsSignIn, probe, setConsent, setSwitch, signedIn, syncSchedule, tick } from "./uscis/keepReading";
import { VISA_READ_MESSAGE, VISA_STATUS_READING } from "./visa/flags";
import { VISA_RETRY_ALARM, fromVisaPage, loadUnsaved, noteUnreadPage, retryUnsaved, saveVisaRead, visaBadge, visaSignedOutBadge } from "./visa/control";
import { asVisaRead, isVisaPageNote } from "./visa/page";
import { VISIT_SETTLE, loadState, markVisit, onCapture, refresh, saveState, type Deps } from "./uscis/reading";

const lookup = createLookup({
  fetch: (input, init) => fetch(input, init),
  store: chrome.storage.session,
  version: EXTENSION_VERSION,
});

const reading: Deps = {
  store: chrome.storage.local,
  fetch: (input, init) => fetch(input, init),
  token: () => savedToken(chrome.storage.local),
  version: EXTENSION_VERSION,
  now: () => Date.now(),
};

const visaDeps = { store: chrome.storage.session, fetch: reading.fetch, version: reading.version };

const keep = keepOps();

/** One item on the right-click menu of selected text: that number's page on the site, in a new tab. */
const MENU_ID = "pt-look-up";
chrome.runtime.onInstalled?.addListener(() => {
  chrome.contextMenus?.create({ id: MENU_ID, title: "Look up this number on PERM Tracker", contexts: ["selection"] });
});
chrome.contextMenus?.onClicked.addListener((info) => {
  if (info.menuItemId === MENU_ID && info.selectionText) void chrome.tabs.create({ url: pageFor(info.selectionText) });
});

/** The reading's state changes here one after another, so a check and a capture never overwrite each other. */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

async function turnOnNow(): Promise<{ ok: boolean; message: string }> {
  const token = await reading.token();
  if (!token) return { ok: false, message: "Sign in to PERM Tracker in the extension first." };
  return serial(() => finishTurnOn({ store: reading.store, fetch: reading.fetch, version: reading.version }, token));
}

/** A message from the person's USCIS account page, and only from there. */
const fromAccount = (sender: chrome.runtime.MessageSender) => (sender.origin ?? new URL(sender.url ?? "about:blank").origin) === USCIS_ACCOUNT_ORIGIN;
/** A message from the extension's own popup: never a tab, so never a content script on a site. */
const fromPopup = (sender: chrome.runtime.MessageSender) => !sender.tab && (sender.url ?? "").startsWith(`chrome-extension://${chrome.runtime.id}/`);

async function wake(): Promise<void> {
  const before = await loadState(reading.store);
  // While the tab is closed the ten-minute checks do the reading; this six-hourly wake keeps the badge and the schedule.
  const s = keepActive(before) ? before : await refresh(reading, "wake");
  if (USCIS_BACKGROUND_READING) await syncSchedule(s, keep);
  await updateBadge(s, reading.now());
}

/** After the person's own visit has settled: a refresh, or, while the checks wait for a sign-in, one ask to resume. */
async function afterVisit(): Promise<void> {
  const s = await loadState(reading.store);
  if (needsSignIn(s)) {
    await updateBadge(await probe(reading, keep), reading.now());
    return;
  }
  if (!keepActive(s)) await refresh(reading, "visit");
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const m = message as { type?: unknown; name?: unknown; url?: unknown; body?: unknown } | null;
  if (m?.type === "pt-lookup" && typeof m.name === "string" && m.name.length <= 200) {
    void lookup(m.name).then(sendResponse);
    return true;
  }
  if (m?.type === SIGN_IN_MESSAGE && fromPopup(sender)) {
    void signInWith((url) => chrome.identity.launchWebAuthFlow({ url, interactive: true }), chrome.storage.local, chrome.runtime.id, chrome.storage.session).then(sendResponse);
    return true;
  }
  if (VISA_STATUS_READING && m?.type === VISA_READ_MESSAGE && fromVisaPage(sender)) {
    const raw = (message as { read?: unknown }).read;
    if (isVisaPageNote(raw)) {
      void serial(async () => visaBadge(await noteUnreadPage(visaDeps, await reading.token(), raw)));
      return;
    }
    const read = asVisaRead(raw);
    if (!read) return;
    void serial(async () => {
      const token = await reading.token();
      if (!token) await visaSignedOutBadge();
      else await visaBadge(await saveVisaRead(visaDeps, token, read), await loadUnsaved(visaDeps.store));
    });
    return;
  }
  if (!USCIS_READING_ENABLED) return;
  if (m?.type === TURN_ON_MESSAGE && fromPopup(sender)) {
    void turnOnNow().then(sendResponse);
    return true;
  }
  if (m?.type === "pt-uscis-capture" && typeof m.url === "string" && fromAccount(sender)) {
    const url = m.url;
    void serial(async () => {
      const s = await onCapture(reading, url, m.body);
      // Cases arrived from the person's own page, so their session is signed in: the checks resume if they waited.
      await updateBadge(s.on ? await signedIn(reading, keep) : s, reading.now());
    });
    return;
  }
  if (m?.type === "pt-uscis-visit" && fromAccount(sender)) {
    // Their page asks for its own data first; a refresh follows only if that didn't bring the cases.
    void serial(() => markVisit(reading)).then(() => setTimeout(() => void serial(afterVisit), VISIT_SETTLE));
    return;
  }
  if (USCIS_BACKGROUND_READING && m?.type === KEEP_MESSAGE && fromPopup(sender)) {
    // The popup's consent line or switch, finished here so a popup that closes mid-change can't leave it half done.
    const k = message as { consent?: unknown; on?: unknown };
    void serial(() =>
      typeof k.consent === "boolean" ? setConsent(reading, keep, k.consent) : typeof k.on === "boolean" ? setSwitch(reading, keep, k.on) : loadState(reading.store),
    ).then((s) => sendResponse({ background: s.background }));
    return true;
  }
  if (m?.type === "pt-uscis-nudge-seen") {
    void serial(async () => {
      const s = { ...(await loadState(reading.store)), nudgeShownAt: reading.now() };
      await saveState(reading.store, s);
      await updateBadge(s, reading.now());
    });
  }
});

if (VISA_STATUS_READING) {
  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name !== VISA_RETRY_ALARM) return;
    void serial(async () => {
      const token = await reading.token();
      if (!token) return;
      const { last, left } = await retryUnsaved(visaDeps, token);
      await visaBadge(last, left);
    });
  });
}

if (USCIS_READING_ENABLED) {
  // Chrome's prompt closed the popup before it could ask for the rest: the access arriving says to finish.
  chrome.permissions?.onAdded?.addListener(() => {
    void chrome.storage.session.get(TURN_ON_PENDING).then((got) => (got[TURN_ON_PENDING] ? turnOnNow() : undefined));
  });
  chrome.runtime.onStartup.addListener(() => void serial(wake));
  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === ALARM) void serial(wake);
    if (USCIS_BACKGROUND_READING && a.name === KEEP_ALARM) void serial(() => tick(reading, keep));
  });
}

if (USCIS_READING_ENABLED && USCIS_BACKGROUND_READING) {
  // Each time the worker starts: Chrome can drop an alarm on a restart or an update, so the schedule is put right.
  void serial(async () => {
    const s = await loadState(reading.store);
    await syncSchedule(s, keep);
    await updateBadge(s, reading.now());
  });
  chrome.notifications?.onClicked.addListener((id) => void openAccountFromNotice(id));
  chrome.notifications?.onButtonClicked.addListener((id) => void openAccountFromNotice(id));
}
