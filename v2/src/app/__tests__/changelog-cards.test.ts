import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import matter from "gray-matter";
import { describe, expect, it } from "vitest";

import { BOLD_PICTURES } from "@/lib/boldPictures";
import { FORM_PAGES } from "@/lib/uscisForms";

/** Every update post but the corrections log says which picture it carries, which page it's about and what to do there. */

const DIR = join(process.cwd(), "content/changelog");
const posts = readdirSync(DIR)
  .filter((f) => f.endsWith(".mdx") && f !== "corrections.mdx")
  .map((f) => ({ slug: f.slice(0, -4), meta: matter(readFileSync(join(DIR, f), "utf8")).data }))
  .sort((a, b) => String(b.meta.date).localeCompare(String(a.meta.date)));

/** Every address served by a page.tsx. */
function routes(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (!e.isDirectory() || e.name.startsWith("_")) return [];
    const next = join(dir, e.name);
    const path = e.name.startsWith("(") ? prefix : `${prefix}/${e.name}`;
    return [...(existsSync(join(next, "page.tsx")) ? [path || "/"] : []), ...routes(next, path)];
  });
}
const pages = new Set(["/", ...routes(join(process.cwd(), "src/app"))]);
const forms = new Set(FORM_PAGES.map((p) => `/uscis-processing-times/${p.slug}`));

function exists(href: string): boolean {
  const path = href.replace(/[?#].*$/, "") || "/";
  const article = /^\/(blog|guides)\/([a-z0-9-]+)$/.exec(path);
  if (article) return existsSync(join(process.cwd(), "content", article[1]!, `${article[2]}.mdx`));
  return pages.has(path) || forms.has(path);
}

describe("update post cards", () => {
  it("reads a plausible number of posts, and knows a page that isn't there", () => {
    expect(posts.length).toBeGreaterThan(50);
    expect(exists("/no-such-page")).toBe(false);
    expect(exists("/uscis-processing-times/i-999")).toBe(false);
  });

  it.each(posts)("$slug names a picture, a page that exists and a short action", ({ meta }) => {
    expect(Object.keys(BOLD_PICTURES)).toContain(meta.picture);
    expect(exists(String(meta.href)), String(meta.href)).toBe(true);
    expect(String(meta.action ?? "").length).toBeGreaterThan(0);
    expect(String(meta.action).length).toBeLessThanOrEqual(30);
  });

  it("repeats no picture among the newest 36", () => {
    const pictures = posts.slice(0, 36).map((p) => p.meta.picture);
    expect(pictures.filter((p, i) => pictures.indexOf(p) !== i)).toEqual([]);
  });
});
