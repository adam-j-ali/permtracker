import "server-only";

/**
 * Drop Cloudflare's copies of pages the site just expired, for a refresh asked from outside the server (Convex, when
 * the owner approves or hides a review, a timeline or a law firm's words). `revalidatePath` renews our own copy, but
 * Cloudflare keeps answering from its own for 10 minutes, and hands the old one to the next visitor after that. The
 * server's own scripts drop theirs themselves (scripts/purge_edge.py, by the same tags), so a call that didn't come
 * through Cloudflare is left to them.
 *
 * nginx tags every stored copy with its page's address, "pg:<path>" ($pt_cache_tag in scripts/oracle/nginx). The token
 * may purge this zone and nothing else. With none set (a local run) nothing is asked; a refusal is logged, and those
 * copies age out on their own.
 */

/** The characters nginx tags a page's copy by, and Cloudflare's most tags a request: purge_edge.py's own two rules. */
const TAG_PATH = /^\/[A-Za-z0-9/_.~-]*$/;
const TAGS_PER_REQUEST = 100;

export async function dropEdgeCopies(request: Request, paths: readonly string[]): Promise<void> {
  const token = process.env.CF_PURGE_TOKEN;
  const zone = process.env.CF_ZONE_ID;
  if (!token || !zone || !request.headers.has("cf-ray")) return;
  const tags = [...new Set(paths.filter((p) => TAG_PATH.test(p)).map((p) => `pg:${p}`))];
  for (let i = 0; i < tags.length; i += TAGS_PER_REQUEST) {
    try {
      const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ tags: tags.slice(i, i + TAGS_PER_REQUEST) }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) console.error(`[edgePurge] Cloudflare answered ${res.status}`);
    } catch (e) {
      console.error("[edgePurge] the purge couldn't be asked", e instanceof Error ? e.name : e);
    }
  }
}
