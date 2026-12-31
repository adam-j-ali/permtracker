/**
 * A page of the app opened on a session whose 30 minutes ran out while nobody was here. The server can't know that, so it
 * sends the page, and the account showed for a few seconds before the sign-out began. This runs in the root layout's
 * <head>, before anything paints: it reads the same clock the app does (idleClock.ts) and, past the time, puts
 * TIME_UP_ATTRIBUTE on <html>. globals.css then shows the leaving screen the server sent along and hides the app until
 * SessionKeeper has ended the session, or has found it's a new one (liftTimeUp).
 *
 * Plain ES5, no imports at run time, and silent where storage is blocked.
 */
import { IDLE_CLOCK_KEY, IDLE_LIMIT_MS } from "@/lib/auth/idleClock";
import { KEEP_KEY, KEEP_SIGNED_IN_OPEN } from "@/lib/auth/keepSignedIn";
import { APP_PATH_PREFIXES } from "@/lib/privacyMask";

export const TIME_UP_ATTRIBUTE = "data-time-up";
/** What globals.css hides meanwhile. */
export const APP_BODY_ATTRIBUTE = "data-app-body";

export const TIME_UP_BOOT = KEEP_SIGNED_IN_OPEN
  ? `(function(){try{if(${JSON.stringify(APP_PATH_PREFIXES)}.indexOf(location.pathname.split("/")[1])<0)return;` +
    `var s=window.localStorage,l=Number(s.getItem(${JSON.stringify(IDLE_CLOCK_KEY)})),n=Date.now();` +
    `if(l>0&&l<=n&&n-l>=${IDLE_LIMIT_MS}&&!s.getItem(${JSON.stringify(KEEP_KEY)}))` +
    `document.documentElement.setAttribute(${JSON.stringify(TIME_UP_ATTRIBUTE)},"")}catch(e){}})()`
  : "";

/** The session is good after all: the page shows. */
export const liftTimeUp = (): void => document.documentElement.removeAttribute(TIME_UP_ATTRIBUTE);
