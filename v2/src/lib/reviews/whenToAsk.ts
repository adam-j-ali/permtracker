/**
 * When the app may ask a person to rate it (AppReviewAsk). Everything about the person's visits stays in this browser:
 * a count of days, never sent. The account's own part (its age, whether it has already rated) is siteReviews.askState.
 */

/**
 * Whether the browser may keep the count of days used and the ask's showings (AskRecord). Off until the Privacy Policy's
 * "Local Storage" names them (policy-covers-switches.test.ts holds this to that text). While off, nothing new is kept: the
 * ask comes only after good news, and one showing sends it quiet with the key the box has always used.
 */
export const ASK_DAYS_KEPT = false as boolean;

/** Hidden for this long after a rating, a close, or a second showing left alone. */
export const QUIET_MS = 120 * 24 * 60 * 60 * 1000;
/** An account younger than this hasn't used the app yet. */
export const NEW_ACCOUNT_MS = 24 * 60 * 60 * 1000;
/** With no good news, the ask waits for this separate day of use... */
export const DAYS_OF_USE = 3;
/** ...and this long on one of the app's main pages. */
export const SECONDS_ON_PAGE = 60;
/** Good news gets a moment of its own first, and is still "just now" for this long. */
export const NEWS_SETTLE_MS = 3_000;
export const NEWS_FRESH_MS = 10 * 60 * 1000;
/** Showings left alone before it goes quiet. */
export const SHOWINGS = 2;

const QUIET_KEY = "pt-review-ask-quiet-until";
const RECORD_KEY = "pt-review-ask";

/** What this browser keeps: how many separate days it was used (counted up to DAYS_OF_USE), and the ask's showings. */
export interface AskRecord {
  days: number;
  lastDay: string;
  shown: number;
  shownOn: string;
}

const EMPTY: AskRecord = { days: 0, lastDay: "", shown: 0, shownOn: "" };

/** A day of use, counted once. */
export function withDay(r: AskRecord, today: string): AskRecord {
  return r.lastDay === today ? r : { ...r, days: Math.min(r.days + 1, DAYS_OF_USE), lastDay: today };
}

/** One showing. `quiet` when it's the last one before the ask goes quiet. */
export function withShowing(r: AskRecord, today: string, daysKept: boolean = ASK_DAYS_KEPT): { record: AskRecord; quiet: boolean } {
  const quiet = !daysKept || r.shown + 1 >= SHOWINGS;
  return { record: { ...r, shown: quiet ? 0 : r.shown + 1, shownOn: today }, quiet };
}

/** Pages where the ask may come on an ordinary day. The waiting side's journey is its dashboard. */
const MAIN_PAGES = new Set(["/dashboard", "/cases", "/calendar", "/timeline"]);

/** Pages where a person is filling something in: never asked there. */
export function isFormPage(path: string): boolean {
  return path === "/cases/new" || /^\/cases\/[^/]+\/edit$/.test(path);
}

export interface AskMoment {
  now: number;
  today: string;
  path: string;
  quietUntil: number;
  record: AskRecord;
  /** When good news was last seen this visit, or null. */
  newsAt: number | null;
  /** Seconds the page has been open and on screen. */
  secondsHere: number;
}

/** Whether this moment is one to ask at, as far as this browser knows. */
export function isTheMoment(m: AskMoment): boolean {
  if (m.quietUntil > m.now || m.record.shownOn === m.today || isFormPage(m.path)) return false;
  const news = m.newsAt === null ? null : m.now - m.newsAt;
  if (news !== null && news >= NEWS_SETTLE_MS && news <= NEWS_FRESH_MS) return true;
  return m.record.days >= DAYS_OF_USE && MAIN_PAGES.has(m.path) && m.secondsHere >= SECONDS_ON_PAGE;
}

/** Whether the account may be asked at all: a day old, and it has never rated or reviewed. */
export function mayAskAccount(a: { since: number; rated: boolean }, now: number): boolean {
  return !a.rated && now - a.since >= NEW_ACCOUNT_MS;
}

const seen = (el: Element): boolean => {
  const s = window.getComputedStyle(el);
  return s.display !== "none" && s.visibility !== "hidden";
};

const TEXT_BOX =
  "input:not([type=checkbox],[type=radio],[type=hidden],[type=button],[type=submit],[type=reset],[type=range],[type=color],[type=file]), textarea";

/**
 * Whether the person is in the middle of something: a dialog, the chat, a menu or the phone's menu open, the tour
 * running, the cursor in a field, words typed in a box on the page and not sent, a milestone card still open, a toast,
 * selected cases, or a notice or question already on the page (`data-notice`). `own` is the ask itself.
 */
export function isBusy(doc: Document, own: Element | null): boolean {
  const at = doc.activeElement;
  if (at && at !== doc.body && !own?.contains(at) && (at.matches(`${TEXT_BOX}, select`) || (at as HTMLElement).isContentEditable)) return true;
  if (doc.body.classList.contains("driver-active")) return true;
  const open = doc.querySelectorAll(
    "[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [aria-controls=app-mobile-menu][aria-expanded=true], " +
      "[data-milestone], [data-testid=selection-bar], [data-sonner-toast], [data-notice]",
  );
  if ([...open].some((el) => el.getAttribute("data-state") !== "closed" && seen(el))) return true;
  return [...doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("main input, main textarea")].some(
    (el) => el.matches(TEXT_BOX) && !el.readOnly && !el.disabled && el.value.trim() !== "" && seen(el),
  );
}

// Storage. Where the browser refuses it nothing can be remembered, so nothing is asked: null from readAsk.

export function readAsk(daysKept: boolean = ASK_DAYS_KEPT): { quietUntil: number; record: AskRecord } | null {
  try {
    const raw = daysKept ? window.localStorage.getItem(RECORD_KEY) : null;
    let kept: Partial<AskRecord> = {};
    try {
      kept = raw ? ((JSON.parse(raw) as Partial<AskRecord> | null) ?? {}) : {};
    } catch {
      // Not ours, or cut short: it starts again.
    }
    return { quietUntil: Number(window.localStorage.getItem(QUIET_KEY) ?? 0) || 0, record: { ...EMPTY, ...kept } };
  } catch {
    return null;
  }
}

/** Keeps the record; false when the browser wouldn't. */
export function keepAsk(record: AskRecord, daysKept: boolean = ASK_DAYS_KEPT): boolean {
  if (!daysKept) return true;
  try {
    window.localStorage.setItem(RECORD_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function goQuiet(now = Date.now()): void {
  try {
    window.localStorage.setItem(QUIET_KEY, String(now + QUIET_MS));
  } catch {
    // Storage refused: readAsk refuses too, so it isn't asked again.
  }
}
