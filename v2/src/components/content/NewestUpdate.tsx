import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { BoldPicture, pictureGround } from "@/components/ui/bold-picture";
import { BUTTON_WRAPS, buttonVariants } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import type { PostSummary } from "@/lib/content/types";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";

/** The newest update, big, above the dated list: its picture, what you can now do, and the button to it. */
export function NewestUpdate({ post }: { post: PostSummary }) {
  const { meta, slug } = post;
  if (!meta.picture) return null;
  return (
    <section id={slug} aria-labelledby="newest-update" className="scroll-mt-24 mx-auto max-w-[1400px] px-4 pt-8 sm:px-8 sm:pt-10">
      <div className="grid grid-cols-1 border-2 border-foreground bg-card shadow-hard md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] [&>*]:min-w-0">
        <div className="flex items-center border-b-2 border-foreground bg-(--ground) p-6 dark:bg-(--ground-dark) md:border-b-0 md:border-r-2" style={pictureGround(meta.picture)}>
          <BoldPicture name={meta.picture} eager className="mx-auto w-full max-w-60 md:max-w-xs" />
        </div>{" "}
        <div className="flex flex-col items-start justify-center p-5 sm:p-8">
          <h2 id="newest-update" className={SECTION_TITLE}>
            <IntentLink href={`/changelog/${encodeURIComponent(slug)}`} className="hover-underline">
              {keepWhole(meta.title)}
            </IntentLink>
          </h2>{" "}
          <p className="mt-3 max-w-xl text-base leading-relaxed text-soft" data-answer="">{keepWhole(meta.description)}</p>{" "}
          {meta.href && meta.action ? (
            <Link href={meta.href} className={cn(buttonVariants(), BUTTON_WRAPS, "mt-5")}>
              {keepWhole(meta.action)}
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
