/**
 * The toolbar popup: look up a case, a receipt, a block or an employer; read a visa bulletin line; sign in to see the
 * account's saved cases, receipts and alerts; and check the employer on the job posting in this tab.
 *
 * The parts that decide anything (route.ts, lookups.ts, answers.ts, account.ts) are tested on their own; this file
 * only wires them to the page and to Chrome.
 */
import {
  accountView,
  changeAlert,
  loadAccount,
  savedToken,
  signOutRemote,
  SHOW_ACCOUNT_KEY,
  SIGN_IN_MESSAGE,
  TOKEN_KEY,
  type AccountDeps,
} from "./account";
import { API_ORIGIN } from "./api";
import { BULLETIN_CATEGORIES, BULLETIN_COUNTRIES, categoryName, countryName } from "./answers";
import { createLookups } from "./lookups";
import { EXTENSION_VERSION } from "./manifest";
import { routeQuery, type Routed } from "./route";
import { readSaved, removeNumber, saveNumber, type SavedNumber } from "./saved";
import { blocksEl } from "./blocks";
import type { Answer } from "./lookups";
import { accountEl, errorEl, signedOutEl, viewEl, watchInto, watchLabel, type WatchHandler, el } from "./view";
import { clearBadge, forgetOnSignOut, keepConsent, keepSwitch, turnOff, askToTurnOn } from "./uscis/control";
import { USCIS_ACCOUNT_HOME, USCIS_READING_ENABLED } from "./uscis/flags";
import { loadState, nudgeDue, saveState } from "./uscis/reading";
import { uscisCardEl, type UscisReading } from "./uscis/view";
import { dropNote, loadPending, loadUnsaved, retryUnsaved, saveVisaRead, turnOffVisa, turnOnVisa, visaScriptOn } from "./visa/control";
import { VISA_STATUS_PAGE, VISA_STATUS_READING } from "./visa/flags";
import { visaCardEl, type VisaReading } from "./visa/view";

const doc = document;
const $ = <T extends HTMLElement>(id: string) => doc.getElementById(id) as T;

const deps: AccountDeps = { fetch: (input, init) => fetch(input, init), version: EXTENSION_VERSION };

let token: string | null = null;

const lookups = createLookups({ fetch: deps.fetch, store: chrome.storage.session, version: EXTENSION_VERSION, token: () => token });

/* ---------------- tabs: arrow keys move between them, as a tab list does ---------------- */

const tabs = Array.from(doc.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
function select(tab: HTMLButtonElement, focus = true, load = true): void {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute("aria-controls")!).hidden = !on;
  }
  if (focus) tab.focus();
  if (load && tab.id === "tab-account") void showAccount();
}
for (const t of tabs) {
  t.addEventListener("click", () => select(t));
  t.addEventListener("keydown", (e) => {
    const i = tabs.indexOf(t);
    const next = e.key === "ArrowRight" ? tabs[(i + 1) % tabs.length] : e.key === "ArrowLeft" ? tabs[(i - 1 + tabs.length) % tabs.length] : e.key === "Home" ? tabs[0] : e.key === "End" ? tabs[tabs.length - 1] : null;
    if (next) {
      e.preventDefault();
      select(next);
    }
  });
}

/* ---------------- watching from an answer ---------------- */

const watcher = (): WatchHandler => ({
  signedIn: token !== null,
  onSignIn: () => void signIn(),
  onWatch: (kind, number, button, status) => {
    if (!token) return;
    button.disabled = true;
    void changeAlert(deps, token, { do: "watch", kind, number }).then((r) => {
      status.textContent = r.message;
      button.disabled = r.ok;
      if (r.status === 401) void signedOut("This browser was signed out. Sign in again.");
    });
  },
});

/** An answer as a card: the site's own display when it sent one (blocks.ts), else the built-in card; a watch button either way. */
function answerEl(a: Extract<Answer, { ok: true }>): HTMLElement {
  if (!a.blocks || a.blocks.length === 0) return viewEl(doc, a.view, watcher());
  const card = blocksEl(doc, a.blocks);
  if (a.view.watch) {
    const links = card.querySelector<HTMLElement>(".links") ?? card.appendChild(el(doc, "div", "links"));
    watchInto(doc, links, a.view.watch, watcher());
  }
  return card;
}

