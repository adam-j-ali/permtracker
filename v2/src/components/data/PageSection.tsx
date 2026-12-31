import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * A main section of a page: a heavy ink rule (the original's border-t-4), a
 * lime tab where the rule meets the heading, the heading, a short line under
 * it, then the content. The rule is what separates one part of a page from
 * the next (round 2, Oct 15 2026).
 */
export function PageSection({
  title,
  lede,
  id,
  aside,
  children,
  className,
  foldOnPhone = false,
  foldLine,
  foldOnWide = false,
  bare = false,
}: {
  title: ReactNode;
  /** One sentence under the heading saying what the section shows. */
  lede?: ReactNode;
  id?: string;
  /** Beside the heading on wide screens: a headline figure or a link. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  /** On a phone the heading opens the part, shut until then: for what sits below a page's answer. */
  foldOnPhone?: boolean;
  /** With `foldOnPhone`: what's inside, under the closed heading. Drawn by the stylesheet, so the heading's words stay its own. */
  foldLine?: string;
  /** With `foldOnPhone` and a `foldLine`: shut on a computer too, its line under the heading there as well. */
  foldOnWide?: boolean;
  /** Inside a part that already shows this title: the heading is for a screen reader, with no rule or gap of its own. */
  bare?: boolean;
}) {
  const headingId = id ? `${id}-title` : undefined;
  const lined = foldOnPhone && Boolean(foldLine);
  const heading = (
    <h2 id={headingId} className={SECTION_TITLE}>
      {keepWhole(title)}
    </h2>
  );
  const body = (
    <>
      {lede ? <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">{keepWhole(lede)}</p> : null}{" "}
      <div className="mt-5">{children}</div>
    </>
  );
  if (bare) {
    return (
      <section id={id} aria-labelledby={headingId} className="scroll-mt-24">
        <h2 id={headingId} className="sr-only">
          {keepWhole(title)}
        </h2>{" "}
        {body}
      </section>
    );
  }
  return (
    <section id={id} aria-labelledby={headingId} className={cn("relative mt-10 border-t-4 border-border pt-6 sm:mt-14 sm:pt-7", lined && "max-sm:mt-3 max-sm:border-t-0 max-sm:pt-0", className)}>
      <span aria-hidden="true" className={cn("absolute -top-1 left-0 h-1 w-16 bg-primary", lined && "max-sm:hidden")} />
      {foldOnPhone ? (
        <PhoneFold
          anchored
          row={lined}
          shutOn={lined && foldOnWide ? "both" : "phone"}
          title={
            lined ? (
              <hgroup className="min-w-0 flex-1">
                {heading}{" "}
                <p className={cn("mt-1 text-base leading-snug text-soft", !(lined && foldOnWide) && "sm:hidden")}>{foldLine ? keepWhole(foldLine) : null}</p>
              </hgroup>
            ) : (
              heading
            )
          }
        >
          {aside ?? null}
          {body}
        </PhoneFold>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            {heading}{" "}
            {aside ?? null}
          </div>{" "}
          {body}
        </>
      )}
    </section>
  );
}
