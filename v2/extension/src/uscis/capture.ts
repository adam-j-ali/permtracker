/**
 * What a USCIS account page received, made safe to hand on: the allowlist in src/lib/uscis/scrub.ts keeps receipt
 * numbers, form numbers, statuses, codes, dates and timestamps, and drops everything else whatever its label, so a
 * person's name, A-Number, date of birth or address never leaves the page. Reading what's left (which case, which
 * update, a timestamp that moved with no new update) is the site's job, so it can change without a new extension.
 *
 * Runs in the page (uscis-main.ts); the service worker checks the shape again (`cleanItems`), and the site scrubs and
 * checks once more before it reads anything.
 */
import { caseBody, SCRUB_MAX_BYTES } from "../../../src/lib/uscis/scrub";

export { caseBody };

/** One answer the person's page received: the address it came from, and what may leave the browser of it. */
export interface CaptureItem {
  url: string;
  body: unknown;
}

/** The most answers one hand-on carries; an account's pages ask a handful. */
export const MAX_ITEMS = 8;

/** Items handed on from the page, each scrubbed again here; anything malformed is left out. */
export function cleanItems(value: unknown): CaptureItem[] {
  if (!Array.isArray(value)) return [];
  const out: CaptureItem[] = [];
  for (const x of value.slice(0, MAX_ITEMS)) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    if (typeof o.url !== "string" || o.url.length > 2_000 || !o.url.startsWith("/")) continue;
    const body = caseBody(o.body);
    if (body !== null && JSON.stringify(body).length <= SCRUB_MAX_BYTES) out.push({ url: o.url, body });
  }
  return out;
}

/**
 * A response the page itself received, when it's one worth reading: a GET on the account's own site that answered
 * JSON. The address is kept without its query's values' meaning changed, so a refresh can make the same request.
 */
export function capturable(url: string, pageOrigin: string, method: string, contentType: string | null): string | null {
  if (method.toUpperCase() !== "GET" || !contentType || !/json/i.test(contentType)) return null;
  let u: URL;
  try {
    u = new URL(url, pageOrigin);
  } catch {
    return null;
  }
  return u.origin === pageOrigin && u.protocol === "https:" ? `${u.pathname}${u.search}` : null;
}
