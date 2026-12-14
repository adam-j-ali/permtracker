/**
 * The privacy mask, for sharing a screen: while it's on, every client detail the signed-in app shows (a beneficiary's
 * name or identifier, the employer on a case, case and receipt numbers, email addresses) is blurred, the tab's title
 * turns plain, and printing leaves them out.
 *
 * - An element that shows one of those details carries `data-private`; globals.css ("THE PRIVACY MASK") blurs it
 *   while <html> carries PRIVACY_MASK_CLASS. A field being typed in stays readable while it has focus.
 * - The switch is saved on the account (userProfiles.privacyModeEnabled, through users.updateUserProfile), so it
 *   follows the account to every browser it signs in on. This browser keeps a copy (PRIVACY_MASK_STORAGE_KEY), and
 *   PRIVACY_MASK_BOOT reads it before the page paints, so a reload never shows a name before the account loads.
 * - Alt+Shift+P (Option+Shift+P on a Mac) turns it on or off on any signed-in page.
 *
 * This module holds the state and the pure rules; components/privacy/PrivacyMask.tsx wires them to the page.
 */

/** The class on <html> while the mask is on. */
export const PRIVACY_MASK_CLASS = "privacy-mask";

/** This browser's copy of the account's switch: "1" on, "0" off. */
export const PRIVACY_MASK_STORAGE_KEY = "perm_privacy_mask";

/** The tab's title while the mask is on: the site's name and nothing about the page. */
export const MASKED_TAB_TITLE = "PERM Tracker";

/**
 * Where a hidden element's tooltip waits while the mask is on. A native tooltip isn't blurred, so a pointer resting
 * on a blurred name would show it whole.
 */
export const MASKED_TITLE_ATTRIBUTE = "data-private-title";

/**
 * The mask's one name, wherever it's offered (Settings, the account menu, the phone menu): a case manager blurs their
 * clients' details; someone waiting on their own green card has no clients, and blurs their own.
 */
export function privacyMaskLabel(side: "waiting" | "managing" | null): string {
  return side === "waiting" ? "Blur your case details" : "Blur client details";
}

/** The shortcut, as a screen reader names it (`aria-keyshortcuts`) and as the page prints it. */
export const PRIVACY_MASK_SHORTCUT = "Alt+Shift+P";
export const PRIVACY_MASK_SHORTCUT_MAC = "Option+Shift+P";

/**
 * The signed-in app's pages: one entry per folder of src/app/(authenticated) (`privacy-mask.test.ts` holds the two
 * together). The boot script masks only these, so a public page never starts blurred.
 */
export const APP_PATH_PREFIXES = [
  "admin",
  "calendar",
  "cases",
  "dashboard",
  "notifications",
  "settings",
  "timeline",
] as const;

/**
 * Runs inline in the root layout's <head>, before anything paints: on a signed-in page, the mask goes on at once
 * when this browser last had it on. A raw script, as the home curtain's: in the App Router a beforeInteractive
 * script runs after the bundle, too late. Plain ES5, no imports, and silent where storage is blocked.
 */
export const PRIVACY_MASK_BOOT = `(function(){try{if(/^\\/(${APP_PATH_PREFIXES.join("|")})(\\/|$)/.test(location.pathname)&&localStorage.getItem(${JSON.stringify(
  PRIVACY_MASK_STORAGE_KEY,
)})==="1")document.documentElement.classList.add(${JSON.stringify(PRIVACY_MASK_CLASS)})}catch(e){}})();`;

type ShortcutKey = Pick<KeyboardEvent, "altKey" | "shiftKey" | "ctrlKey" | "metaKey" | "code" | "key" | "repeat">;

/**
 * Alt+Shift+P, and nothing else held. The physical key decides first: on a Mac, Option changes the character
 * (Option+Shift+P types "∏"). A key held down doesn't flicker the mask.
 */
export function isPrivacyMaskShortcut(e: ShortcutKey): boolean {
  if (e.repeat) return false;
  if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return false;
  return e.code === "KeyP" || e.key.toLowerCase() === "p";
}

