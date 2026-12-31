"use client";

import { useCallback, useMemo, useState, useSyncExternalStore, type RefObject } from "react";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";

import { choiceVariants } from "@/components/ui/choice";
import { ChoiceRow } from "@/components/ui/choice-row";
import { cn } from "@/lib/utils";
import { readTableView, tableViewPatch, type TableAddressShape, type TableView } from "@/lib/lists/tableAddress";
import { clampPage, pageItems } from "@/lib/pageItems";

/**
 * Numbered pages for a list held in full on the page (articles, a letter of names, notices). Long lists page rather
 * than scroll without end, everywhere (the owner's call, Oct 21 2026).
 *
 * - The page lives in the address (`?page=3`), so a reload, a shared link and the Back button all land on it.
 *   The server renders page 1; the browser moves to the address's page as it starts.
 * - Previous, the page numbers with gaps, Next. On a phone, Previous, "Page 3 of 8" and Next.
 * - A press brings the top of the list back into view when it has scrolled out above, as Pager does.
 * - Each control is 44px and says what it does to a screen reader; the current page is `aria-current`.
 *
 * Lists paged by the server with a cursor (the case browsers) keep Pager: a cursor can't jump to page 7.
 */


export { clampPage, pageItems };

const CHANGE = "pt:pagechange";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(CHANGE, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(CHANGE, onChange);
  };
}

/**
 * Some of the address's query (`?page=3&topic=queue`), read without useSearchParams so a prerendered page stays
 * whole. Server and first paint read nothing, so the prerendered HTML is the default view and hydration never
 * mismatches; the address's view follows at once. `update` changes several keys in one history entry (null removes).
 */
export function useQueryParam(key: string): [string, (updates: Record<string, string | null>) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => new URLSearchParams(window.location.search).get(key) ?? "",
    () => "",
  );
  const update = useCallback((updates: Record<string, string | null>) => writeQuery(updates), []);
  return [raw, update];
}

/** The address's whole query string ("?sort=wage&page=2"), read as useQueryParam reads one key: "" on the server. */
export function useQueryString(): string {
  return useSyncExternalStore(subscribe, () => window.location.search, () => "");
}

/**
 * Change several keys of the address in one step (null or "" removes one). Each change is a step in the history, so
 * Back undoes the reader's last pick; `replace` is for a change that isn't a step of its own (a search as it's typed,
 * a page number put back inside a list that got shorter).
 */
export function writeQuery(updates: Record<string, string | null>, { replace = false }: { replace?: boolean } = {}): void {
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(updates)) {
    if (v === null || v === "") url.searchParams.delete(k);
    else url.searchParams.set(k, v);
  }
  if (url.href !== window.location.href) {
    if (replace) window.history.replaceState(window.history.state, "", url.href);
    else window.history.pushState(window.history.state, "", url.href);
  }
  window.dispatchEvent(new Event(CHANGE));
}

/** The page in the address, 1 when absent (see useQueryParam). */
export function usePageParam(key = "page"): [number, (page: number) => void] {
  const [raw, update] = useQueryParam(key);
  const page = Number(raw) >= 1 ? Math.floor(Number(raw)) : 1;
  const set = useCallback((next: number) => update({ [key]: next <= 1 ? null : String(next) }), [key, update]);
  return [page, set];
}

/**
 * How many rows a page of a list holds: fewer on a phone, and the reader's own choice once they make one. Every
 * list shows a page sized for the screen, with a pager and this choice (a standing rule since Nov 11 2026).
 *
 * - With nothing chosen, a wide screen gets `wide` rows and a phone `narrow`: a row that is one line on a desktop
 *   is three or four on a phone, and 25 of them ran five screens.
 * - A choice lives in the address (`?per=50`), so a reload and a shared link keep it. Choosing starts the list
 *   from its first page.
 * - The server can't know the screen, so it renders `wide` rows. A host hides the rows past `narrow` on a phone
 *   with `narrowHidden(i)` until the browser has started, and nothing jumps: the phone never paints the long page.
 */
export const PER_PAGE_OPTIONS = [10, 25, 50, 100] as const;
const NARROW = "(max-width: 639px)";

function subscribeNarrow(onChange: () => void) {
  const m = window.matchMedia?.(NARROW);
  if (!m) return () => {};
  m.addEventListener("change", onChange);
  return () => m.removeEventListener("change", onChange);
}

