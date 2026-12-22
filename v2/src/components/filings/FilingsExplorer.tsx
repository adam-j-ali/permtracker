"use client";

import Link from "next/link";
import { Fragment, useMemo, useRef, useState } from "react";

import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { choiceVariants } from "@/components/ui/choice";
import { Pagination, usePagedRows } from "@/components/ui/pagination";
import { SortMark } from "@/components/ui/sort-mark";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { useUrlPatch, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { FILINGS_FROM } from "@/lib/filingDay";
import {
  buckets,
  dayHref,
  FILING_PROGRAMS,
  fillDays,
  PERIODS,
  periodTotal,
  PROGRAM_NAMES,
  RANGE_MAX_DAYS,
  shiftDay,
  shortDay,
  shortMonth,
  type FilingDay,
  type PackedFilingDay,
  unpackFilingDays,
  type FilingProgram,
} from "@/lib/filingsByDay";
import { formatInt } from "@/lib/format";
import { followedPick } from "@/lib/step/pick";
import { readTableView, tableViewPatch, type TableAddressShape, type TableView } from "@/lib/lists/tableAddress";
import { longDate, shortDate, weekdayName } from "@convex/lib/months";
import { keepWhole } from "@/components/ui/keep-whole";
import { FoldedFigures, PhoneSortBox, sortWords } from "@/components/ui/phone-table";

/**
 * The daily filings for any program and any period since FY2020 (the owner's call, Nov 5 2026). The page carries the
 * last PAGE_WINDOW_DAYS; an older period is asked of /api/filings-by-day. Picks live in the
 * address (`?program=lca&period=custom&from=2024-01-01&to=2024-03-31`), so a view can be shared, and so do the day
 * table's sort, page and rows a page (`filings-sort`, `filings-dir`, `filings-page`, `filings-per`, the shared list
 * names, src/lib/lists/tableAddress.ts): the board's other tables keep theirs on the same page.
 */

type SortKey = "day" | "filed" | "waiting" | "fileOnly" | "mismatch";
const SORT_COLS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: "day", label: "Day", numeric: false },
  { key: "filed", label: "Filed", numeric: true },
  { key: "waiting", label: "Still waiting", numeric: true },
  { key: "fileOnly", label: "Only in DOL's files", numeric: true },
  { key: "mismatch", label: "Files give another day", numeric: true },
];
/** The columns a phone has no room for: they print under the day, and sort from a box. */
const FOLDED: ReadonlySet<SortKey> = new Set<SortKey>(["fileOnly", "mismatch"]);
const SORT_OPTIONS = SORT_COLS.flatMap((c) =>
  [true, false].map((desc) => ({ value: `${c.key}:${desc ? "desc" : "asc"}`, words: sortWords(c.label, desc, c.numeric ? "number" : "date") })),
);
/** A month of days a page on a wide screen and ten on a phone, until the reader picks. */
const PAGE_SIZES = { wide: 31, narrow: 10, options: [10, 31, 100] } as const;

const SHAPE: TableAddressShape = {
  prefix: "filings",
  sortKeys: SORT_COLS.map((c) => c.key),
  // A day and every count read newest or most first on the first press.
  descFirst: () => true,
  facetKeys: [],
  sizes: PAGE_SIZES.options,
  initialSort: "day",
  initialDesc: true,
};

type Range = { asOf: string; programs: Record<FilingProgram, FilingDay[]> };

