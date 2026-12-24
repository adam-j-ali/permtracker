import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { PhoneFold } from "./phone-fold";

/**
 * A long part of a page that a phone lists by its heading and one line saying what's inside; open from a tablet up.
 * The content stays in the served HTML, and a link to the section it sits in opens it.
 */
export function SectionFold({
  headingId,
  title,
  line,
  headingClass = "sm:text-2xl",
  children,
}: {
  headingId: string;
  title: ReactNode;
  /** What's inside, with its key figure, so a reader knows without opening. A phone only. */
  line: string;
  headingClass?: string;
  children: ReactNode;
}) {
  return (
    <PhoneFold
      anchored
      className="max-sm:mt-3 max-sm:border-b-2 max-sm:border-border"
      title={
        <hgroup className="min-w-0 flex-1 max-sm:py-2">
          <h2 id={headingId} className={cn("font-heading text-lg font-bold leading-tight", headingClass)}>
            {title}
          </h2>{" "}
          <p className="mt-1 text-base leading-snug text-soft sm:hidden">{line}</p>
        </hgroup>
      }
    >
      {children}
    </PhoneFold>
  );
}