/** Whether the screen is a phone's width. False on the server and for the first paint, so markup matches. */
export function useNarrowScreen(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia?.(NARROW).matches ?? false,
    () => false,
  );
}

/** The class that hides a server-rendered row a phone's shorter page leaves out, until the browser has started. */
export const NARROW_HIDDEN = "max-sm:hidden";

export interface PerPage {
  /** Rows on a page, now. */
  per: number;
  /** The reader picked this (it's in the address); false while it's the screen's default. */
  chosen: boolean;
  setPer: (per: number) => void;
  options: readonly number[];
  /** The class for row `i` (0-based) of a server-rendered page: hides the rows a phone's shorter page leaves out. */
  narrowHidden: (i: number) => string | undefined;
}

export function usePerPage({
  wide = 25,
  narrow = 10,
  options = PER_PAGE_OPTIONS,
  key = "per",
  pageKey = "page",
  address,
}: {
  wide?: number;
  narrow?: number;
  options?: readonly number[];
  key?: string;
  pageKey?: string;
  /** For a list that already keeps its picks in the address through Next's hooks: its own value and writer. */
  address?: { raw: string; update: (updates: Record<string, string | null>) => void };
} = {}): PerPage {
  const own = useQueryParam(key);
  const raw = address ? address.raw : own[0];
  const update = address ? address.update : own[1];
  const isNarrow = useNarrowScreen();
  const asked = options.includes(Number(raw)) ? Number(raw) : null;
  const setPer = useCallback((per: number) => update({ [key]: String(per), [pageKey]: null }), [key, pageKey, update]);
  return {
    per: asked ?? (isNarrow ? narrow : wide),
    chosen: asked !== null,
    setPer,
    options,
    narrowHidden: (i) => (asked === null && i >= narrow ? NARROW_HIDDEN : undefined),
  };
}

/** The page sizes a list read a page at a time offers. */
export const LIST_SIZE_OPTIONS = [10, 25, 50, 100] as const;

/** A list's sizes with a phone's own page among them: offered on a narrow screen alone, and once. */
export function sizesWithPhone(phonePerPage: number | undefined, narrow: boolean): readonly number[] {
  const own = narrow && phonePerPage !== undefined && !(LIST_SIZE_OPTIONS as readonly number[]).includes(phonePerPage);
  return own ? [phonePerPage, ...LIST_SIZE_OPTIONS] : LIST_SIZE_OPTIONS;
}

export interface ListSize {
  /** Rows to ask the server for, now. */
  size: number;
  /** The reader picked this; false while it's the screen's default. */
  picked: boolean;
  setSize: (size: number) => void;
  /** Back to the screen's default, as if nothing had been picked. */
  clear: () => void;
  options: readonly number[];
  /** The class for row `i` (0-based) of a page the server drew at the wide size: hides the rows past a phone's page. */
  narrowHidden: (i: number) => string | undefined;
}

/**
 * Rows a page for a list read from the server a page at a time (Previous and Next, no page numbers): `wide` on a
 * wide screen and `narrow` on a phone, until the reader picks a size.
 *
 * THE PICK LIVES IN THE COMPONENT, never the address. A list like this keeps its place as a cursor, which no link
 * carries, so a size in the address would be a link that opens on another page than the one it was copied from.
 * The caller sends `size` as the request's page size and goes back to its first page when it changes.
 */
export function useListSize({
  wide = 25,
  narrow = 10,
  options = LIST_SIZE_OPTIONS,
}: { wide?: number; narrow?: number; options?: readonly number[] } = {}): ListSize {
  const isNarrow = useNarrowScreen();
  const [picked, setPicked] = useState<number | null>(null);
  return {
    size: picked ?? (isNarrow ? narrow : wide),
    picked: picked !== null,
    setSize: setPicked,
    clear: () => setPicked(null),
    options,
    narrowHidden: (i) => (picked === null && i >= narrow ? NARROW_HIDDEN : undefined),
  };
}

/**
 * The page sizes worth offering for a list this long: each one shorter than the list, then "All" for the size that holds
 * it whole. 50, 100 and 200 say the same thing about 11 rows, and none of them says it.
 */
export function sizeChoices(options: readonly number[], total: number, per: number) {
  const all = per >= total ? per : options.filter((n) => n >= total).sort((a, b) => a - b)[0];
  return [
    ...options.filter((n) => n < total).map((n) => ({ value: String(n), label: String(n), ariaLabel: `${n} rows per page` })),
    ...(all === undefined ? [] : [{ value: String(all), label: "All", ariaLabel: `All ${total.toLocaleString("en-US")} on one page` }]),
  ];
}

