/**
 * @vitest-environment node
 *
 * Every guide and post opens with the case box; a release note doesn't.
 *
 * The box used to sit only after an article's last paragraph, where almost nobody reached it.
 * Server markup, because the box has to be there before any script runs.
 */
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The one box reads the router to go to its answer; a server render has none, as the live site renders it first.
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: () => undefined, prefetch: () => undefined }) }));

import ArticleLayout from "../ArticleLayout";
import type { ContentType, PostMeta } from "@/lib/content/types";

const meta: PostMeta = {
  title: "How long a PERM case takes",
  description: "What DOL's published data says about the queue.",
  date: "2026-08-01",
  author: "PERM Tracker",
  tags: ["perm"],
  readingTime: "6 min read",
  published: true,
};

const page = (type: ContentType, slug = "how-long", over: Partial<PostMeta> = {}) =>
  renderToStaticMarkup(
    <ArticleLayout meta={{ ...meta, ...over }} type={type} slug={slug} related={[]}>
      <p>The first paragraph of the article.</p>
    </ArticleLayout>,
  );

describe("the case box on an article", () => {
  it.each(["guides", "blog"] as const)("sits between the header and the body of a %s article", (type) => {
    const html = page(type);
    const box = html.indexOf('aria-label="Check a case"');
    const body = html.indexOf("The first paragraph of the article.");

    // Control: the article itself rendered.
    expect(body).toBeGreaterThan(-1);
    expect(box).toBeGreaterThan(-1);
    expect(box).toBeLessThan(body);
    // It's the real case box: it posts a case number to the case page.
    expect(html.slice(box, body)).toContain('action="/find"');
  });

  it("keeps the box at the article's end too, for someone who read to the bottom", () => {
    const html = page("guides");
    const body = html.indexOf("The first paragraph of the article.");

    expect(html.indexOf('action="/find"', body)).toBeGreaterThan(body);
  });

  it("leaves a release note without the top box", () => {
    expect(page("changelog")).not.toContain('aria-label="Check a case"');
  });

  it("asks a reader past PERM for a USCIS receipt, never a PERM case number (Nov 29 2026)", () => {
    const html = page("guides", "i485-timeline-each-step", { category: "green-card" });
    const box = html.indexOf('aria-label="Check a case"');
    const body = html.indexOf("The first paragraph of the article.");
    expect(box).toBeGreaterThan(-1);
    expect(html.slice(box, body)).toContain('action="/find"');
    // Nowhere on the page, top or end, does it ask for a PERM case.
    expect(html).not.toContain('action="/perm-case-status"');
    expect(html).not.toContain("free deadline tracker");
    // The end names where the step leads: the I-485's next step.
    expect(html).toContain('aria-label="Where this step leads"');
    expect(html).toContain('href="/tools/n400-early-filing"');
  });

  it("gives a visa bulletin article the bulletin's tools, and a consulate article the consulates", () => {
    const bulletin = page("guides", "how-the-visa-bulletin-works", { category: "green-card" });
    expect(bulletin).toContain('href="/tools/i485-queue-position"');
    expect(bulletin).not.toContain('action="/perm-case-status"');
    const consulate = page("guides", "nvc-and-ds-260-after-an-approved-i140", { category: "green-card" });
    expect(consulate).toContain('href="/consular-posts"');
    expect(consulate).not.toContain('action="/perm-case-status"');
  });
});