export function FilingsExplorer({
  asOf,
  windowFrom,
  programs: given,
}: {
  asOf: string;
  windowFrom: string;
  /** Each program's days, as rows (packFilingDays) or as records. */
  programs: Record<FilingProgram, readonly (FilingDay | PackedFilingDay)[]>;
}) {
  const programs = useMemo(
    () =>
      Object.fromEntries(Object.entries(given).map(([k, rows]) => [k, unpackFilingDays(rows)])) as Range["programs"],
    [given],
  );
  const params = useUrlSearchParams();
  const patch = useUrlPatch();
  const top = useRef<HTMLDivElement>(null);
  const program: FilingProgram = (FILING_PROGRAMS as readonly string[]).includes(params.get("program") ?? "")
    ? (params.get("program") as FilingProgram)
    : "perm";
  // With no period of its own in the address, the explorer follows the one picked above on the page.
  const followed = params.has("period") ? null : followedPick(params, { today: asOf, first: FILINGS_FROM, last: asOf });
  const periodKey = followed ? "custom" : (params.get("period") ?? "30");
  const preset = PERIODS.find((p) => p.key === periodKey);
  const custom = periodKey === "custom";
  const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const to = followed ? (followed.end > asOf ? asOf : followed.end) : custom ? (day(params.get("to")) ?? asOf) : asOf;
  const fromAsked = followed
    ? followed.start
    : custom
      ? (day(params.get("from")) ?? shiftDay(to, -29))
      : shiftDay(asOf, -((preset?.days ?? 30) - 1));
  // The route serves RANGE_MAX_DAYS at most, first day and last counted, so From goes back no further than that.
  const reach = shiftDay(to, -(RANGE_MAX_DAYS - 1));
  const earliest = reach < FILINGS_FROM ? FILINGS_FROM : reach;
  const from = fromAsked < earliest ? earliest : fromAsked > to ? to : fromAsked;

  // A period older than the page's own window is asked for; everything else is already here.
  const older = from < windowFrom;
  const remote = usePublicQuery<Range>(older ? `/api/filings-by-day?from=${from}&to=${to}` : "skip", { clearFor: "/api/filings-by-day" });
  const source = older ? remote.data?.programs : programs;
  const days = source?.[program] ?? [];

  const total = periodTotal(days, from, to);
  const chart = buckets(days, from, to, asOf);
  const names = PROGRAM_NAMES[program];
  const columns: Column[] = chart.rows.map((b) => ({
    key: b.key,
    value: b.filed,
    label: chart.unit === "day" ? longDate(b.from) ?? b.from : chart.unit === "week" ? `Week of ${longDate(b.from)}` : shortMonth(b.from),
    tip:
      `${chart.unit === "day" ? `${weekdayName(b.from)}, ${longDate(b.from)}` : chart.unit === "week" ? `${shortDay(b.from)} to ${shortDay(b.to)}` : shortMonth(b.from)}\n` +
      `${formatInt(b.filed)} filed${b.partial ? " so far" : ""}, ${formatInt(b.waiting)} still waiting`,
    href: chart.unit === "day" ? dayHref(b.from, program) : undefined,
    now: b.partial,
    partial: b.partial,
  }));

  // The table's view, read from the address with the picks above and written back the same way.
  const paramsText = params.toString();
  const view = useMemo(() => readTableView(paramsText, SHAPE), [paramsText]);
  const setView = (next: Partial<TableView>, also: Record<string, string | null> = {}) => patch({ ...also, ...tableViewPatch(next, SHAPE) });
  const sort: { key: SortKey; dir: "asc" | "desc" } = { key: view.sort as SortKey, dir: view.desc ? "desc" : "asc" };
  const rows = fillDays(days, from, to).sort((a, b) => {
    const v = sort.key === "day" ? a.day.localeCompare(b.day) : a[sort.key] - b[sort.key] || a.day.localeCompare(b.day);
    return sort.dir === "asc" ? v : -v;
  });
  const paged = usePagedRows(rows, { ...PAGE_SIZES, place: { page: view.page, per: view.per, set: (next) => setView(next) } });
  const sortBy = (key: SortKey) => setView({ sort: key, desc: sort.key === key ? sort.dir === "asc" : true, page: 0 });

  const [jump, setJump] = useState(asOf);
  // A new program or period starts the table from its first page.
  const setPeriod = (p: Record<string, string | null>) => setView({ page: 0 }, p);

  return (
    <div ref={top} className="scroll-mt-24">
      <div role="group" aria-label="Which filings" className="flex flex-wrap gap-2">
        {FILING_PROGRAMS.map((p) => (
          <Fragment key={p}>
            <button
              type="button"
              aria-pressed={program === p}
              onClick={() => setPeriod({ program: p === "perm" ? null : p })}
              className={choiceVariants({ on: program === p })}
            >
              {PROGRAM_NAMES[p].name}
            </button>{" "}
          </Fragment>
        ))}
      </div>{" "}
      <div role="group" aria-label="Period" className="mt-3 flex flex-wrap gap-2">
        {PERIODS.map((p) => (
          <Fragment key={p.key}>
            <button
              type="button"
              aria-pressed={!custom && (preset?.key ?? "30") === p.key}
              // Under a page pick, the 30 days are named too, or the explorer would go back to following it.
              onClick={() => setPeriod({ period: p.key === "30" && !params.has("pick") && !params.has("at") ? null : p.key, from: null, to: null })}
              className={choiceVariants({ on: !custom && (preset?.key ?? "30") === p.key })}
            >
              {keepWhole(p.label)}
            </button>{" "}
          </Fragment>
        ))}
        <button
          type="button"
          aria-pressed={custom}
          onClick={() => setPeriod({ period: "custom", from, to })}
          className={choiceVariants({ on: custom })}
        >
          Pick the days
        </button>
      </div>{" "}
      {custom ? (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex min-w-0 flex-[0_1_12rem] flex-col gap-1 text-sm font-semibold">
            From
            <input
              type="date"
              name="from"
              min={earliest}
              max={asOf}
              value={from}
              onChange={(e) => e.target.value && setPeriod({ period: "custom", from: e.target.value, to })}
              className="min-h-11 w-full min-w-0 border-2 border-input bg-background px-2 text-base font-normal"
            />
          </label>{" "}
          <label className="flex min-w-0 flex-[0_1_12rem] flex-col gap-1 text-sm font-semibold">
            To
            <input
              type="date"
              name="to"
              min={FILINGS_FROM}
              max={asOf}
              value={to}
              onChange={(e) => e.target.value && setPeriod({ period: "custom", from, to: e.target.value })}
              className="min-h-11 w-full min-w-0 border-2 border-input bg-background px-2 text-base font-normal"
            />
          </label>
        </div>
      ) : null}{" "}
      {older && remote.failed ? (
        <RequestFailed className="mt-6 bg-tint p-4 border-2 border-border" what="That period's counts" failure={remote.failure} onRetry={remote.retry} />
      ) : older && !remote.data ? (
        <p className="mt-6 text-base text-soft" role="status">
          Loading {longDate(from)} to {longDate(to)}.
        </p>
      ) : (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 [&>*]:min-w-0">
            {[
              { label: `${names.name} filed`, value: total.filed },
              { label: "Still waiting at DOL", value: total.waiting },
              { label: "Only in DOL's published files", value: total.fileOnly },
              { label: "Files give another day", value: total.mismatch },
            ].map((f) => (
              <div key={f.label} className="bg-tint p-3 sm:p-4">
                <dt className="text-sm text-soft">{keepWhole(f.label)}</dt>{" "}
                <dd className="m-0 mt-1 font-heading text-2xl font-bold tabular-nums sm:text-3xl">{formatInt(f.value)}</dd>
              </div>
            ))}
          </dl>{" "}
          <p className="mt-3 text-sm text-soft">
            {longDate(from)} to {longDate(to)}
            {to >= asOf ? ", today so far" : ""}.
          </p>{" "}
          <div className="mt-6">
            <ColumnChart
              columns={columns}
              label={`${names.plural} filed each ${chart.unit}`}
              first={chart.unit === "month" ? shortMonth(from) : shortDay(from)}
              last={chart.unit === "month" ? shortMonth(to) : shortDay(to)}
              unit={names.plural}
              partialKey="Still filling"
            />
          </div>{" "}
          <form
            className="mt-8 flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const v = String(new FormData(e.currentTarget).get("day") ?? jump);
              if (/^\d{4}-\d{2}-\d{2}$/.test(v)) window.location.assign(dayHref(v, program));
            }}
          >
            <label className="flex min-w-0 flex-[0_1_12rem] flex-col gap-1 text-sm font-semibold">
              Open one day
              <input
                type="date"
                name="day"
                min={FILINGS_FROM}
                max={asOf}
                value={jump}
                onChange={(e) => setJump(e.target.value)}
                className="min-h-11 w-full min-w-0 border-2 border-input bg-background px-2 text-base font-normal"
              />
            </label>{" "}
            <button type="submit" className={choiceVariants({ on: false })}>
              See its {names.plural}
            </button>
          </form>{" "}
          <PhoneSortBox
            className="mt-8"
            value={`${sort.key}:${sort.dir}`}
            onChange={(value) => {
              const [key, dir] = value.split(":");
              setView({ sort: key as SortKey, desc: dir === "desc", page: 0 });
            }}
            options={SORT_OPTIONS}
          />{" "}
          <div className="relative overflow-x-auto max-sm:mt-3 sm:mt-8" role="region" aria-label={`${names.plural} by day`} tabIndex={0}>
            <table className="w-full border-collapse text-left sm:min-w-[36rem]">
              <caption className="sr-only">{`${names.plural} filed each day, ${longDate(from)} to ${longDate(to)}`}</caption>
              <thead>
                <tr className="border-b-2 border-foreground">
                  {SORT_COLS.map((c) => (
                    <th
                      key={c.key}
                      scope="col"
                      aria-sort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                      className={`${c.numeric ? "py-2 text-right max-sm:pl-3" : "py-2"}${FOLDED.has(c.key) ? " hidden sm:table-cell" : ""}`}
                    >
                      <button
                        type="button"
                        onClick={() => sortBy(c.key)}
                        className={`inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold ${c.numeric ? "flex-row-reverse" : ""}`}
                      >
                        {keepWhole(c.label)} <SortMark dir={sort.key === c.key ? sort.dir : null} />
                      </button>{" "}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paged.shown.map((r, i) => (
                  <tr key={r.day} className={`border-b border-border max-sm:align-top ${paged.hide(i) ?? ""}`}>
                    <td className="py-2 max-sm:w-full">
                      <Link href={dayHref(r.day, program)} className="link inline-flex min-h-11 items-center whitespace-nowrap">
                        {(weekdayName(r.day) ?? "").slice(0, 3)} {shortDate(r.day)}
                      </Link>{" "}
                      <FoldedFigures
                        items={[
                          { key: "fileOnly", label: "Only in DOL's files", value: formatInt(r.fileOnly) },
                          { key: "mismatch", label: "Files give another day", value: formatInt(r.mismatch) },
                        ]}
                      />
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums max-sm:py-[18px] max-sm:pl-3">{formatInt(r.filed)}{" "}</td>
                    <td className="py-2 text-right font-mono tabular-nums max-sm:py-[18px] max-sm:pl-3">{formatInt(r.waiting)}{" "}</td>
                    <td className="hidden py-2 text-right font-mono tabular-nums sm:table-cell">{formatInt(r.fileOnly)}{" "}</td>
                    <td className="hidden py-2 text-right font-mono tabular-nums sm:table-cell">{formatInt(r.mismatch)}{" "}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>{" "}
          <Pagination
            className="mt-6"
            page={paged.page}
            pageCount={paged.pageCount}
            onPage={paged.setPage}
            total={rows.length}
            perPage={paged.perPage}
            per={paged.per}
            noun="days"
            scrollTo={top}
          />
        </>
      )}
    </div>
  );
}
