import { LinkRows } from "@/components/data/LinkRows";
import { getAllPosts, getPostBySlug } from "@/lib/content";
import data from "../../../scripts/data/guide_pages.json";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * The guides that explain a page, at its foot, each by its own title (scripts/data/guide_pages.json names the pairs
 * and scripts/audit_articles.py holds both directions). `skip` names a guide the page already links higher up.
 */
export function GuidesFor({ page, skip = [] }: { page: string; skip?: readonly string[] }) {
  return <GuideRows guides={guidesOf(page).filter((g) => !skip.includes(g.slug))} />;
}

function guidesOf(page: string): { slug: string; title: string }[] {
  return Object.entries(data.pages as Record<string, string>)
    .filter(([, explains]) => explains === page)
    .flatMap(([slug]) => {
      const title = getPostBySlug("guides", slug)?.meta.title;
      return title ? [{ slug, title }] : [];
    });
}

const TAGGED_SHOWN = 6;

/**
 * The guides about one form: those tagged with any of `tags` (its number, and what people call it), its main subject
 * first (the first tag is what a guide is about). `fallback` names the page whose guides follow them for a form that
 * has fewer than two.
 */
export function GuidesTagged({ tags, fallback }: { tags: readonly string[]; fallback: string }) {
  const place = (p: { meta: { tags: readonly string[] } }) => p.meta.tags.findIndex((t) => tags.includes(t));
  const own = getAllPosts("guides")
    .filter((p) => place(p) >= 0)
    .sort((a, b) => place(a) - place(b) || a.meta.title.localeCompare(b.meta.title))
    .slice(0, TAGGED_SHOWN)
    .map((p) => ({ slug: p.slug, title: p.meta.title }));
  const more = own.length < 2 ? guidesOf(fallback).filter((g) => own.every((o) => o.slug !== g.slug)) : [];
  return <GuideRows guides={[...own, ...more]} />;
}

function GuideRows({ guides }: { guides: readonly { slug: string; title: string }[] }) {
  if (guides.length === 0) return null;
  return (
    <nav aria-labelledby="guides-here" className="mt-10 max-w-3xl">
      <h2 id="guides-here" className={CARD_TITLE}>Guides</h2>{" "}
      <LinkRows className="mt-3" rows={guides.map((g) => ({ href: `/guides/${g.slug}`, title: g.title }))} />
    </nav>
  );
}
