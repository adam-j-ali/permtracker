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
  headingClass = "text-2xl",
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
      title={
        <h2 id={headingId} className={cn("min-w-0 font-heading font-bold leading-tight", headingClass)}>
          {title}
          {/* Drawn by the stylesheet, so the heading's own words stay the heading's. */}
          <span data-line={line} className="mt-1 block font-sans text-base font-normal leading-snug opacity-80 after:content-[attr(data-line)] sm:hidden" />
        </h2>
      }
    >
      {children}
    </PhoneFold>
  );
}
