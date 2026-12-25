import { LinkRows } from "@/components/data/LinkRows";
import { getPostBySlug } from "@/lib/content";
import data from "../../../scripts/data/guide_pages.json";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * The guides that explain a page, at its foot, each by its own title (scripts/data/guide_pages.json names the pairs
 * and scripts/audit_articles.py holds both directions). `skip` names a guide the page already links higher up.
 */
export function GuidesFor({ page, skip = [] }: { page: string; skip?: readonly string[] }) {
  const guides = Object.entries(data.pages as Record<string, string>)
    .filter(([slug, explains]) => explains === page && !skip.includes(slug))
    .flatMap(([slug]) => {
      const title = getPostBySlug("guides", slug)?.meta.title;
      return title ? [{ slug, title }] : [];
    });
  if (guides.length === 0) return null;
  return (
    <nav aria-labelledby="guides-here" className="mt-10 max-w-3xl">
      <h2 id="guides-here" className={CARD_TITLE}>Guides</h2>{" "}
      <LinkRows className="mt-3" rows={guides.map((g) => ({ href: `/guides/${g.slug}`, title: g.title }))} />
    </nav>
  );
}
