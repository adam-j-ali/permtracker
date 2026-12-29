import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * A page's title takes its look from src/lib/pageTitle.ts: PAGE_TITLE on a public page, APP_PAGE_TITLE on a signed-in,
 * sign-in or shared-link one. A title typed by hand drifts, and the pages stop looking like one site.
 */
const SRC = join(process.cwd(), "src");

/** The heads drawn their own way, each with its reason. */
const OWN_LOOK: Record<string, string> = {
  "app/(site)/(public)/about/page.tsx": "a hero",
  "app/(site)/(public)/press/page.tsx": "a hero, kept as built",
  "app/global-error.tsx": "drawn without the site's styles, which may be what failed",
  "components/cases/detail/CasePrintSheet.tsx": "a printed sheet",
  "components/dashboard/DeadlinesPrintSheet.tsx": "a printed sheet",
  "components/tools/n400/TripList.tsx": "a printed sheet",
  "components/chat/ChatMarkdown.tsx": "a heading inside a chat answer",
  "components/embed/EmbedFrame.tsx": "a small box on someone else's page",
  "components/entities/ProfileHeader.tsx": "an employer's or a firm's card, where names run long",
  "components/home/AttorneyHero.tsx": "a hero",
  "components/home/HeroSection.tsx": "a hero",
  "lib/content/mdx-components.tsx": "a heading inside an article's text",
};

/** Each title drawn in a file, as its opening tag, comments left out. `Title` and `Top` are an h1 or a p by turns. */
function headings(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...code.matchAll(/<(?:h1|Title|Top)\b[^>]*className[^>]*>|<h1\b[^>]*>/g)].map((m) => m[0]);
}

const shared = (tag: string) => /\b(APP_)?PAGE_TITLE\b/.test(tag);

const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx") && !f.includes("__tests__") && !f.includes(".stories."))
  .map((f) => ({ file: f, tags: headings(readFileSync(join(SRC, f), "utf8")) }))
  .filter((f) => f.tags.length > 0);

describe("page titles have one look", () => {
  it("reads the pages", () => {
    expect(files.length).toBeGreaterThan(150);
  });

  it("every page title takes the shared class", () => {
    const typed = files.filter((f) => !(f.file in OWN_LOOK) && f.tags.some((t) => !shared(t))).map((f) => f.file);
    expect(typed).toEqual([]);
  });

  it("lists no page that has stopped drawing its own", () => {
    const own = new Set(files.filter((f) => f.tags.some((t) => !shared(t))).map((f) => f.file));
    expect(Object.keys(OWN_LOOK).filter((f) => !own.has(f))).toEqual([]);
  });

  it("sees a title typed by hand", () => {
    expect(headings('<h1 className="font-heading text-4xl">A page</h1>').some((t) => !shared(t))).toBe(true);
  });
});
