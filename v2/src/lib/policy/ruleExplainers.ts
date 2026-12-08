import { getAllPosts } from "@/lib/content";
import type { ContentType } from "@/lib/content/types";

/** A plain article slug ending in the rule's RIN: "proposed-perm-rule-rin-1205-ac29". */
const SLUG_WITH_RIN = /^[a-z0-9-]+-rin-(\d{4})-([a-z]{2}\d{2})$/;

/** The article's address under its own route, each prefix written out so no file name can choose where it points. */
function articleHref(type: ContentType, slug: string): string {
  if (type === "guides") return `/guides/${slug}`;
  if (type === "changelog") return `/changelog/${slug}`;
  return `/blog/${slug}`;
}

/**
 * Our own plain-words article on a rule, by its RIN: an article whose address ends "-rin-1205-ac29" explains RIN
 * 1205-AC29. The address names the rule, so /policy-changes links each card to its article with no list kept by hand.
 * A file whose name isn't a plain slug gives no link.
 */
/**
 * Our own plain-words article on one policy document (a release, a court order), by the feed's document number: an
 * article lists the documents it explains in its front matter (`explains:`), and /policy-changes links each one's row
 * to it.
 */
export function docExplainers(): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of getAllPosts()) {
    for (const doc of p.meta.explains ?? []) out.set(doc, articleHref(p.type, p.slug));
  }
  return out;
}

export function ruleExplainers(): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of getAllPosts()) {
    const slug = p.slug;
    if (!SLUG_WITH_RIN.test(slug)) continue;
    const m = SLUG_WITH_RIN.exec(slug)!;
    out.set(`${m[1]}-${m[2]!.toUpperCase()}`, articleHref(p.type, slug));
  }
  return out;
}
