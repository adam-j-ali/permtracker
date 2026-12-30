"use client";

import { Fragment, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";

// One line, deliberately: no-server-only-in-client.test.ts checks each import line on its own.
import type { Debarment, DebarmentPhase, DebarmentProgram } from "@/lib/db/debarments";
import { DidYouMean } from "@/components/search/DidYouMean";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { formatInt } from "@/lib/format";
import { debarredDays, isPermanent } from "@/lib/debarred";
import { hasEveryWord, rankFuzzy } from "@/lib/fuzzy";
import { readTableView, tableViewPatch, type TableAddressShape, type TableView } from "@/lib/lists/tableAddress";
import { LIST_SIZE_OPTIONS, Pagination, usePagedRows, useTableAddress, writeQuery } from "@/components/ui/pagination";
import { ChoiceRow } from "@/components/ui/choice-row";
import { keepWhole } from "@/components/ui/keep-whole";
import { PhonePart } from "@/components/ui/phone-part";
import { BarRows } from "@/components/data/BarRows";
import { CARD_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

export type DebarmentView = Debarment & { phase: DebarmentPhase };

export interface ProgramSection {
  program: DebarmentProgram;
  label: string;
  /** DOL's own list for the program. */
  sourceUrl: string;
  /** The sentence for a program with nothing listed. */
  emptyNote: string;
}

export type DebarmentStatus = "" | DebarmentPhase;
export type DebarmentSort = "start" | "end" | "name";

export interface DebarmentQuery {
  text: string;
  status: DebarmentStatus;
  type: string;
  sort: DebarmentSort;
}

/** "2026-09-11" to "Sep 11, 2026"; anything else prints as given. */
const CONTROL =
  `mt-1 block w-full ${FIELD_BOX}`;
const LABEL = "block text-sm font-bold";

const STATUS_CHOICES: readonly { value: DebarmentStatus; label: string }[] = [
  { value: "", label: "Any" },
  { value: "in-force", label: "In force" },
  { value: "upcoming", label: "Ordered, not started" },
  { value: "ended", label: "Ended" },
];
const SORT_CHOICES: readonly { value: DebarmentSort; label: string }[] = [
  { value: "start", label: "Newest bar first" },
  { value: "end", label: "Ending soonest first" },
  { value: "name", label: "Name, A to Z" },
];

/**
 * THE VIEW IN THE ADDRESS, in the shared list names (src/lib/lists/tableAddress.ts): the search (`q`), the status, who
 * was barred and the order for every list (`?q=acme&status=in-force&sort=name`), and each program's page and rows a
 * page under its own name (`h2a-page=3`). A reload, a shared link and Back keep the view; a value the lists don't have
 * opens them unfiltered. Each order carries its own direction, so `dir` only follows it.
 */
const VIEW: TableAddressShape = {
  prefix: "",
  sortKeys: SORT_CHOICES.map((c) => c.value),
  descFirst: (key) => key === "start",
  facetKeys: ["status", "type"],
  sizes: [],
  initialSort: "start",
  initialDesc: true,
};
const PROGRAMS: readonly DebarmentProgram[] = ["perm", "h1b", "h2a", "h2b"];
const listShape = (program: DebarmentProgram): TableAddressShape => ({
  prefix: program,
  sortKeys: [],
  descFirst: () => false,
  facetKeys: [],
  sizes: LIST_SIZE_OPTIONS,
  initialSort: "",
  initialDesc: false,
});
const LIST: Record<DebarmentProgram, TableAddressShape> = {
  perm: listShape("perm"),
  h1b: listShape("h1b"),
  h2a: listShape("h2a"),
  h2b: listShape("h2b"),
};
/** Every program's list back at its first page: a new search, filter or order starts each one there. */
const FIRST_PAGES: Record<string, string | null> = Object.assign({}, ...PROGRAMS.map((p) => tableViewPatch({ page: 0 }, LIST[p])));
/** The search box's longest text. */
const TEXT_MAX = 120;

/**
 * The rows a query keeps, in the order it asks for. Searched across the name,
 * the place, the violation and the citation, because "is my sponsor on here"
 * is asked by name and "who was barred for failing an audit" by violation.
 */
export function filterDebarments(rows: readonly DebarmentView[], q: DebarmentQuery): DebarmentView[] {
  const kept = rows.filter(
    (d) =>
      (!q.status || d.phase === q.status) &&
      (!q.type || d.entityType === q.type) &&
      hasEveryWord(q.text, [d.entity, d.location, d.violation, d.citation]),
  );
  const by: Record<DebarmentSort, (a: DebarmentView, b: DebarmentView) => number> = {
    start: (a, b) => b.startDate.localeCompare(a.startDate) || a.entity.localeCompare(b.entity),
    end: (a, b) => a.endDate.localeCompare(b.endDate) || a.entity.localeCompare(b.entity),
    name: (a, b) => a.entity.localeCompare(b.entity) || b.startDate.localeCompare(a.startDate),
  };
  return [...kept].sort(by[q.sort]);
}

function Row({ d, off = false, phoneOff }: { d: DebarmentView; off?: boolean; /** Hides it on a phone's first page. */ phoneOff?: string }) {
  // An ENDED debarment is history and is dimmed. An UPCOMING one is not: it is
  // a live warning about a sponsor who is about to be barred, so it keeps full
  // contrast and says so.
  return (
    <li
      hidden={off}
      className={`grid grid-cols-1 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_11rem_minmax(0,14rem)] sm:gap-x-4 lg:grid-cols-[minmax(0,1fr)_16rem_minmax(0,14rem)] ${d.phase === "ended" ? "text-muted-foreground" : ""} ${phoneOff ?? ""}`}
    >
      <div>
        <span className="font-bold">{d.entity}</span>{" "}
        {d.entityType ? <span className="text-sm text-muted-foreground">{d.entityType}</span> : null}
        {d.location ? <span className="text-sm text-muted-foreground">{d.entityType ? ", " : null}{d.location}</span> : null}
      </div>{" "}
      <div className="font-mono text-sm tabular-nums">
        {debarredDays(d.startDate, d.endDate)}
        {d.phase === "ended" ? " (ended)" : null}
        {/* The start date is already the first half of this cell, so the
            label says the STATE rather than repeating it. */}
        {d.phase === "upcoming" ? <span className="font-bold text-foreground"> (not started)</span> : null}
      </div>{" "}
      <div className="text-sm">
        {d.violation ?? ""}
        {d.citation ? <span className="text-muted-foreground">{d.violation ? ", " : null}{d.citation}</span> : null}
      </div>
    </li>
  );
}

/** A list this long gets its shape drawn above it: how many of the listed bars end in each year. */
const DRAWN_FROM = 6;

/** The bars with no last day, after every year (a letter sorts after a digit). */
const PERMANENT_ROW = "Permanent";

function EndYears({ list, label }: { list: DebarmentView[]; label: string }) {
  const counts = new Map<string, number>();
  for (const d of list) {
    const year = isPermanent(d.endDate) ? PERMANENT_ROW : d.endDate.slice(0, 4);
    counts.set(year, (counts.get(year) ?? 0) + 1);
  }
  if (list.length < DRAWN_FROM || counts.size < 2) return null;
  // The year most of them end, for the line a phone shows over the closed bars.
  const [year, most] = [...counts].filter(([y]) => y !== PERMANENT_ROW).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]!;
  return (
    <PhonePart title="The year they end" line={`${formatInt(most)} end in ${year}, the most of any year.`} className="mt-3">
      <div className="max-w-xl max-sm:pt-3">
        <p className="text-sm font-bold max-sm:sr-only">The year they end</p>{" "}
        <BarRows
          className="mt-2"
          label={`${label}: entries by the year the bar ends`}
          rows={[...counts.keys()].sort().map((y) => ({ key: y, label: y, value: counts.get(y)!, text: formatInt(counts.get(y)!), tone: "blue" as const }))}
        />
      </div>
    </PhonePart>
  );
}

/**
 * One program's entries, a page at a time: 25 on a wide screen for the first list and 10 for those below it, 10 on a phone, until the reader picks a size. The page
 * and the size live in the address under the program's name; a new search, filter or order starts it again at page 1.
 * Every entry stays in the HTML and the ones off the page are hidden, so the whole record is in the page for search
 * engines; the server's first page hides past a phone's ten there.
 */
function ProgramList({ program, list, label, wide }: { program: DebarmentProgram; list: DebarmentView[]; label: string; wide: number }) {
  const top = useRef<HTMLDivElement>(null);
  const { view, setView } = useTableAddress(LIST[program]);
  const pg = usePagedRows(list, { wide, place: { page: view.page, per: view.per, set: setView } });
  return (
    <div ref={top} className="scroll-mt-28">
      <EndYears list={list} label={label} />{" "}
      <ul className="mt-3 divide-y divide-border border-y-2 border-border">
        {list.map((d, i) => (
          <Fragment key={`${d.program}-${d.entity}-${d.startDate}`}>
            {" "}
            <Row d={d} off={!pg.on(i)} phoneOff={pg.hide(i)} />
          </Fragment>
        ))}
      </ul>{" "}
      <Pagination
        page={pg.page}
        pageCount={pg.pageCount}
        onPage={pg.setPage}
        total={list.length}
        perPage={pg.perPage}
        noun="entries"
        label={`Pages of ${label}`}
        scrollTo={top}
        per={pg.per}
        className="mt-5"
      />
    </div>
  );
}

/**
 * Every list, searchable and filterable, still grouped by program as DOL
 * publishes them. With JavaScript off the server-rendered lists are the whole
 * record, so nothing is hidden behind a control.
 */
export function DebarmentBrowser({ rows, sections }: { rows: DebarmentView[]; sections: ProgramSection[] }) {
  const id = useId();
  const { view } = useTableAddress(VIEW);
  const types = useMemo(
    () => [...new Set(rows.map((d) => d.entityType).filter((t): t is string => !!t))].sort(),
    [rows],
  );
  // The search filters as it's typed; the address takes it once typing settles, in place, and gives it back on a link
  // or Back. The last text written is remembered, so its own echo never overwrites a keystroke made since.
  const [text, setText] = useState("");
  const wrote = useRef<string | null>(null);
  const takeAddressText = useEffectEvent((asked: string) => {
    if (asked === wrote.current) {
      wrote.current = null;
      return;
    }
    if (asked !== text.trim()) setText(asked.slice(0, TEXT_MAX));
  });
  useEffect(() => takeAddressText(view.q), [view.q]);
  useEffect(() => {
    const t = setTimeout(() => {
      const settled = text.trim();
      if (settled === readTableView(window.location.search, VIEW).q) return;
      wrote.current = settled;
      writeQuery({ ...tableViewPatch({ q: settled }, VIEW), ...FIRST_PAGES }, { replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [text]);
  const status = STATUS_CHOICES.find((c) => c.value === view.facets.status)?.value ?? "";
  const type = types.includes(view.facets.type ?? "") ? (view.facets.type ?? "") : "";
  const sort = view.sort as DebarmentSort;
  const q: DebarmentQuery = useMemo(() => ({ text, status, type, sort }), [text, status, type, sort]);
  /** A pick, as a step in the history: every list starts again at its first page. */
  const pick = (next: Partial<TableView>) => writeQuery({ ...tableViewPatch(next, VIEW), ...FIRST_PAGES });
  const shown = useMemo(() => filterDebarments(rows, q), [rows, q]);
  const narrowed = q.text.trim() !== "" || q.status !== "" || q.type !== "";

  return (
    <>
      <div className="mt-8 grid grid-cols-1 gap-3 bg-tint p-4 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0 border-2 border-border">
        {/* Around the label, so the list under the box is never read as part of the box's name. */}
        <RecentSearchesField
          record="filter"
          value={q.text}
          onRestore={setText}
          restoreFromUrl
          className="lg:col-span-2"
        >
          <label className="block" htmlFor={`${id}-q`}>
            <span className={LABEL}>Search the lists</span>{" "}
            <input
              id={`${id}-q`}
              type="search"
              value={q.text}
              maxLength={120}
              autoComplete="off"
              placeholder="Name, place or violation"
              onChange={(e) => setText(e.target.value)}
              className={CONTROL}
            />
          </label>
        </RecentSearchesField>{" "}
        {/* Four statuses and three orders, each one tap, the one in use lime. */}
        <ChoiceRow
          className="sm:col-span-2"
          label="Status today"
          labelClassName={LABEL}
          options={STATUS_CHOICES}
          value={q.status}
          onChange={(v) => pick({ facets: { status: v, type } })}
        />{" "}
        <ChoiceRow
          className="sm:col-span-2 lg:col-span-3"
          label="Order"
          labelClassName={LABEL}
          options={SORT_CHOICES}
          value={q.sort}
          onChange={(v) => pick({ sort: v, desc: VIEW.descFirst(v) })}
        />{" "}
        {types.length > 1 ? (
          <label className="block" htmlFor={`${id}-type`}>
            <span className={LABEL}>Who was barred</span>{" "}
            <select
              id={`${id}-type`}
              value={q.type}
              onChange={(e) => pick({ facets: { status, type: e.target.value } })}
              className={CONTROL}
            >
              <option value="">{"Anyone "}</option>
              {types.map((t) => (
                <option key={t} value={t}>
                  {`${t} `}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>{" "}
      {narrowed ? (
        <p className="mt-3 text-base text-soft" role="status">
          {shown.length === 0
            ? "Nothing on DOL's lists matches that. Try part of the name: DOL prints each entity its own way."
            : `${formatInt(shown.length)} of ${formatInt(rows.length)} entries match.`}
        </p>
      ) : null}
      {shown.length === 0 && q.text.trim().length >= 3 ? (
        <DidYouMean
          className="mt-3"
          suggestions={[...new Set(rankFuzzy(q.text, rows, (d) => d.entity, { limit: 8 }).map((r) => r.item.entity))]
            .slice(0, 5)
            .map((name) => ({ label: name, onPick: () => setText(name) }))}
        />
      ) : null}
      {sections.map((s) => {
        const all = rows.filter((d) => d.program === s.program);
        const list = shown.filter((d) => d.program === s.program);
        if (narrowed && list.length === 0) return null;
        return (
          <Fragment key={s.program}>
            {" "}
            <section className="mt-10">
              <h2 className={CARD_TITLE}>{keepWhole(s.label)}</h2>{" "}
              <p className="mt-1 text-sm text-muted-foreground">
                {all.length === 0
                  ? `${s.emptyNote} `
                  : `${formatInt(all.filter((d) => d.phase === "in-force").length)} in force, ${formatInt(all.length)} listed${narrowed ? `, ${formatInt(list.length)} shown` : ""}. `}
                <a href={s.sourceUrl} className="link" rel="noopener" target="_blank">
                  DOL&apos;s list
                </a>
              </p>{" "}
              {list.length > 0 ? (
                <ProgramList program={s.program} list={list} label={s.label} wide={s === sections[0] ? 25 : 10} />
              ) : null}
            </section>
          </Fragment>
        );
      })}
    </>
  );
}
