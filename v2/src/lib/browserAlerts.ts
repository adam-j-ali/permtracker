"use client";

/**
 * A browser's notifications for the things it follows with no account and no email: starting one, stopping one, and
 * stopping them all. The boxes on the public pages (components/tools/BrowserPushAlert.tsx) and the list of numbers in
 * Settings both go through here, so what they send and what they say can't drift.
 */
import { convexSiteUrl } from "@/lib/convexSite";
import { isPushSupported, subscribeToPush } from "@/lib/pushSubscription";

type RoutePath = `/${string}`;

/**
 * Where this browser's endpoint is kept, one key per kind of alert (by its stop route), so the bulletin box can't
 * offer to stop a case alert. An endpoint saved before the split sits under the bare key, kind unknown, and one push
 * endpoint can watch both kinds: it's offered by each box, and once a stop has used it, it moves to the other kinds'
 * keys, so their boxes keep their Stop.
 */
export const LEGACY_KEY = "pt-push-endpoint";
export const keyFor = (stopPath: string) => `${LEGACY_KEY}:${stopPath}`;
/** Every kind's stop route, for handing a shared endpoint on, and for stopping them all at once. */
export const STOP_PATHS = [
  "/case-alert/push/stop",
  "/bulletin-alert/push/stop",
  "/uscis-alert/push/stop",
  "/block-alert/push/stop",
  "/queue-alert/push/stop",
  "/employer-alert/push/stop",
  "/month-alert/push/stop",
  "/posted-alert/push/stop",
  "/policy-alert/push/stop",
] as const;

/** A permission prompt and a subscribe call answer well inside this; a service worker that never starts doesn't. */
const START_WAIT_MS = 15_000;

const TRY_AGAIN = "That didn't go through. Try again in a moment.";

/**
 * Where a browser can take these notifications: "ready", "home-screen" for an iPhone or iPad whose site isn't on the
 * home screen yet (iOS 16.4 delivers them only from there, and hides the push API until then), or null for neither.
 */
export function browserAlertPlace(): "ready" | "home-screen" | null {
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return null;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (ios && !installed) return "home-screen";
  return isPushSupported() ? "ready" : null;
}

const post = (url: string, body: object): Promise<Response> =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Why a browser couldn't be notified, in words that say what to do. */
function refusal(e: unknown): string {
  const m = e instanceof Error ? e.message : "";
  if (/denied/i.test(m)) return "Notifications are blocked for this site in the browser's settings.";
  if (/not supported/i.test(m)) return "This browser can't receive notifications. On an iPhone, add the site to the home screen first.";
  if (/timed out/i.test(m)) return "The browser didn't answer. Reload the page and try once more.";
  return TRY_AGAIN;
}

/**
 * Notify this browser about one thing (`fields`): the browser's own prompt, then our route. The address it's reached at
 * comes back, and is kept in the browser for that kind's Stop. A refusal says why; `message` is null when it's on and
 * the server had nothing to add.
 */
export async function startBrowserAlert({
  subscribePath,
  stopPath,
  fields,
}: {
  subscribePath: RoutePath;
  stopPath: RoutePath;
  fields: Record<string, string>;
}): Promise<{ ok: true; message: string | null; endpoint: string | null } | { ok: false; message: string }> {
  const url = convexSiteUrl(subscribePath);
  if (!url) return { ok: false, message: TRY_AGAIN };
  try {
    const subscription = await Promise.race([
      subscribeToPush(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timed out")), START_WAIT_MS)),
    ]);
    const res = await post(url, { ...fields, subscription });
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    if (!res.ok) return { ok: false, message: body?.message ?? TRY_AGAIN };
    let endpoint: string | null = null;
    try {
      endpoint = (JSON.parse(subscription) as { endpoint?: string }).endpoint ?? null;
      if (endpoint) window.localStorage.setItem(keyFor(stopPath), endpoint);
    } catch {
      // Storage unavailable: the alert still works, only the box's own "stop" shortcut is lost.
    }
    return { ok: true, message: body?.message ?? null, endpoint };
  } catch (e) {
    return { ok: false, message: refusal(e) };
  }
}

/** Stop this browser's notifications of one kind, or only the one thing `fields` names. */
export async function stopBrowserAlert({
  stopPath,
  endpoint,
  fields,
}: {
  stopPath: RoutePath;
  endpoint: string;
  fields?: Record<string, string>;
}): Promise<{ ok: boolean; message: string }> {
  const url = convexSiteUrl(stopPath);
  if (!url) return { ok: false, message: TRY_AGAIN };
  try {
    const res = await post(url, { ...fields, endpoint });
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    return res.ok ? { ok: true, message: body?.message ?? "This browser won't be notified any more." } : { ok: false, message: TRY_AGAIN };
  } catch {
    return { ok: false, message: "That didn't go through, which usually means the connection dropped." };
  }
}

/**
 * Stop every alert this browser gets from the site's pages, whichever box turned it on: the endpoint comes from the
 * browser itself, so it works when the page's saved copy is gone. Each kind's stop route closes its own rows. The
 * signed-in app's own notifications are untouched (they're switched in Settings). Returns how many alerts stopped,
 * or null when the browser has no subscription or a stop didn't go through.
 */
export async function stopEveryBrowserAlert(): Promise<number | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return null;
  let closed = 0;
  for (const path of STOP_PATHS) {
    const url = convexSiteUrl(path);
    if (!url) return null;
    const res = await post(url, { endpoint: sub.endpoint });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { closed?: number } | null;
    closed += body?.closed ?? 0;
  }
  try {
    for (const path of STOP_PATHS) window.localStorage.removeItem(keyFor(path));
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Storage unavailable: the server side is what matters.
  }
  return closed;
}

/** How our server knows a browser's push address: its SHA-256, in hexadecimal (convex/http.ts `sha256Hex`). */
export async function addressHash(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
