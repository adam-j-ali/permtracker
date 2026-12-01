import { describe, expect, it } from "vitest";

import { createContentDetailPage } from "@/lib/content/createContentDetailPage";
import { HERO_SIZES } from "@/lib/content/heroCrops";
import { generateArticleSchema } from "@/lib/content/seo";
import { getPostBySlug } from "@/lib/content";

/**
 * A shared article shows its card: the header picture with the title on a band (the route's opengraph-image.tsx,
 * lib/content/og-image.tsx). The page sets no image of its own on either surface, so Next merges that card into
 * og:image and X inherits it. Google Discover reads the header's own 16x9, 4x3 and 1x1 copies, words-free, from
 * the Article's structured data, which keeps them.
 */
describe("the picture an article shares", () => {
  const slug = "how-accurate-are-perm-estimates";

  it("is the route's card: the page names no image of its own on Open Graph or X", async () => {
    const { generateMetadata } = createContentDetailPage("guides");
    const meta = await generateMetadata({ params: Promise.resolve({ slug }) } as never);
    expect(meta.openGraph && "images" in meta.openGraph).toBe(false);
    expect(meta.twitter && "images" in meta.twitter).toBe(false);
    expect((meta.twitter as { card?: string }).card).toBe("summary_large_image");
  });

  it("leaves the header's three shapes in the Article's structured data, for Discover", () => {
    const post = getPostBySlug("guides", slug)!;
    const ld = generateArticleSchema(post.meta, slug, "guides");
    expect(ld.image).toEqual([
      expect.stringMatching(/\/images\/content\/heroes\/guides\/how-accurate-are-perm-estimates-16x9\.webp$/),
      expect.stringMatching(/\/images\/content\/heroes\/guides\/how-accurate-are-perm-estimates\.webp$/),
      expect.stringMatching(/\/images\/content\/heroes\/guides\/how-accurate-are-perm-estimates-1x1\.webp$/),
    ]);
    expect(HERO_SIZES.wide.width).toBeGreaterThanOrEqual(1200);
  });
});
