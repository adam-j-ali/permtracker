/**
 * Google sign-in in a window of its own, on a computer: the sign-in page stays where it is behind it.
 *
 * It's Convex Auth's own flow. The window goes to the address the library would have sent the page to, and comes back to
 * GOOGLE_WINDOW_PATH, where the proxy trades the code as ever and writes only how it ended (`googleWindowReturn`). That
 * page says so on a BroadcastChannel, which reaches this site's pages alone, and the page behind goes on. No code, token
 * or address is ever in the message, and nothing here trusts one: a page told "done" loads the page it was going to, and
 * the server decides whether it's signed in.
 *
 * Plain module: the proxy, the window's page and the sign-in pages share it.
 */

import { isIos, isRunningInstalled } from "@/lib/pwa/installGuide";

export const GOOGLE_WINDOW_PATH = "/api/google/window";
export const GOOGLE_WINDOW_CHANNEL = "pt-google-window";
/** Where a locked account's Google sign-in ends, by either way (src/lib/auth/lockedGoogle.ts). */
export const LOCKED_PATH = "/login?locked=1";

const OUTCOMES = ["done", "locked", "unfinished"] as const;
export type GoogleWindowOutcome = (typeof OUTCOMES)[number];

export function asOutcome(raw: unknown): GoogleWindowOutcome | null {
  return OUTCOMES.find((o) => o === raw) ?? null;
}

/** How the window's sign-in ended, from a message on the channel; null for anything else, and for another origin's. */
export function outcomeFrom(event: Pick<MessageEvent, "origin" | "data">, origin: string): GoogleWindowOutcome | null {
  if (event.origin !== origin) return null;
  const data = event.data as { kind?: unknown; outcome?: unknown } | null | undefined;
  return typeof data === "object" && data?.kind === "ended" ? asOutcome(data.outcome) : null;
}

/**
 * On for everyone in a build made with NEXT_PUBLIC_GOOGLE_WINDOW=on. Until then, only on a page opened as /login?google=window:
 * the hand check in Safari, which comes before the switch.
 */
const switchedOn = (win: Window) =>
  process.env.NEXT_PUBLIC_GOOGLE_WINDOW === "on" || new URLSearchParams(win.location.search).get("google") === "window";

/** The narrowest screen with room for Google's window beside the page. */
const MIN_SCREEN_WIDTH = 768;

/**
 * Whether this browser gets the window: a computer with a mouse and a screen with room for it, however narrow the page's
 * own window is. A phone or a tablet would open a tab and might not come back, and an installed app's second window may not
 * share its cookies, so both keep the redirect.
 */
export function googleWindowFits(win: Window = window): boolean {
  if (!switchedOn(win) || typeof BroadcastChannel === "undefined" || typeof win.matchMedia !== "function") return false;
  const nav = win.navigator as Navigator & { standalone?: boolean };
  if (/Android/.test(nav.userAgent) || isIos({ userAgent: nav.userAgent, platform: nav.platform || "", maxTouchPoints: nav.maxTouchPoints || 0 })) return false;
  if (isRunningInstalled({ matchMedia: win.matchMedia.bind(win), navigator: nav })) return false;
  return win.screen.availWidth >= MIN_SCREEN_WIDTH && win.matchMedia("(hover: hover) and (pointer: fine)")?.matches === true;
}

export interface GoogleWindow {
  /**
   * Sends the window to Google. False when the answer wasn't one this code knows: the window is closed, and the caller
   * uses the redirect. Throws what Convex Auth's own client would for a refusal, the window closed as well.
   */
  toGoogle(): Promise<boolean>;
  /** Stops listening and closes the window. */
  stop(): void;
  /** Stops listening and leaves the window, for a second press of the button to use again. */
  letGo(): void;
}

interface Handlers {
  onEnd: (outcome: GoogleWindowOutcome) => void;
  /** The person closed the window, or the browser cut it loose and only says so. A sign-in that finishes still ends. */
  onClosed: () => void;
}

const WIDTH = 500;
const HEIGHT = 650;

/** Opens the window and starts listening. Call it in the click itself, before any wait, or browsers block it. */
export function openGoogleWindow({ onEnd, onClosed }: Handlers): GoogleWindow | null {
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - WIDTH) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - HEIGHT) / 2));
  const opened = window.open("", GOOGLE_WINDOW_CHANNEL, `popup,width=${WIDTH},height=${HEIGHT},left=${left},top=${top}`);
  if (!opened || opened.closed) return null;
  try {
    opened.document.title = "Google sign-in";
    opened.document.body.textContent = "Opening Google...";
  } catch {
    // The window a first press opened is already at Google: this press sends it there again.
  }
  opened.focus();

  const channel = new BroadcastChannel(GOOGLE_WINDOW_CHANNEL);
  let poll: number | undefined;
  const letGo = () => {
    window.clearInterval(poll);
    channel.close();
  };
  const stop = () => {
    letGo();
    opened.close();
  };
  channel.onmessage = (event) => {
    const outcome = outcomeFrom(event, window.location.origin);
    if (!outcome) return;
    // The window closes itself on this, for a browser that no longer lets this page close it.
    channel.postMessage({ kind: "heard" });
    stop();
    onEnd(outcome);
  };

  return {
    stop,
    letGo,
    async toGoogle() {
      try {
        const address = await googleAddress();
        if (!address) {
          stop();
          return false;
        }
        if (!opened.closed) opened.location.href = address;
        poll = window.setInterval(() => {
          // Safari's engine says closed about a second after Google loads, with the window still open and in use, so it
          // counts only once the person is back on this page.
          if (!opened.closed || !document.hasFocus()) return;
          window.clearInterval(poll);
          onClosed();
        }, 500);
        return true;
      } catch (error) {
        stop();
        throw error;
      }
    },
  };
}

/**
 * Google's address for this sign-in, asked for as Convex Auth's own client asks (react/client.tsx and nextjs/client.tsx
 * in node_modules/@convex-dev/auth, held by googleWindow.test.ts), which can only send the page itself there. The
 * verifier comes back as an httpOnly cookie. Null when the answer holds no address.
 */
async function googleAddress(): Promise<string | null> {
  const response = await fetch("/api/auth", {
    method: "POST",
    body: JSON.stringify({ action: "auth:signIn", args: { provider: "google", params: { redirectTo: GOOGLE_WINDOW_PATH } } }),
  });
  const answer = (await response.json()) as { redirect?: unknown; error?: string } | null;
  if (response.status >= 400) throw new Error(answer?.error);
  return typeof answer?.redirect === "string" && /^https?:\/\//.test(answer.redirect) ? answer.redirect : null;
}
