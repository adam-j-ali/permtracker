import "server-only";

import { getAllPosts, getPostBySlug } from "@/lib/content";
import { SITE_URL } from "@/lib/constants/site";

/**
 * The site's own guides and articles, found by section, for the assistant to answer from.
 *
 * Its knowledge base holds DOL's PERM rules and nothing after them, so a question about travel, a work permit or a new
 * job was answered from the model's memory: it said leaving without advance parole always ends an I-485, which isn't so
 * for someone returning in H-1B or L-1 status. The guides carry those answers with their citations, and reading the files
 * themselves means an edited guide is what the assistant says from that release on.
 */
export interface GuideSection {
  title: string;
  heading: string | null;
  /** The article at that heading. */
  page: string;
  updated: string;
  text: string;
}

interface Indexed extends GuideSection {
  /** The article's address: two sections of one article count as one source. */
  article: string;
  counts: Map<string, number>;
  length: number;
}

/** Long enough for a rule and its exceptions, short enough that four of them leave room for the conversation. */
const SECTION_CHARS = 1_800;
/** A word in a heading, or in the article's title and description, says what the section is about. */
const HEADING_WEIGHT = 4;
const TITLE_WEIGHT = 2;
/** BM25's usual constants: how fast repeats stop counting, and how much a long section is held back. */
const K1 = 1.2;
const B = 0.6;

const STOP = new Set(
  "a also am an and any are as at be been but by can could did do does for from get got had has have how i if im in into is it its just me my need now of on or our should so than that the their them then there they this to us was we were what when where which while who will with would you your".split(" "),
);

/** What people call a thing, beside what the guides call it. */
const SAME: Readonly<Record<string, string>> = {
  ead: "work permit",
  ap: "advance parole travel",
  parole: "advance parole travel",
  aos: "i485",
  gc: "green card",
  leave: "travel leave",
  abroad: "travel abroad",
  trip: "travel",
  fired: "layoff",
  laid: "layoff",
  layoffs: "layoff",
  spouse: "spouse h4",
  switch: "change",
  medical: "medical i693",
  fingerprints: "biometrics",
  pd: "priority date",
  denied: "denied appeal reconsideration",
  rfe: "rfe request evidence",
  pwd: "prevailing wage",
};

/** One form for "travel", "travels" and "traveling"; a form's name (i485) and a short word are left as they are. */
function stem(w: string): string {
  if (/\d/.test(w) || w.length < 4) return w;
  return w.length === 4 ? w.replace(/s$/, "") : w.replace(/(?:ing|ed|es|s|e)$/, "");
}

/** "I-485" and "i485" are one word. */
function wordsOf(text: string): string[] {
  const flat = text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/\b([a-z]{1,3})-(\d{1,4}[a-z]?)\b/g, "$1$2")
    .replace(/[^a-z0-9]+/g, " ");
  const out: string[] = [];
  for (const w of flat.split(" ")) {
    if (w.length < 2 || STOP.has(w)) continue;
    out.push(stem(w));
  }
  return out;
}

const ALSO = new Map(Object.entries(SAME).map(([said, written]) => [stem(said), wordsOf(written)]));

function anchorOf(heading: string): string {
  return heading.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");
}

/** An article's closing lists of links: they name every subject and answer nothing. */
const LINK_LISTS = /^(?:related|sources|further reading|keep reading|where to go next|what this can.?t tell you)\b/i;

/** A long section in parts that end between paragraphs, so a rule's exception is never what a cut drops. */
function parts(text: string): string[] {
  const out: string[] = [];
  for (const paragraph of text.split(/\n{2,}/)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + paragraph.length + 2 <= SECTION_CHARS) out[out.length - 1] = `${last}\n\n${paragraph}`;
    else out.push(paragraph);
  }
  return out;
}

/** What a figure's part is made of rather than what it says: drawings, colours, addresses, and a picture's own words. */
const NOT_WORDS = new Set("alt caption credit creditHref href id picture poster rin show slug src step tint tone type".split(" "));

/** Where the tag opening at `from` ends: the first ">" outside its strings and braces. */
function tagEnd(mdx: string, from: number): number {
  let depth = 0;
  for (let i = from; i < mdx.length; i++) {
    const c = mdx[i];
    if (c === '"') {
      for (i++; i < mdx.length && mdx[i] !== '"'; i++) if (depth > 0 && mdx[i] === "\\") i++;
    } else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0) return i + 1;
  }
  return mdx.length;
}