/** "Rows per page" beside a Previous and Next pager, for `useListSize`. */
export function RowsPerPage({
  list,
  scrollTo,
  className,
}: {
  list: Pick<ListSize, "size" | "setSize" | "options">;
  /** The top of the list, brought back into view after a pick. */
  scrollTo?: RefObject<HTMLElement | null>;
  className?: string;
}) {
  return (
    <ChoiceRow
      label="Rows per page"
      labelClassName="block text-sm text-muted-foreground"
      className={className}
      options={list.options.map((n) => ({ value: String(n), label: String(n), ariaLabel: `${n} rows per page` }))}
      value={String(list.size)}
      onChange={(v) => {
        list.setSize(Number(v));
        showTop(scrollTo?.current);
      }}
    />
  );
}

/**
 * A table's view kept in the address (src/lib/lists/tableAddress.ts): its sort, filters, search, page and rows a page,
 * read whenever the address changes (a link, Back) and written as a step in the history, or in place with `replace`
 * for a change that isn't a step of its own. The server and the first paint read the table's own default view, so the
 * prerendered page stays whole and hydration never mismatches. `shape` must be a module constant.
 */
export function useTableAddress(shape: TableAddressShape): {
  view: TableView;
  setView: (next: Partial<TableView>, replace?: boolean) => void;
} {
  const text = useQueryString();
  const view = useMemo(() => readTableView(text, shape), [text, shape]);
  const setView = useCallback(
    (next: Partial<TableView>, replace = false) => writeQuery(tableViewPatch(next, shape), { replace }),
    [shape],
  );
  return { view, setView };
}

/** A paged list's place kept somewhere outside it, such as the address: its 0-based page, the size picked, and a writer. */
export interface PagedPlace {
  page: number;
  /** The rows a page the reader picked; null for the screen's default. */
  per: number | null;
  set: (next: { page?: number; per?: number | null }) => void;
}

/**
 * A page of rows the browser already holds, sized for the screen: 25 on a wide screen, 10 on a phone, until the
 * reader picks. The place is kept in the component, for a list that shares its page with another list whose page is
 * already in the address (`usePerPage` is the one that writes there), or, with `place`, wherever the caller keeps it
 * (a table's view in the address, `useTableAddress`).
 *
 * `hide(i)` is for the server's drawing of the first page, which is the wide one: it hides the rows a phone's page
 * leaves out until the browser starts.
 */
export function usePagedRows<T>(
  rows: readonly T[],
  sizes?: { wide?: number; narrow?: number; options?: readonly number[]; place?: PagedPlace },
) {
  const list = useListSize(sizes);
  const [own, setOwn] = useState(1);
  const isNarrow = useNarrowScreen();
  const place = sizes?.place;
  const narrow = sizes?.narrow ?? 10;
  const picked = place ? place.per !== null : list.picked;
  const size = place ? (place.per ?? (isNarrow ? narrow : (sizes?.wide ?? 25))) : list.size;
  const asked = place ? place.page + 1 : own;
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(asked, pageCount);
  const start = (page - 1) * size;
  const setPage = (p: number) => (place ? place.set({ page: p - 1 }) : setOwn(p));
  return {
    page,
    pageCount,
    setPage,
    /** The 0-based place of the page's first row in `rows`. */
    start,
    shown: rows.slice(start, start + size),
    /** Whether row `i` of `rows` is on this page, for a list that keeps every row in the page and hides the rest. */
    on: (i: number) => i >= start && i < start + size,
    perPage: size,
    /** The reader picked the size; false while it's the screen's default. */
    picked,
    /** A phone's default page, for a rule that hides the rest of a server-drawn first page there. */
    narrow,
    /** For `Pagination`'s `per`: a new size starts from the first page. */
    per: {
      per: size,
      options: list.options,
      setPer: (n: number) => {
        if (place) {
          place.set({ per: n, page: 0 });
          return;
        }
        list.setSize(n);
        setOwn(1);
      },
    },
    /** `i` counts from the top of the first page, which is also its place in `rows`. */
    hide: (i: number) => (page !== 1 ? undefined : place ? (picked || i < narrow ? undefined : NARROW_HIDDEN) : list.narrowHidden(i)),
  };
}