function show(out: HTMLElement, node: HTMLElement): void {
  out.replaceChildren(node);
}

/* ---------------- look up ---------------- */

$("lookup-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const out = $("lookup-out");
  const routed = routeQuery($<HTMLInputElement>("q").value);
  offerSave(null);
  show(out, el(doc, "p", "hint", "Looking it up…"));
  void lookups.ask(routed).then(async (a) => {
    // The site called this browser's token signed out: forget it before drawing, so the card offers to sign in.
    if (a.ok && a.signedOut) await signedOut("This browser was signed out. Sign in again.");
    show(out, a.ok ? answerEl(a) : errorEl(doc, a.message));
    offerSave(a.ok ? routed : null);
  });
});

/* ---------------- numbers saved in this browser ---------------- */

let toSave: string | null = null;

/** The save row shows only under an answer for a case or a receipt. */
function offerSave(routed: Routed | null): void {
  toSave = routed?.kind === "case" ? routed.number : routed?.kind === "receipt" ? routed.receipt : null;
  $("save-row").hidden = toSave === null;
  $("save-status").textContent = "";
  $<HTMLInputElement>("nickname").value = "";
  if (toSave !== null) {
    const number = toSave;
    void readSaved(chrome.storage.local).then((list) => {
      const had = list.find((s) => s.number === number);
      if (had && toSave === number) $<HTMLInputElement>("nickname").value = had.nickname;
    });
  }
}

