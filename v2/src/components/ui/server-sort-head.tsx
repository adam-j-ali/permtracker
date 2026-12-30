import { IntentLink } from "@/components/ui/intent-link";
import { Fragment, type ReactNode } from "react";

import { SortMark } from "@/components/ui/sort-mark";
import { choiceVariants } from "@/components/ui/choice";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/**
 * The sort of a table drawn by the server and paged by its address (`?sort=since&dir=desc`), for lists whose every
 * order is read by the database over the whole list, never over the page on screen.
 *
 * Each column's header is a link to the same list in that column's order, from its first page: a new column opens in
 * its own direction (newest first for a date), the column in use turns around. Links, so a sort works before any
 * script runs and every order has its own address; `rel="nofollow"` keeps crawlers off orders of the same rows. The
 * header cell carries `aria-sort`, which a screen reader announces; each link is a 44px target with the site's one
 * sort mark.
 */
export interface ServerSortColumn {
  key: string;
  label: ReactNode;
  /** Newest or largest first on the first press. */
  descFirst?: boolean;
  /** The header cell's padding and alignment. */
  className?: string;
}

/** The direction a press on `column` asks for, given the list's sort now. */
function pressed(column: ServerSortColumn, sort: string, desc: boolean): boolean {
  return column.key === sort ? !desc : Boolean(column.descFirst);
}

export function ServerSortHead({
  columns,
  sort,
  desc,
  href,
  rowClassName,
}: {
  columns: readonly ServerSortColumn[];
  sort: string;
  desc: boolean;
  /** The list's address in `key`'s order, at its first page. */
  href: (key: string, desc: boolean) => string;
  rowClassName?: string;
}) {
  return (
    <thead>
      <tr className={rowClassName}>
        {columns.map((c) => {
          const on = c.key === sort;
          return (
            <Fragment key={c.key}>
              <th scope="col" aria-sort={on ? (desc ? "descending" : "ascending") : "none"} className={cn("px-4 py-0 font-semibold", c.className)}>
                <IntentLink
                  href={href(c.key, pressed(c, sort, desc))}
                  rel="nofollow"
                  scroll={false}
                  className={cn(
                    "inline-flex min-h-11 min-w-11 items-center gap-1 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-primary",
                    on && "underline",
                  )}
                >
                  {keepWhole(c.label)}
                  <SortMark dir={on ? (desc ? "desc" : "asc") : null} />
                </IntentLink>{" "}
              </th>
            </Fragment>
          );
        })}
      </tr>
    </thead>
  );
}

/**
 * The same orders as a row of choices, for a phone, where the list is drawn as cards with no header to press. The
 * order in use is `aria-current` and shows its direction; pressing it again turns it around.
 */
export function ServerSortChoices({
  columns,
  sort,
  desc,
  href,
  label,
  className,
}: {
  columns: readonly ServerSortColumn[];
  sort: string;
  desc: boolean;
  href: (key: string, desc: boolean) => string;
  /** What the row of orders is called ("Order the numbers"). */
  label: string;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={className}>
      <p className="text-sm font-semibold">Sort by</p>{" "}
      <ul className="mt-2 flex flex-wrap gap-2">
        {columns.map((c) => {
          const on = c.key === sort;
          return (
            <li key={c.key}>
              {" "}
              <IntentLink
                href={href(c.key, pressed(c, sort, desc))}
                rel="nofollow"
                scroll={false}
                aria-current={on ? "true" : undefined}
                className={choiceVariants({ on })}
              >
                {c.label}
                {on ? <span className="sr-only">{desc ? ", descending" : ", ascending"}</span> : null}
                <SortMark dir={on ? (desc ? "desc" : "asc") : null} />
              </IntentLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
