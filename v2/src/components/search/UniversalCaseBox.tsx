import type { ReactNode } from "react";

import { FindBox } from "@/components/search/FindBox";
import { NoNumber } from "@/components/tools/CaseLookupForm";
import { FIND_EXAMPLES } from "@/lib/search/findExamples";
import { cn } from "@/lib/utils";

/**
 * The one box for checking a case, wherever a page offers one (Dec 9 2026): a PERM case, a wage request, an LCA, a
 * USCIS receipt, an employer or a law firm, answered by /find, as on the home page. Under it, the finder for someone
 * without the number, for the page's own program, stays as it was.
 *
 * Pages whose box does one job keep their own form: the case and receipt status pages, which answer in place, and the
 * alerts page, whose box starts an alert.
 */
export function UniversalCaseBox({
  source,
  className,
  searchHref = "/case-search",
  searchLabel = "Search every filing by employer",
  program,
  flatFinder = false,
  boxed = false,
  more = [],
  employerName,
  footnote,
  note,
  initialValue,
}: {
  /** For the lookup event: which page's box sent it. */
  source: string;
  className?: string;
  searchHref?: string;
  searchLabel?: string;
  /** The program the no-number finder searches; PERM when left out. */
  program?: "perm" | "pwd" | "lca" | "seasonal";
  flatFinder?: boolean;
  boxed?: boolean;
  more?: ReadonlyArray<{ href: string; label: string }>;
  employerName?: string;
  footnote?: ReactNode;
  /** A line under the box that the page needs said (an index's own note). */
  note?: ReactNode;
  /** Words already in the box (the 404 page's). */
  initialValue?: string;
}) {
  return (
    <div className={cn(className)}>
      <FindBox examples={FIND_EXAMPLES} source={source} initialValue={initialValue} />{" "}
      {note ? <p className="mt-2 text-sm text-muted-foreground">{note}</p> : null}{" "}
      <NoNumber
        searchHref={searchHref}
        searchLabel={searchLabel}
        more={more}
        footnote={footnote}
        boxed={boxed}
        flatFinder={flatFinder}
        employerName={employerName}
        program={program}
        source={source}
      />
    </div>
  );
}
