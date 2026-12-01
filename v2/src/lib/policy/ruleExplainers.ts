import { getAllPosts } from "@/lib/content";

/**
 * Our own plain-words article on a rule, by its RIN: an article whose address ends "-rin-1205-ac29" explains RIN
 * 1205-AC29. The address names the rule, so /policy-changes links each card to its article with no list kept by hand.
 */
export function ruleExplainers(): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of getAllPosts()) {
    const m = /-rin-(\d{4})-([a-z]{2}\d{2})$/.exec(p.slug);
    if (m) out.set(`${m[1]}-${m[2]!.toUpperCase()}`, `/${p.type}/${p.slug}`);
  }
  return out;
}
