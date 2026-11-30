/**
 * The service worker: answers the content script's employer lookups, and, once the person turns it on, reads their
 * own USCIS account (uscis/reading.ts).
 *
 * The lookup is made here rather than in the page, so the request goes from
 * the extension to permtracker.app with no cookies and nothing from the page
 * but the employer's name.
 *
 * The toolbar button opens the popup (popup.ts), whose "Check this page"
 * reads a posting on any other site, once, using the access Chrome grants for
 * that one click (activeTab); nothing runs on other sites otherwise.
 */
import { savedToken } from "./account";
import { createLookup } from "./lookup";
import { EXTENSION_VERSION } from "./manifest";
import { ALARM, clearBadge, updateBadge } from "./uscis/control";
import { USCIS_ACCOUNT_ORIGIN, USCIS_READING_ENABLED } from "./uscis/flags";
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

/** A message from the person's USCIS account page, and only from there. */
const fromAccount = (sender: chrome.runtime.MessageSender) => (sender.origin ?? new URL(sender.url ?? "about:blank").origin) === USCIS_ACCOUNT_ORIGIN;

async function wake(): Promise<void> {
  const s = await refresh(reading, "wake");
  await updateBadge(s, reading.now());
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const m = message as { type?: unknown; name?: unknown; url?: unknown; reads?: unknown } | null;
  if (m?.type === "pt-lookup" && typeof m.name === "string" && m.name.length <= 200) {
    void lookup(m.name).then(sendResponse);
    return true;
  }
  if (!USCIS_READING_ENABLED) return;
  if (m?.type === "pt-uscis-capture" && typeof m.url === "string" && fromAccount(sender)) {
    void onCapture(reading, m.url, m.reads).then((s) => updateBadge(s, reading.now()));
    return;
  }
  if (m?.type === "pt-uscis-visit" && fromAccount(sender)) {
    // Their page asks for its own data first; a refresh follows only if that didn't bring the cases.
    void markVisit(reading).then(() => setTimeout(() => void refresh(reading, "visit"), VISIT_SETTLE));
    return;
  }
  if (m?.type === "pt-uscis-nudge-seen") {
    void loadState(reading.store)
      .then((s) => saveState(reading.store, { ...s, nudgeShownAt: reading.now() }))
      .then(clearBadge);
  }
});

if (USCIS_READING_ENABLED) {
  chrome.runtime.onStartup.addListener(() => void wake());
  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === ALARM) void wake();
  });
}
