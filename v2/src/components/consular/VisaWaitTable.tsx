"use client";

import { BellIcon } from "@phosphor-icons/react";

import { pickWaitFollow } from "@/components/consular/VisaWaitFollow";
import { FilterableStatTable, type CsvSpec, type StatColumn } from "@/components/tools/FilterableStatTable";
import { postSlug } from "@convex/lib/consularReport";
import { WAIT_COLUMNS, waitBarDays, waitPostCountry, waitWords, type WaitCell } from "@/lib/visaWaits";

/** One consulate's row: its wait for each kind of visa, keyed as `WAIT_COLUMNS` keys them. */
export interface PostWaits {
  post: string;
  cells: Partial<Record<string, WaitCell>>;
}

/**
 * Every consulate's wait for each kind of visa, as a list to search, sort and page.
 *
 * WHY IT'S PAGED. State's table holds about 240 consulates. Drawn whole it was fourteen phone screens inside a
 * scrolling box of its own, and finding one post meant scrolling through the rest. A reader comes for one consulate
 * or for the longest waits, so the list opens with a box to type the city in, starts at the longest work-visa
 * wait, sorts on any column, and shows a short page.
 *
 * A PHONE GETS EVERY FIGURE. It shows the consulate, work visas and the visitors' next appointment in columns, and
 * the other waits named under the consulate's name (`fold`). The visitor wait is the figure most people open this
 * page for, so nothing here is drawn for wide screens alone.
 */
export function VisaWaitTable({ posts, followable = false }: { posts: PostWaits[]; followable?: boolean }) {
  const columns: StatColumn<PostWaits>[] = [
    {
      key: "post",
      label: "Post (US embassy or consulate)",
      sortValue: (p) => p.post,
      render: (p) => (
        <>
          <span className="font-semibold">{p.post}</span>{" "}
          {followable ? (
            <button type="button" onClick={() => pickWaitFollow(postSlug(p.post))} className="link inline-flex min-h-11 min-w-11 items-center gap-1 text-sm">
              <BellIcon aria-hidden weight="bold" />
              Email me <span className="sr-only">when {p.post} changes</span>
            </button>
          ) : null}
        </>
      ),
    },
    ...WAIT_COLUMNS.map((col, i): StatColumn<PostWaits> => ({
      key: col.key,
      label: col.short,
      numeric: true,
      // A phone shows the work visas and the visitors' next appointment; the rest sit under the consulate's name.
      fold: !(i === 0 || col.key === "B1/B2|next"),
      // A cell with no figure sorts last either way, never as zero days.
      sortValue: (p) => {
        const c = p.cells[col.key];
        return c ? waitBarDays(c) : null;
      },
      render: (p) => {
        const c = p.cells[col.key];
        return (
          <span className={`tabular-nums sm:whitespace-nowrap ${c && waitBarDays(c) === null ? "text-muted-foreground" : ""}`}>
            {c ? waitWords(c) : "Not listed"}
          </span>
        );
      },
    })),
  ];
  const csv: CsvSpec<PostWaits> = {
    filename: "visa-wait-times.csv",
    header: ["consulate", ...WAIT_COLUMNS.map((c) => c.label)],
    row: (p) => [
      p.post,
      ...WAIT_COLUMNS.map((col) => {
        const c = p.cells[col.key];
        return c ? waitWords(c) : null;
      }),
    ],
  };
  return (
    <FilterableStatTable
      rows={posts}
      columns={columns}
      searchText={(p) => p.post}
      suggestText={(p) => p.post}
      searchPlaceholder="Mumbai, Manila, Ciudad Juárez…"
      // The longest wait for a work visa first: the table sorts high to low, and a name is found by typing it.
      initialSort={WAIT_COLUMNS[0].key}
      address=""
      caption="The wait for a visa interview at each U.S. embassy and consulate, by visa"
      noun="consulates"
      csv={csv}
      facets={[{ key: "country", label: "Country", value: (p) => waitPostCountry(p.post) }]}
      pageSize={25}
    />
  );
}
