/**
 * The site's data routes, as the browser reads the one list of them (scripts/data/data_routes.json).
 *
 * nginx's script gate holds every route in the list (scripts/oracle/nginx/permtracker.conf, kept equal by
 * scripts/oracle/test_nginx_conf.py). The ones marked "challenge" also sit behind Cloudflare's browser check, so a
 * request to one goes through `dataFetch` (./dataFetch.ts), which waits for Turnstile's clearance first. The routes
 * a frame on another site reads stay out of the check; the list says which and why (scripts/test_data_routes.py).
 */
import list from "../../../scripts/data/data_routes.json";

interface DataRoute {
  nginx: string;
  paths?: string[];
  prefixes?: string[];
  challenge: boolean;
}

const ROUTES = list.routes as DataRoute[];

/** nginx's own pattern for the data routes' location, built from the same list. */
// eslint-disable-next-line security/detect-non-literal-regexp -- built once from the repository's own route list, never from input
const DATA_ROUTE = new RegExp(`^/api/(?:${ROUTES.map((r) => r.nginx).join("|")})/?$`);

const CHECKED = ROUTES.filter((r) => r.challenge);
const CHECKED_PATHS = new Set(CHECKED.flatMap((r) => r.paths ?? []));
const CHECKED_PREFIXES = CHECKED.flatMap((r) => r.prefixes ?? []);

/** Whether a path is one of the site's data routes (the ones nginx's script gate names). */
export function isDataRoutePath(path: string): boolean {
  return DATA_ROUTE.test(path);
}

/** Whether a path sits behind Cloudflare's browser check: the same paths and prefixes the rule names. */
export function isCheckedPath(path: string): boolean {
  const bare = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  return CHECKED_PATHS.has(bare) || CHECKED_PREFIXES.some((p) => path.startsWith(p));
}

/** Whether a request goes to this site's own checked route. Another site's address is never ours to clear. */
export function isCheckedRequest(input: string | URL, origin: string): boolean {
  let url: URL;
  try {
    url = new URL(String(input), origin);
  } catch {
    return false;
  }
  return url.origin === origin && isCheckedPath(url.pathname);
}
