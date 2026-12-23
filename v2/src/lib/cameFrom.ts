/**
 * The site a visitor came from, on a page Cloudflare's browser check stands in front of.
 *
 * After the check the page loads from our own address, so `document.referrer` names us and the visit counts as one
 * that began here. The request itself still carries the outside site (Cloudflare's docs, "Referer header"), so the
 * server writes that site's name into the page (components/analytics/CameFrom.tsx) and the counts read it here. The
 * name alone, "www.google.com": never the address, which can hold what someone searched for.
 */
// eslint-disable-next-line security/detect-unsafe-regex -- every run is bounded and each label starts at a required '.' its class leaves out
const HOST = /^(?=.{4,100}$)[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){1,5}$/;
const OURS = /(?:^|\.)permtracker\.app$/;

function hostOf(address: string | null | undefined): string | null {
  if (!address) return null;
  try {
    return new URL(address).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** The outside site a request's Referer names, or null for our own pages, none at all or anything unreadable. */
export function outsideHost(referer: string | null | undefined): string | null {
  const host = hostOf(referer);
  return host && HOST.test(host) && /[a-z]/.test(host) && !OURS.test(host) ? host : null;
}

let kept: string | null = null;

/** The site the server wrote into this page, kept for the life of the tab's document: moving within the site drops the mark. */
export function cameFrom(): string | null {
  if (kept === null && typeof document !== "undefined") {
    kept = outsideHost(`https://${document.querySelector("[data-came-from]")?.getAttribute("data-came-from") ?? ""}/`);
  }
  return kept;
}

/** The referrer to count: the browser's own, unless it names us and the server saw an outside site. */
export function trueReferrer(browsers: string, from: string | null = cameFrom()): string {
  const host = hostOf(browsers);
  return from && host && OURS.test(host) ? `https://${from}/` : browsers;
}

/** An event's referrer fields put right, in place. */
export function restoreReferrer(props: Record<string, unknown> | undefined, from: string | null = cameFrom()): void {
  if (!props || !from || typeof props.$referrer !== "string") return;
  const right = trueReferrer(props.$referrer, from);
  if (right === props.$referrer) return;
  props.$referrer = right;
  props.$referring_domain = from;
}
