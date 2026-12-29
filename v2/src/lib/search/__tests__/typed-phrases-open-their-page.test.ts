/**
 * What people type, against the page it opens first, across everything the palette ranks: the pages, the consulates,
 * the questions and the articles. A new page or article that takes another's words fails here; one that should
 * answer a line better takes its entry in scripts/data/typed_phrases.json with it.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getAllPosts } from "@/lib/content";
import { postHref, postsNamed } from "@/lib/consular/postNamed";
import { POST_COUNTRY } from "@/lib/consular/postCountries";
import { WORK_POST_COUNTRY } from "@/lib/consular/waitPosts";
import { rankGroups } from "@/lib/search/paletteRank";
import { questionComesFirst, questionFor, TYPED_QUESTIONS } from "@/lib/search/questions";
import { shapedPage } from "@/lib/search/shapedPage";
import { staticIndex } from "@/lib/search/siteIndex";
import { postNameFromSlug } from "@convex/lib/consularReport";
import phrases from "../../../../scripts/data/typed_phrases.json";

const NOW = new Date("2026-12-29T17:00:00Z");
const PAGES = staticIndex().map((e) => ({ ...e, name: e.label }));
const CONSULATES = Object.keys({ ...POST_COUNTRY, ...WORK_POST_COUNTRY }).map((post) => {
  const name = postNameFromSlug(post);
  return { href: postHref(post), name: `${name}: immigrant visas`, keywords: `${name} consulate embassy post us visa interview` };
});
const ARTICLES = getAllPosts().map((p) => ({ href: `/${p.type}/${p.slug}`, name: p.meta.title, keywords: p.type }));
const QUESTIONS = TYPED_QUESTIONS.map((q) => ({ href: q.page, name: q.question }));

/** The palette's first row for a line, in the order SearchPalette.tsx sets before any lookup answers. */
function first(line: string): string | undefined {
  const shaped = shapedPage(line, NOW);
  if (shaped) return shaped.href;
  const asked = questionFor(line, NOW);
  if (asked && questionComesFirst(line)) return asked.page;
  const named = postsNamed(line)?.posts[0];
  if (named) return postHref(named);
  const ranked = rankGroups<{ href: string; name: string }>(line, [
    { heading: "Pages", rows: PAGES, priority: 4 },
    { heading: "Consulates", rows: CONSULATES, priority: 4 },
    { heading: "Questions", rows: QUESTIONS, priority: 1 },
    { heading: "Articles", rows: ARTICLES, priority: 1 },
  ])[0]?.rows[0]?.href;
  return ranked ?? asked?.page;
}

describe("what people type opens its page first", () => {
  it.each(Object.entries(phrases))("%s", (line, href) => {
    expect(first(line)).toBe(href);
  });
});