/** A figure's words, a line for each of its rows: `{ when: "Refile", then: "A new analyst" }` reads "Refile: A new analyst". */
function figureWords(tag: string): string {
  const lines: string[] = [];
  for (const row of tag.split(/\n|(?<=\}),\s*(?=\{)/)) {
    let key = "";
    const said: string[] = [];
    for (const [, name, words] of row.matchAll(/(\w+)\s*(?:=|:)\s*(?=[{["])|"((?:[^"\\]|\\.)*)"/g)) {
      if (name) key = name;
      else if (words && !NOT_WORDS.has(key)) said.push(words.replace(/\\(.)/g, "$1").replace(/[.:]$/, ""));
    }
    const line = said.length > 1 ? `${said[0]}: ${said.slice(1).join(". ")}` : (said[0] ?? "");
    if (line) lines.push(/[?!]$/.test(line) ? line : `${line}.`);
  }
  return lines.join("\n");
}

/**
 * An article's markup as reading text: pictures and videos go, and a table's rows, a box's words and a drawn figure's
 * words stay, since a guide's rule is often in its figure. A picture's description holds the figures of the day it was
 * taken, so it's never read as an answer; a part that prints today's figure on the page says so.
 */
function readable(mdx: string): string {
  const text = mdx
    .replace(/^import .*$/gm, "")
    .replace(/<(?:Image|Screenshot|Video|video|img)[A-Za-z]*\s[^]*?\/>/g, "")
    .replace(/<[A-Z][A-Za-z0-9]*Now\b[^]*?\/>/g, "[today's figure, on the page]")
    .replace(/<\/[A-Z]\w*>/g, "");
  let out = "";
  let at = 0;
  for (const { index } of text.matchAll(/<[A-Z]\w*\b/g)) {
    if (index < at) continue;
    const end = tagEnd(text, index);
    out += text.slice(at, index) + figureWords(text.slice(index, end));
    at = end;
  }
  return (out + text.slice(at)).replace(/\n{3,}/g, "\n\n").trim();
}

let built: { sections: Indexed[]; seenIn: Map<string, number>; meanLength: number } | null = null;

function index() {
  // The dev server reads the articles again on each question, so an edited guide shows at once.
  if (built && process.env.NODE_ENV !== "development") return built;
  const sections: Indexed[] = [];
  for (const { slug, type } of [...getAllPosts("guides"), ...getAllPosts("blog")]) {
    const post = getPostBySlug(type, slug);
    if (!post) continue;
    const article = `${SITE_URL}/${type}/${slug}`;
    const about = wordsOf(`${post.meta.title} ${post.meta.description}`);
    for (const part of post.content.split(/^(?=## )/m)) {
      const heading = /^## (.+)$/m.exec(part)?.[1]?.replace(/[*_`]/g, "").trim() ?? null;
      if (heading && LINK_LISTS.test(heading)) continue;
      for (const text of parts(readable(part.replace(/^## .+$/m, "")))) {
        if (text.length < 80) continue;
        const counts = new Map<string, number>();
        const add = (words: string[], by: number) => words.forEach((w) => counts.set(w, (counts.get(w) ?? 0) + by));
        const body = wordsOf(text);
        add(body, 1);
        add(wordsOf(heading ?? post.meta.title), HEADING_WEIGHT);
        add(about, TITLE_WEIGHT);
        sections.push({
          article,
          title: post.meta.title,
          heading,
          page: heading ? `${article}#${anchorOf(heading)}` : article,
          updated: post.meta.updated ?? post.meta.date,
          text,
          counts,
          length: body.length,
        });
      }
    }
  }
  const seenIn = new Map<string, number>();
  for (const s of sections) for (const w of s.counts.keys()) seenIn.set(w, (seenIn.get(w) ?? 0) + 1);
  built = { sections, seenIn, meanLength: sections.reduce((n, s) => n + s.length, 0) / Math.max(1, sections.length) };
  return built;
}

/** The sections that best answer a question, best first, at most two from one article. */
export function guideSections(question: string, limit = 4): GuideSection[] {
  const { sections, seenIn, meanLength } = index();
  const asked = new Set(wordsOf(question).flatMap((w) => [w, ...(ALSO.get(w) ?? [])]));
  if (asked.size === 0) return [];
  const scored = sections
    .map((s) => {
      let score = 0;
      for (const w of asked) {
        const n = s.counts.get(w);
        if (!n) continue;
        const rarity = Math.log(1 + (sections.length - seenIn.get(w)! + 0.5) / (seenIn.get(w)! + 0.5));
        score += rarity * ((n * (K1 + 1)) / (n + K1 * (1 - B + (B * s.length) / meanLength)));
      }
      return { s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  const from = new Map<string, number>();
  const out: GuideSection[] = [];
  for (const { s } of scored) {
    if (out.length >= limit) break;
    if ((from.get(s.article) ?? 0) >= 2) continue;
    from.set(s.article, (from.get(s.article) ?? 0) + 1);
    out.push({ title: s.title, heading: s.heading, page: s.page, updated: s.updated, text: s.text });
  }
  return out;
}