/** Bring a list's top into view if a press left it above the screen. */
export function showTop(top: HTMLElement | null | undefined) {
  if (!top || top.getBoundingClientRect().top >= 0) return;
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  top.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
}

export function Pagination({
  page,
  pageCount,
  onPage,
  total,
  perPage,
  noun = "items",
  label = "Pages",
  scrollTo,
  per,
  className,
}: {
  /** 1-based. */
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  /** How many items the list holds, for "13 to 24 of 86". */
  total?: number;
  perPage?: number;
  /** What the list holds, plural ("guides"). */
  noun?: string;
  /** The nav's accessible name, when a page has two paged lists. */
  label?: string;
  /** The top of the list; give it a `scroll-mt-*` clear of the header. */
  scrollTo?: RefObject<HTMLElement | null>;
  /** With it, the pager offers "Rows per page" (usePerPage). Left out where the list has fewer rows than the smallest page. */
  per?: Pick<PerPage, "per" | "setPer" | "options">;
  className?: string;
}) {
  // The choice is offered whenever the list is longer than the smallest page, on one page or many: someone who
  // picked 100 and got everything on one page still needs the way back.
  const smallest = per ? Math.min(...per.options) : 0;
  const rowsChoice =
    per && total !== undefined && total > smallest ? (
      <ChoiceRow
        label="Rows per page"
        labelClassName="block text-center text-sm text-muted-foreground"
        rowClassName="justify-center"
        options={sizeChoices(per.options, total, per.per)}
        value={String(per.per)}
        onChange={(v) => {
          per.setPer(Number(v));
          showTop(scrollTo?.current);
        }}
      />
    ) : null;
  if (pageCount <= 1) {
    // A list that fits shows itself: only one put on a single page by a bigger choice says so, beside the way back.
    return rowsChoice && total !== undefined ? (
      <div className={cn("flex flex-col items-center gap-3", className)}>
        <p className="text-sm text-muted-foreground">{`All ${total.toLocaleString("en-US")} ${noun}`}</p> {rowsChoice}
      </div>
    ) : null;
  }
  const go = (next: number) => {
    if (next === page || next < 1 || next > pageCount) return;
    onPage(next);
    showTop(scrollTo?.current);
  };
  const from = total !== undefined && perPage ? (page - 1) * perPage + 1 : null;
  const to = from !== null && total !== undefined && perPage ? Math.min(total, page * perPage) : null;
  const button = (on: boolean) => cn(choiceVariants({ on }), "min-w-11 px-3 tabular-nums");
  return (
    <nav aria-label={label} className={cn("flex flex-col items-center gap-3", className)}>
      {from !== null && to !== null && total !== undefined ? (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {`${from.toLocaleString("en-US")} to ${to.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} ${noun}`}
        </p>
      ) : null}{" "}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => go(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
          className={cn(button(false), "gap-1.5")}
        >
          <CaretLeftIcon aria-hidden="true" weight="bold" className="size-4" />
          <span className="hidden sm:inline">Previous</span>
        </button>{" "}
        <span className="text-sm font-semibold tabular-nums sm:hidden">{`Page ${page.toLocaleString("en-US")} of ${pageCount.toLocaleString("en-US")}`}</span>{" "}
        <ul className="hidden items-center gap-2 sm:flex">
          {pageItems(page, pageCount).map((item, i) =>
            item === "gap" ? (
              <li key={`gap-${i}`} aria-hidden="true" className="px-1 text-muted-foreground">
                …
              </li>
            ) : (
              <li key={item}>
                <button
                  type="button"
                  onClick={() => go(item)}
                  aria-current={item === page ? "page" : undefined}
                  aria-label={`Page ${item.toLocaleString("en-US")}${item === page ? ", this page" : ""}`}
                  className={button(item === page)}
                >
                  {item.toLocaleString("en-US")}
                </button>{" "}
              </li>
            ),
          )}
        </ul>{" "}
        <button
          type="button"
          onClick={() => go(page + 1)}
          disabled={page >= pageCount}
          aria-label="Next page"
          className={cn(button(false), "gap-1.5")}
        >
          <span className="hidden sm:inline">Next</span>
          <CaretRightIcon aria-hidden="true" weight="bold" className="size-4" />
        </button>
      </div>{" "}
      {rowsChoice}
    </nav>
  );
}
