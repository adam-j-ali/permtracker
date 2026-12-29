/**
 * Blog Listing Page
 *
 * SEO articles about PERM, immigration law, industry trends.
 */

import { NextTool } from "@/components/tools/NextTool";
import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import { getAllPosts } from "@/lib/content";
import { generateItemListSchema } from "@/lib/content/seo";
import { ContentHero } from "@/components/content";
import ContentListing from "@/components/content/ContentListing";
import { TopicStack } from "@/components/content/TopicStack";
import { openGraphBase } from "@/lib/openGraphBase";
import { JsonLdScript } from "@/components/seo/JsonLdScript";

export const dynamic = "force-static";

export const metadata: Metadata = withSocialCard({
  // The searched words first ("perm", "green card"), then what the list holds; 58 characters with the brand.
  title: "PERM and Green Card News, Data and Guidance",
  description:
    "News and data stories on PERM labor certification and the green card: DOL's processing figures, rule changes and guidance for applicants and attorneys.",
  alternates: { canonical: "/blog" },
  openGraph: {
    ...openGraphBase,
    title: "PERM and Green Card News, Data and Guidance | PERM Tracker",
    description:
      "News and data stories on PERM labor certification and the green card: DOL's processing figures, rule changes and practical guidance.",
    url: "/blog",
  },
}, "blog");

export default function BlogPage() {
  const posts = getAllPosts("blog");
  const { '@context': _1, ...itemList } = generateItemListSchema(posts, "blog");
  const schemas = { '@context': 'https://schema.org', '@graph': [itemList] };

  return (
    <>
      <JsonLdScript schema={schemas} />
      <ContentHero type="blog" postCount={posts.length} />
      <TopicStack posts={posts} type="blog" />
      <section className="mx-auto max-w-[1400px] px-4 py-8 sm:px-8 sm:py-10">
        <ContentListing posts={posts} type="blog" />{" "}
        <NextTool href="/perm-case-status">Check your case</NextTool>
      </section>
    </>
  );
}