/** This browser's copy of the switch; off where storage is empty or blocked. */
export function readCachedPrivacyMask(): boolean {
  try {
    return window.localStorage.getItem(PRIVACY_MASK_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCachedPrivacyMask(on: boolean): void {
  try {
    window.localStorage.setItem(PRIVACY_MASK_STORAGE_KEY, on ? "1" : "0");
  } catch {
    // Storage blocked: the account's switch still applies once it loads.
  }
}

// ---------------------------------------------------------------------------
// The one state every part reads (useSyncExternalStore): the switch, the shortcut and the account's saved value.
// ---------------------------------------------------------------------------

let maskOn = typeof document !== "undefined" && document.documentElement.classList.contains(PRIVACY_MASK_CLASS);
const listeners = new Set<() => void>();

export function isPrivacyMaskOn(): boolean {
  return maskOn;
}

export function subscribePrivacyMask(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Turns the mask on or off on this page, and keeps this browser's copy in step. */
export function setPrivacyMask(on: boolean): void {
  document.documentElement.classList.toggle(PRIVACY_MASK_CLASS, on);
  writeCachedPrivacyMask(on);
  if (on === maskOn) return;
  maskOn = on;
  listeners.forEach((listener) => listener());
}

/**
 * Takes the mask off the page without changing the saved switch: leaving the signed-in app (signing out, a public
 * page) shows nothing that needs hiding, and the switch still holds on the way back.
 */
export function liftPrivacyMaskFromPage(): void {
  document.documentElement.classList.remove(PRIVACY_MASK_CLASS);
  if (!maskOn) return;
  maskOn = false;
  listeners.forEach((listener) => listener());
}

// ---------------------------------------------------------------------------
// Tooltips and the tab's title, which CSS can't blur.
// ---------------------------------------------------------------------------

// A frame's title is its accessible name, never a tooltip: it stays.
const PRIVATE_WITH_TITLE = "[data-private][title]:not(iframe), [data-private] [title]:not(iframe)";

function hideTitle(el: Element): void {
  const title = el.getAttribute("title");
  if (title === null) return;
  el.setAttribute(MASKED_TITLE_ATTRIBUTE, title);
  el.removeAttribute("title");
}

/** Moves the tooltip off every hidden element under `root` (and `root` itself). */
export function hidePrivateTitles(root: ParentNode): void {
  if (root instanceof Element && root.matches(PRIVATE_WITH_TITLE)) hideTitle(root);
  root.querySelectorAll(PRIVATE_WITH_TITLE).forEach(hideTitle);
}

/** Puts every tooltip the mask moved back where it was. */
export function restorePrivateTitles(root: ParentNode): void {
  root.querySelectorAll(`[${MASKED_TITLE_ATTRIBUTE}]`).forEach((el) => {
    const title = el.getAttribute(MASKED_TITLE_ATTRIBUTE);
    if (title !== null && !el.hasAttribute("title")) el.setAttribute("title", title);
    el.removeAttribute(MASKED_TITLE_ATTRIBUTE);
  });
}

/**
 * While the mask is on, keeps every hidden element's tooltip off, including those rendered later. Returns the undo,
 * which puts them back.
 */
export function watchPrivateTitles(body: HTMLElement): () => void {
  hidePrivateTitles(body);
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") {
        const el = record.target as Element;
        if (el.closest("[data-private]")) hidePrivateTitles(el);
        continue;
      }
      record.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.hasAttribute("title") && node.closest("[data-private]")) hideTitle(node);
        hidePrivateTitles(node);
      });
    }
  });
  observer.observe(body, { subtree: true, childList: true, attributes: true, attributeFilter: ["title", "data-private"] });
  return () => {
    observer.disconnect();
    restorePrivateTitles(body);
  };
}

/**
 * While the mask is on, holds the tab's title at MASKED_TAB_TITLE, through every page change. Returns the undo,
 * which puts back the newest title a page set.
 */
export function watchTabTitle(doc: Document): () => void {
  let pageTitle = doc.title;
  const neutral = () => {
    if (doc.title === MASKED_TAB_TITLE) return;
    pageTitle = doc.title;
    doc.title = MASKED_TAB_TITLE;
  };
  neutral();
  const observer = new MutationObserver(neutral);
  observer.observe(doc.head, { subtree: true, childList: true, characterData: true });
  return () => {
    observer.disconnect();
    if (doc.title === MASKED_TAB_TITLE) doc.title = pageTitle;
  };
}
