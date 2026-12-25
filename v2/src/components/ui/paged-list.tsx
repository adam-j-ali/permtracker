"use client";

import { useRef, type ReactNode } from "react";

import { LIST_SIZE_OPTIONS, Pagination, useNarrowScreen, usePagedRows } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";

/**
 * A list the browser already holds, one page at a time with the shared pager under it: 25 rows on a wide screen, 10
 * on a phone, until the reader picks 10, 25, 50 or 100. For lists that load after the page does (the admin panels,
 * the signed-in app): a public list drawn on the server keeps every row in its HTML with `ListPages` or `PagedTable`
 * instead, so crawlers and the no-script reader get them all.
 *
 * `render` draws one item as the list's own child (an `<li>`, or whatever `as` holds); `i` is its place in `items`.
 */
export function PagedList<T>({
  items,
  render,
  noun,
  label,
  as = "ul",
  listClassName,
  className,
  phonePerPage,
}: {
  items: readonly T[];
  render: (item: T, i: number) => ReactNode;
  /** What the list holds, plural ("reviews"): the pager says "1 to 25 of 86 reviews". */
  noun: string;
  /** The pager's accessible name, for a page with more than one paged list. */
  label?: string;
  as?: "ul" | "ol" | "div" | "tbody";
  listClassName?: string;
  className?: string;
  /** A phone's page, for rows too tall for ten; the size is offered on a narrow screen only. */
  phonePerPage?: number;
}) {
  const top = useRef<HTMLDivElement>(null);
  const narrow = useNarrowScreen();
  const pg = usePagedRows(
    items,
    phonePerPage === undefined ? undefined : { narrow: phonePerPage, options: narrow ? [phonePerPage, ...LIST_SIZE_OPTIONS] : LIST_SIZE_OPTIONS },
  );
  if (items.length === 0) return null;
  const List = as;
  return (
    <div ref={top} className={cn("scroll-mt-24", className)}>
      <List className={listClassName}>
        {pg.shown.map((item, k) => render(item, pg.start + k))}
      </List>{" "}
      <Pagination
        page={pg.page}
        pageCount={pg.pageCount}
        onPage={pg.setPage}
        total={items.length}
        perPage={pg.perPage}
        noun={noun}
        label={label}
        scrollTo={top}
        per={pg.per}
        className="mt-4"
      />
    </div>
  );
}
