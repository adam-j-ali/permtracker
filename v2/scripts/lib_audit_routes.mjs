/**
 * The site's own headless checks (the Playwright flows, axe, the phone sweep) send the audit key on the data routes
 * behind Cloudflare's browser check and on the employer pages, and nowhere else.
 *
 * Cloudflare's managed-challenge rule guards those routes (scripts/data/data_routes.json, "challenge"); a headless
 * browser can't be counted on to pass Turnstile, so the morning checks against the live site would read a table's
 * failure instead of the table. The rule leaves out a request carrying the audit key (scripts/lib_data_routes.py
 * --rule), so the checks add it, from PERMTRACKER_AUDIT_KEY or `.env.local` as scripts/lib_audit.py reads it, to
 * those requests only, never to another site. With no key configured nothing changes, and against a
 * local build there's no Cloudflare in front, so nothing needs it.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import LIST from "./data/data_routes.json" with { type: "json" };

const CHECKED = LIST.routes.filter((r) => r.challenge);
/** The same rule checks a Linux browser on these pages, and GitHub's runners are Linux: without the key the morning
 *  accessibility check read Cloudflare's waiting page as the employer page (Dec 22 2026). */
const CHECKED_PAGES = ["/perm-employers/"];
const PATHS = new Set(CHECKED.flatMap((r) => r.paths ?? []));
const PREFIXES = CHECKED.flatMap((r) => r.prefixes ?? []);
export const AUDIT_HEADER = "x-permtracker-audit";

/** The audit key, from the environment or `.env.local` (mode 600, never in the repo); null when neither has one. */
export function auditKey() {
  const fromEnv = (process.env.PERMTRACKER_AUDIT_KEY ?? "").trim();
  if (fromEnv) return fromEnv;
  try {
    const line = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", ".env.local"), "utf8")
      .split("\n")
      .find((l) => l.startsWith("PERMTRACKER_AUDIT_KEY="));
    const value = line?.split("=").slice(1).join("=").trim().replace(/^"|"$/g, "");
    return value || null;
  } catch {
    return null;
  }
}

/** Whether a path is behind Cloudflare's browser check: the data routes and pages the rule names. */
export function isCheckedPath(path) {
  const bare = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  return PATHS.has(bare) || [...PREFIXES, ...CHECKED_PAGES].some((p) => path.startsWith(p));
}

/**
 * Add the audit key to this browser context's requests for the checked data routes on `base`'s own site. Returns
 * whether it did (false with no key).
 */
export async function sendAuditKeyOnCheckedRoutes(context, base) {
  const key = auditKey();
  if (!key) return false;
  const origin = new URL(base).origin;
  await context.route(
    (url) => url.origin === origin && isCheckedPath(url.pathname),
    (route) => route.continue({ headers: { ...route.request().headers(), [AUDIT_HEADER]: key } }),
  );
  return true;
}
