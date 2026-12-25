/**
 * ContentHero
 *
 * The top of the guides, blog and changelog listings: the same heading, summary
 * and spacing as every other page's top, plus how many articles the list holds.
 *
 * It used to carry a type badge in capitals, a faded stock picture behind the
 * text, a parallax grid and two decorative squares, and a lighter heading than
 * the rest of the site. The listing below is the content; the top says what it is.
 */

import type { ContentType } from "@/lib/content/types";
import { CONTENT_TYPE_CONFIG } from "@/lib/content/types";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";

/** What one post of a kind is called in its count; anything else is an article. */
const NOUN: Partial<Record<ContentType, string>> = { changelog: "update", guides: "guide" };

/** Each list's own picture. */
const PICTURE = { guides: "books", blog: "news", changelog: "date" } as const satisfies Record<ContentType, string>;

interface ContentHeroProps {
  type: ContentType;
  /** Override the default title */
  title?: string;
  /** Override the default description */
  description?: string;
  /** Total post count to show */
  postCount?: number;
}

export default function ContentHero({ type, title, description, postCount }: ContentHeroProps) {
  const config = CONTENT_TYPE_CONFIG[type];
  return (
    // An ink band with a lime rule. Dark scoped, so every token inside reads as the dark theme in both themes.
    <section className="dark border-b-2 border-black bg-[#141414] text-foreground">
      <div className="mx-auto max-w-[1400px] px-4 pb-10 pt-10 sm:px-6 sm:pb-12 sm:pt-14">
        <PagePicture name={PICTURE[type]} />{" "}
        <span aria-hidden="true" className="block h-1.5 w-16 bg-primary" />
        <h1 className={`mt-5 ${PAGE_TITLE} text-white`}>{keepWhole(title ?? config.plural)}</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-soft">{keepWhole(description ?? config.description)}</p>
        {postCount !== undefined ? (
          <p className="mt-5">
            <span className="inline-flex items-center border-2 border-black bg-primary px-3 py-1 font-heading text-sm font-bold text-black shadow-[3px_3px_0_0_rgba(255,255,255,0.35)]">
              {postCount} {`${NOUN[type] ?? "article"}${postCount === 1 ? "" : "s"}`}
            </span>
          </p>
        ) : null}
      </div>
    </section>
  );
}
