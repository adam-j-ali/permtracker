/**
 * ArticleLayout
 *
 * Shared layout for individual article/post pages.
 * Two-column: content + sidebar (TOC).
 * Delegates animated sections to client components (ArticleHeader, ArticleSidebar).
 * MDX content renders as server components passed through as children.
 */

import type { PostMeta, ContentType, PostSummary } from "@/lib/content/types";
import { articleStage } from "@/lib/stageLinks";
import { answerHoldsBox } from "./ArticleAnswer";
import { ArticleCaseBox } from "./ArticleCaseBox";
import ArticleHeader from "./ArticleHeader";
import { UpdateHeader } from "./UpdateHeader";
import ArticleBody from "./ArticleBody";
import RelatedPosts from "./RelatedPosts";
import ContentCTA from "./ContentCTA";
import ReadingProgress from "./ReadingProgress";

interface ArticleLayoutProps {
  meta: PostMeta;
  type: ContentType;
  slug: string;
  related: PostSummary[];
  /** The answer under the title (articleAnswer). */
  answer?: React.ReactNode;
  children: React.ReactNode;
}

export default function ArticleLayout({
  meta,
  type,
  slug,
  related,
  answer,
  children,
}: ArticleLayoutProps) {
  const url = `/${type}/${slug}`;
  // The step the article is about: its top box and its end follow it (an I-485 guide never asks for a PERM case).
  const stage = articleStage(slug, meta.category, meta.href);

  return (
    <article>
      {/* A lime bar along the top of the screen that fills as the article is read. */}
      <ReadingProgress />
      {meta.picture ? <UpdateHeader meta={meta} picture={meta.picture} /> : <ArticleHeader meta={meta} type={type} answer={answer} />}
      {/* Guides and posts open with the case box, like every other page. A release note is for a different reader. */}
      {type === "changelog" || answerHoldsBox(type, slug) ? null : <ArticleCaseBox stage={stage} />}

      <ArticleBody title={meta.title} url={url}>
        {children}
      </ArticleBody>{" "}

      <ContentCTA stage={stage} url={url} />
      {related.length > 0 && <RelatedPosts posts={related} />}
    </article>
  );
}
