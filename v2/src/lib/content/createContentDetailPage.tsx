/**
 * Factory for content detail pages (blog, guides, changelog).
 *
 * Each content type's [slug]/page.tsx was nearly identical, same imports,
 * same generateStaticParams, same generateMetadata, same render.
 * This factory produces all three exports from a single content type string.
 */

import { articleAnswer } from "@/components/content/ArticleAnswer";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MDXRemote } from "next-mdx-remote/rsc";
import { getPostBySlug, getPostSlugs, getRelatedPosts, extractHeadings, extractVideoRefs } from "@/lib/content";
import { mdxComponents } from "@/lib/content/mdx-components";
import { ArticleLayout } from "@/components/content";
import StructuredData from "@/components/content/StructuredData";
import { SiteBreadcrumbs } from "@/components/layout/SiteBreadcrumbs";
import { openGraphBase } from "@/lib/openGraphBase";
import { MDX_OPTIONS } from "./mdxOptions";
import { rehypeCorrections } from "./rehypeCorrections";
import type { ContentType } from "./types";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export function createContentDetailPage(type: ContentType) {
  // A draft (`published: false`) has no page: it isn't listed here, and with
  // `dynamicParams = false` its address answers 404. It had rendered at its
  // URL while hidden from every list.
  function generateStaticParams() {
    return getPostSlugs(type)
      .filter((slug) => getPostBySlug(type, slug)?.meta.published)
      .map((slug) => ({ slug }));
  }

  async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const post = getPostBySlug(type, slug);
    // The route files export `dynamicParams = false`, which answers a junk
    // slug with a real 404 and no render - that is the load-bearing half.
    // This throw is the backstop for a route that forgets the export, and it
    // only sets the status when no loading boundary sits above the segment
    // (with one, Next streams a 200 before any page code runs - measured).
    if (!post || !post.meta.published) notFound();

    // What a shared link shows is the route's own card (opengraph-image.tsx beside the page, lib/content/og-image.tsx):
    // the header picture with the title on a band under it, as a JPEG under WhatsApp's ceiling. So `images` stays
    // unset on both surfaces and Next merges that card in; X inherits it from Open Graph. Google Discover reads the
    // header's own 16x9, 4x3 and 1x1 copies, with no words on them, from the Article's structured data (seo.ts).
    return {
      title: post.meta.seoTitle ?? post.meta.title,
      description: post.meta.seoDescription ?? post.meta.description,
      alternates: { canonical: `/${type}/${slug}` },
      openGraph: (() => {
        // CRITICAL: omit `images`, so Next.js can merge the per-slug file-based opengraph-image.tsx at this
        // route segment. Next 16.4.6 (node_modules/next/dist/lib/metadata/metadata-resolution-primitives.js,
        // mergeStaticMetadata) skips
        // the file-based image merge whenever `source.openGraph.hasOwnProperty('images')`
        // is true — and that’s exactly what would happen if we spread
        // `openGraphBase` (which carries a default image) verbatim.
        const { images: _omitImagesForPerSlugOG, ...ogBaseNoImages } = openGraphBase;
        return {
          ...ogBaseNoImages,
          type: "article",
          title: post.meta.title,
          description: post.meta.description,
          url: `/${type}/${slug}`,
          publishedTime: post.meta.date,
          modifiedTime: post.meta.updated ?? post.meta.date,
          authors: [post.meta.author],
          tags: post.meta.tags,
        };
      })(),
      // Segment-level and without images, so the root layout's twitter.images doesn't win: X takes the card
      // from Open Graph, as the entity pages' cards do (lib/entityPage.ts).
      twitter: {
        card: "summary_large_image",
        title: post.meta.title,
        description: post.meta.description,
      },
    };
  }

  async function Page({ params }: PageProps) {
    const { slug } = await params;
    const post = getPostBySlug(type, slug);
    if (!post || !post.meta.published) notFound();

    const related = getRelatedPosts({ slug, type, meta: post.meta });
    const steps = type === "guides" ? extractHeadings(post.content) : undefined;
    const videos = extractVideoRefs(post.content);

    return (
      <>
        {/* The layout's bar steps aside on article paths; this one ends on the
            title, in the same place (no data rail on an article). */}
        <SiteBreadcrumbs pageName={post.meta.title} />
        <StructuredData
          type={type}
          slug={slug}
          meta={post.meta}
          steps={steps}
          videos={videos.length > 0 ? videos : undefined}
        />
        <ArticleLayout meta={post.meta} type={type} slug={slug} related={related} answer={await articleAnswer(type, slug)}>
          <MDXRemote
            source={post.content}
            components={mdxComponents}
            options={
              type === "changelog" && slug === "corrections"
                ? { ...MDX_OPTIONS, mdxOptions: { ...MDX_OPTIONS.mdxOptions, rehypePlugins: [...MDX_OPTIONS.mdxOptions.rehypePlugins, rehypeCorrections] } }
                : MDX_OPTIONS
            }
          />
        </ArticleLayout>
      </>
    );
  }

  return { generateStaticParams, generateMetadata, Page };
}