function drawSaved(list: SavedNumber[]): void {
  $("saved").hidden = list.length === 0;
  $("saved-list").replaceChildren(
    ...list.map((s) => {
      const li = el(doc, "li");
      const open = el(doc, "button", "small", s.nickname ? `${s.nickname} (${s.number})` : s.number);
      open.type = "button";
      open.addEventListener("click", () => {
        $<HTMLInputElement>("q").value = s.number;
        $<HTMLFormElement>("lookup-form").requestSubmit();
      });
      const remove = el(doc, "button", "small", "Remove");
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${s.nickname || s.number}`);
      remove.addEventListener("click", () => void removeNumber(chrome.storage.local, s.number).then(drawSaved));
      li.append(open, remove);
      return li;
    }),
  );
}

$("save").addEventListener("click", () => {
  if (toSave === null) return;
  void saveNumber(chrome.storage.local, toSave, $<HTMLInputElement>("nickname").value).then((list) => {
    $("save-status").textContent = "Saved in this browser only.";
    drawSaved(list);
  });
});
void readSaved(chrome.storage.local).then(drawSaved);

/* ---------------- the employer on this tab's job posting ---------------- */

$("check-page").addEventListener("click", () => {
  void chrome.tabs.query({ active: true, currentWindow: true }).then(async ([tab]) => {
    const tabId = tab?.id;
    if (tabId === undefined) return;
    try {
      // Already on the page (a listed job site, or checked before): open its panel; otherwise read the page once.
      await chrome.tabs.sendMessage(tabId, { type: "pt-show" }).catch(() => chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] }));
      window.close();
    } catch {
      show($("lookup-out"), errorEl(doc, "Chrome doesn't let extensions read this page. Open the job posting itself and try again."));
    }
  });
});

/* ---------------- the visa bulletin ---------------- */

const cat = $<HTMLSelectElement>("cat");
const country = $<HTMLSelectElement>("country");
for (const c of BULLETIN_CATEGORIES) cat.append(new Option(categoryName(c), c));
for (const c of BULLETIN_COUNTRIES) country.append(new Option(countryName(c), c));
cat.value = "EB2";
country.value = "india";
$("bulletin-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const out = $("bulletin-out");
  show(out, el(doc, "p", "hint", "Reading the bulletin…"));
  void lookups.bulletin(cat.value, country.value).then((a) => show(out, a.ok ? answerEl(a) : errorEl(doc, a.message)));
});

/* ---------------- signing in, and the account ---------------- */

async function signIn(): Promise<void> {
  select($("tab-account"), false, false);
  show($("account-out"), el(doc, "p", "hint", "Sign in using the window that opened. If this box closes, open PERM Tracker from the toolbar again."));
  const r = (await chrome.runtime.sendMessage({ type: SIGN_IN_MESSAGE }).catch(() => null)) as { ok: true } | { ok: false; message: string } | null;
  if (!r?.ok) return signedOut(r?.message ?? "Sign-in didn't finish. Try again.");
  await chrome.storage.session.remove(SHOW_ACCOUNT_KEY).catch(() => undefined);
  token = await savedToken(chrome.storage.local);
  await showAccount();
}

async function signedOut(message?: string): Promise<void> {
  // A sign-in that was here and is gone (Sign out, or the site refusing this browser's token): reading forgets what it
  // kept, so the next account to sign in starts from nothing. Drawing the signed-out card before a sign-in forgets nothing.
  const wasSignedIn = token !== null;
  token = null;
  await chrome.storage.local.remove(TOKEN_KEY).catch(() => undefined);
  if (wasSignedIn && USCIS_READING_ENABLED) await forgetOnSignOut({ store: chrome.storage.local, fetch: deps.fetch, version: EXTENSION_VERSION }).catch(() => undefined);
  if (wasSignedIn && VISA_STATUS_READING) await turnOffVisa(visaDeps(), null, false).catch(() => undefined);
  $("who").textContent = "";
  show($("account-out"), signedOutEl(doc, () => void signIn(), message));
}

async function showAccount(): Promise<void> {
  const out = $("account-out");
  if (!token) return signedOut();
  show(out, el(doc, "p", "hint", "Loading your cases…"));
  const r = await loadAccount(deps, token);
  if (!r.ok) return r.status === 401 ? signedOut("This browser was signed out. Sign in again.") : show(out, errorEl(doc, r.message));
  const view = accountView(r.data);
  $("who").textContent = r.data.email ?? "";
  show(
    out,
    accountEl(doc, view, r.data.email, {
      onSavedWatch: (card, enabled, button, status) => {
        if (!token) return;
        button.disabled = true;
        void changeAlert(deps, token, { do: "saved", caseId: card.id, enabled }).then((res) => {
          status.textContent = res.message;
          button.disabled = false;
          if (res.ok) {
            button.dataset.watching = String(enabled);
            button.textContent = watchLabel(enabled);
          }
        });
      },
      onStop: (alert, button, status) => {
        if (!token) return;
        button.disabled = true;
        void changeAlert(deps, token, { do: "stop", kind: alert.kind, id: alert.id }).then((res) => {
          status.textContent = res.message;
          button.disabled = res.ok;
        });
      },
      onSignOut: () => {
        const t = token;
        if (t) void signOutRemote(deps, t);
        void signedOut();
      },
    }),
  );
  const reading = r.data.uscisReading;
  if (USCIS_READING_ENABLED && reading?.open) await showUscis(out, reading);
  if (VISA_STATUS_READING && r.data.visaReading?.open) await showVisa(out, r.data.visaReading);
}

const visaDeps = () => ({ store: chrome.storage.session, fetch: deps.fetch, version: EXTENSION_VERSION });

/** The visa status card, under the cases: only while its switch is on here and in Convex. */
async function showVisa(out: HTMLElement, reading: VisaReading): Promise<void> {
  const here = await visaScriptOn();
  // Turned off in Settings: this browser's side is undone too.
  if (!reading.on && here) await turnOffVisa(visaDeps(), null, false);
  const pending = await loadPending(chrome.storage.session);
  const unsaved = await loadUnsaved(chrome.storage.session);
  const card = visaCardEl(doc, reading.on && here, pending, {
    onTurnOn: (button, status) => {
      if (!token) return;
      button.disabled = true;
      void turnOnVisa(visaDeps(), token).then((res) => {
        status.textContent = res.message;
        button.disabled = false;
        if (res.ok) void showAccount();
      });
    },
    onTurnOff: (deleteSaved, status) => {
      void turnOffVisa(visaDeps(), token, deleteSaved).then((res) => {
        status.textContent = res.message;
        if (res.ok) void clearBadge().then(showAccount);
      });
    },
    onOpenPage: () => void chrome.tabs.create({ url: VISA_STATUS_PAGE }),
    onOpenCases: () => {
      // Seen: the note and its mark go once the person is on their way to the case.
      void dropNote(chrome.storage.session).then(clearBadge);
      void chrome.tabs.create({ url: `${API_ORIGIN}/cases` });
    },
    onPick: (caseId, status) => {
      const t = token;
      if (!t || !pending?.read) return;
      status.textContent = "Saving…";
      void saveVisaRead(visaDeps(), t, pending.read, caseId).then((res) => {
        status.textContent = res.message;
        if (!res.read) void clearBadge().then(showAccount);
      });
    },
    onTryAgain: (button, status) => {
      const t = token;
      if (!t) return;
      button.disabled = true;
      status.textContent = "Saving…";
      void retryUnsaved(visaDeps(), t, true).then(({ left }) => {
        button.disabled = false;
        if (left.length === 0) void clearBadge().then(showAccount);
        else status.textContent = "It still couldn't be saved. Check your connection and try again.";
      });
    },
  }, unsaved);
  const wrap = out.firstElementChild;
  const alerts = wrap?.querySelector('[aria-labelledby="alerts-h"]');
  if (alerts) alerts.before(card);
  else wrap?.append(card);
}

/** The USCIS account card, under the cases: only while its switch is on here and in Convex. */
async function showUscis(out: HTMLElement, reading: UscisReading): Promise<void> {
  const store = chrome.storage.local;
  let local = await loadState(store);
  const now = Date.now();
  const control = { store, fetch: deps.fetch, version: EXTENSION_VERSION };
  // Turned off in Settings, or stopped by a refusal: this browser's side is undone too.
  if (!reading.on && (await chrome.scripting.getRegisteredContentScripts({ ids: ["pt-uscis-main"] }).catch(() => [])).length > 0) {
    await turnOff(control, null, false);
    local = await loadState(store);
  }
  const card = uscisCardEl(doc, reading, local, now, {
    onTurnOn: (button, status) => {
      if (!token) return;
      button.disabled = true;
      void askToTurnOn().then((res) => {
        status.textContent = res.message;
        button.disabled = false;
        if (res.ok) void showAccount();
      });
    },
    onTurnOff: (deleteSaved, status) => {
      void turnOff(control, token, deleteSaved).then(async (res) => {
        status.textContent = res.message;
        await showAccount();
        // The card is drawn again as off, so what was done (and what was deleted) is said on the new one.
        const after = out.querySelector('[aria-labelledby="uscis-h"] [role="status"]');
        if (after) after.textContent = res.message;
      });
    },
    onOpenAccount: () => void chrome.tabs.create({ url: USCIS_ACCOUNT_HOME }),
    onNudge: (on) => void loadState(store).then((s) => saveState(store, { ...s, nudgeOn: on })),
    // Called inside the click itself: keepConsent asks Chrome for notifications before anything else.
    onKeepConsent: (given, status) => void keepConsent(given).then((line) => void (status.textContent = line)),
    onKeepSwitch: (on, status) => void keepSwitch(on).then((line) => void (status.textContent = line)),
  });
  // Under the cases, before the alerts: what the account showed belongs with the cases it fills.
  const wrap = out.firstElementChild;
  const alerts = wrap?.querySelector('[aria-labelledby="alerts-h"]');
  if (alerts) alerts.before(card);
  else wrap?.append(card);
  // The nudge counts as seen once it's shown; the badge clears with it.
  if (nudgeDue(local, now)) void chrome.runtime.sendMessage({ type: "pt-uscis-nudge-seen" }).catch(() => undefined);
}

void savedToken(chrome.storage.local).then(async (t) => {
  token = t;
  // Just signed in from a popup Chrome had closed: open on the cases, not the lookup.
  const got = await chrome.storage.session.get(SHOW_ACCOUNT_KEY).catch((): Record<string, unknown> => ({}));
  if (!got[SHOW_ACCOUNT_KEY]) return;
  await chrome.storage.session.remove(SHOW_ACCOUNT_KEY).catch(() => undefined);
  if (t) select($("tab-account"), false);
});
