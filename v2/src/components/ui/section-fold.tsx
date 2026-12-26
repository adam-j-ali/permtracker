import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { PhoneFold } from "./phone-fold";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * A long part of a page that a phone lists by its heading and one line saying what's inside; open from a tablet up.
 * The content stays in the served HTML, and a link to the section it sits in opens it. `foldOnWide` shuts it on a
 * computer too, its line under the heading there as well.
 */
export function SectionFold({
  headingId,
  title,
  line,
  headingClass = "sm:text-2xl",
  foldOnWide = false,
  children,
}: {
  headingId: string;
  title: ReactNode;
  /** What's inside, with its key figure, so a reader knows without opening. A phone only, unless `foldOnWide`. */
  line: string;
  headingClass?: string;
  /** Shut on a computer too, the line under the heading there as well: for detail below a page's answer. */
  foldOnWide?: boolean;
  children: ReactNode;
}) {
  return (
    <PhoneFold
      anchored
      row
      shutOn={foldOnWide ? "both" : "phone"}
      className={foldOnWide ? "sm:mt-6 sm:border-b-2 sm:border-border sm:[&>summary]:py-2" : undefined}
      title={
        <hgroup className="min-w-0 flex-1">
          <h2 id={headingId} className={cn(SECTION_TITLE, headingClass)}>
            {title}
          </h2>{" "}
          <p className={cn("mt-1 text-base leading-snug text-soft", !foldOnWide && "sm:hidden")}>{line}</p>
        </hgroup>
      }
    >
      {children}
    </PhoneFold>
  );
}
