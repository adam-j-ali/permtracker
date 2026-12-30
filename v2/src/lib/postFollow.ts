/**
 * The one way a public follow form sends itself. A signed-in reader who types their own proved address goes through
 * the site's own /api/follow, which carries the session to the same sign-up route, so it starts at once
 * (convex/lib/ownAddress.ts). Everything else posts to the form's route as before, signed out and confirmed by email,
 * and so does a request the site couldn't send on with the session (expired, or unreachable).
 */
import { convexSiteUrl } from "@/lib/convexSite";
import type { FollowPath } from "@/lib/followPaths";
import { loadOwnAddress, OWN_FOLLOW_PATH } from "@/lib/search/ownNumbers";

/** The answers that mean /api/follow never reached the sign-up with a session. */
const SENT_ON_FAILED = new Set([401, 403, 502, 503]);

export async function postFollow(path: FollowPath, payload: { email: string } & Record<string, unknown>): Promise<Response> {
  const own = await loadOwnAddress();
  const send = (url: string, body: unknown) =>
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (own && payload.email.trim().toLowerCase() === own) {
    const answered = await send(OWN_FOLLOW_PATH, { path, body: payload });
    if (!SENT_ON_FAILED.has(answered.status)) return answered;
  }
  return send(convexSiteUrl(path)!, payload);
}
