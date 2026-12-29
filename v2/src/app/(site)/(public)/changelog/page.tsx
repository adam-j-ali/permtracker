/**
 * Changelog Page
 *
 * Product updates and new features, newest first, one short row each; the
 * pictures and full text are on each entry's own page.
 */

import { NextTool } from "@/components/tools/NextTool";
import type { Metadata } from "next";
import Link from "next/link";
import { withSocialCard } from "@/lib/socialCard";
import { getAllPosts } from "@/lib/content";
import { generateItemListSchema } from "@/lib/content/seo";
import { ContentHero } from "@/components/content";
import ChangelogListing from "@/components/content/ChangelogListing";
import { sortPosts } from "@/lib/content/listing";
import { openGraphBase } from "@/lib/openGraphBase";
import { SITE_URL } from "@/lib/constants/site";
import { NewestUpdate } from "@/components/content/NewestUpdate";
import { JsonLdScript } from "@/components/seo/JsonLdScript";

export const dynamic = "force-static";

const DESCRIPTION =
  "See what you can look up, follow and compare on PERM Tracker that you couldn't before, newest first, with the date of each change.";

export const metadata: Metadata = withSocialCard({
  title: "What's new",
  description: DESCRIPTION,
  alternates: { canonical: "/changelog" },
  openGraph: {
    ...openGraphBase,
    title: "What's new | PERM Tracker",
    description: DESCRIPTION,
    url: "/changelog",
  },
}, "changelog");

export default function ChangelogPage() {
  // The corrections page is a changelog article by its address alone: it's linked under the list, never a row in it.
  const posts = getAllPosts("changelog").filter((p) => p.slug !== "corrections");
  const newest = sortPosts(posts, "newest").find((p) => p.meta.picture);
  const baseUrl = SITE_URL;

  // Reuse the shared generator with a changelog-specific URL strategy:
  // changelog has no per-entry detail routes (sitemap.ts filters them out),
  // so items point to on-page anchors that resolve via id={post.slug} on
  // each ChangelogTimeline entry — NOT 404-ing /changelog/<slug> URLs.
  const { "@context": _2, ...itemList } = generateItemListSchema(
    posts,
    "changelog",
    (post) => `${baseUrl}/changelog#${post.slug}`,
  );

  const schemas = {
    "@context": "https://schema.org",
    "@graph": [itemList],
  };

  return (
    <>
      <JsonLdScript schema={schemas} />
      {/* One short line (round 3, Oct 15 2026). The longer description, which
          names the corrections page, stays the changelog's line in llms.txt. */}
      <ContentHero type="changelog" description="What you can do on PERM Tracker now that you couldn't before, newest first." />
      {newest ? <NewestUpdate post={newest} /> : null}
      <section className="mx-auto max-w-[1400px] px-4 py-8 sm:px-8 sm:py-10">
        <ChangelogListing posts={sortPosts(posts, "newest")} above={newest?.slug} />{" "}
        <p className="mt-10 max-w-3xl text-base text-soft">
          Rules, dates and figures we&apos;ve put right are on the{" "}
          <Link href="/changelog/corrections" className="link">
            corrections page
          </Link>
          .
        </p>{" "}
        <NextTool href="/perm-case-alerts">Get case updates by email</NextTool>
      </section>
    </>
  );
}
