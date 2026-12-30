/**
 * The top of an update post: what you can now do, in one sentence, and a button straight to it, beside the site's big
 * colour picture of it (under the button on a phone). A mouse moves one part of the picture. Who wrote it and when
 * sit under the button, small: a reader came for the thing itself.
 */

import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { BoldPicture, pictureGround } from "@/components/ui/bold-picture";
import { BUTTON_WRAPS, buttonVariants } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import type { BoldPictureName } from "@/lib/boldPictures";
import type { PostMeta } from "@/lib/content/types";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";

export function UpdateHeader({ meta, picture }: { meta: PostMeta; picture: BoldPictureName }) {
  const revised = meta.updated && meta.updated !== meta.date ? meta.updated : null;
  return (
    <header className="border-b-2 border-border bg-card">
      <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-8 px-4 pb-10 pt-8 sm:px-6 sm:pt-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:items-center lg:gap-14 [&>*]:min-w-0">
        <div>
          <h1 className={PAGE_TITLE}>{keepWhole(meta.title)}</h1>{" "}
          <p className="article-description mt-4 max-w-xl text-lg leading-relaxed text-soft" data-answer="">{keepWhole(meta.description)}</p>{" "}
          {meta.href && meta.action ? (
            <Link href={meta.href} className={cn(buttonVariants({ size: "lg" }), BUTTON_WRAPS, "mt-6")}>
              {keepWhole(meta.action)}
            </Link>
          ) : null}{" "}
          <p className="mt-6 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            <IntentLink href="/editorial-standards" className="link inline-flex min-h-11 items-center">
              {meta.author}
            </IntentLink>{" "}
            <span>
              <time dateTime={meta.date}>{longDate(meta.date)}</time>
              {revised ? (
                <>
                  , updated <time dateTime={revised}>{longDate(revised)}</time>
                </>
              ) : null}
            </span>
          </p>
        </div>{" "}
        <div className="border-2 border-foreground bg-(--ground) p-4 shadow-hard dark:bg-(--ground-dark) sm:p-8" style={pictureGround(picture)}>
          <BoldPicture name={picture} eager className="mx-auto max-w-md" />
        </div>
      </div>
    </header>
  );
}
