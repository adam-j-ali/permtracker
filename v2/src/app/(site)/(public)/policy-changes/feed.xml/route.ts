import { SITE_URL } from "@/lib/constants/site";
import { listPolicyNotices } from "@/lib/db/policyNotices";
import { buildFeed } from "@/lib/policyFeed";
import { policyFeedEntries, policyRss } from "@/lib/policyFeedXml";
import { easternDay } from "@/lib/time";

/**
 * /policy-changes as RSS 2.0 (src/lib/policyFeedXml.ts). The page's own window, and expired with it by
 * /api/revalidate-policy, so the feed never lists an older set than the page. A failed read throws, so the last good
 * feed stays: an empty one would read as "nothing changed".
 */
export const revalidate = 21600;

export async function GET(): Promise<Response> {
  const entries = policyFeedEntries(buildFeed(await listPolicyNotices(), easternDay()));
  return new Response(policyRss(entries, SITE_URL, new Date()), {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
