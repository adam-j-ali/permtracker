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
  connectUrl,
  loadAccount,
  savedToken,
  signOutRemote,
  tokenFromRedirect,
  TOKEN_KEY,
  type AccountDeps,
} from "./account";
import { BULLETIN_CATEGORIES, BULLETIN_COUNTRIES, categoryName, countryName } from "./answers";
import { createLookups } from "./lookups";
import { EXTENSION_VERSION } from "./manifest";
import { routeQuery } from "./route";
import { accountEl, el, errorEl, signedOutEl, viewEl, type WatchHandler } from "./view";

const doc = document;
const $ = <T extends HTMLElement>(id: string) => doc.getElementById(id) as T;

const deps: AccountDeps = { fetch: (input, init) => fetch(input, init), version: EXTENSION_VERSION };
const lookups = createLookups({ fetch: deps.fetch, store: chrome.storage.session, version: EXTENSION_VERSION });

let token: string | null = null;

/* ---------------- tabs: arrow keys move between them, as a tab list does ---------------- */

const tabs = Array.from(doc.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
function select(tab: HTMLButtonElement, focus = true): void {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute("aria-controls")!).hidden = !on;
  }
  if (focus) tab.focus();
  if (tab.id === "tab-account") void showAccount();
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

function show(out: HTMLElement, node: HTMLElement): void {
  out.replaceChildren(node);
}

/* ---------------- look up ---------------- */

$("lookup-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const out = $("lookup-out");
  const routed = routeQuery($<HTMLInputElement>("q").value);
  show(out, el(doc, "p", "hint", "Looking it up…"));
  void lookups.ask(routed).then((a) => show(out, a.ok ? viewEl(doc, a.view, watcher()) : errorEl(doc, a.message)));
});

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
  void lookups.bulletin(cat.value, country.value).then((a) => show(out, a.ok ? viewEl(doc, a.view) : errorEl(doc, a.message)));
});

/* ---------------- signing in, and the account ---------------- */

async function signIn(): Promise<void> {
  select($("tab-account"), false);
  let url: string | undefined;
  try {
    url = await chrome.identity.launchWebAuthFlow({ url: connectUrl(chrome.runtime.id), interactive: true });
  } catch {
    url = undefined;
  }
  const got = tokenFromRedirect(url, chrome.runtime.id);
  if (!got.ok) return signedOut(got.message);
  token = got.token;
  await chrome.storage.local.set({ [TOKEN_KEY]: got.token });
  await showAccount();
}

async function signedOut(message?: string): Promise<void> {
  token = null;
  await chrome.storage.local.remove(TOKEN_KEY).catch(() => undefined);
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
            button.setAttribute("aria-pressed", String(enabled));
            button.textContent = enabled ? "Stop watching DOL" : "Watch DOL for this case";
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
}

void savedToken(chrome.storage.local).then((t) => {
  token = t;
});
