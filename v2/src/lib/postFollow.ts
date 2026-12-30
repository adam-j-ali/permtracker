/**
 * The one way a public follow form sends itself. A signed-in reader who types their own proved address goes through
 * the site's own /api/follow, which carries the session to the same sign-up route, so it starts at once
 * (convex/lib/ownAddress.ts). Everything else posts to the form's route as before, signed out and confirmed by email.
 */
import { convexSiteUrl } from "@/lib/convexSite";
import type { FollowPath } from "@/lib/followPaths";
import { loadOwnAddress, OWN_FOLLOW_PATH } from "@/lib/search/ownNumbers";

export async function postFollow(path: FollowPath, payload: { email: string } & Record<string, unknown>): Promise<Response> {
  const own = await loadOwnAddress();
  const send = (url: string, body: unknown) =>
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (own && payload.email.trim().toLowerCase() === own) return send(OWN_FOLLOW_PATH, { path, body: payload });
  return send(convexSiteUrl(path)!, payload);
}
