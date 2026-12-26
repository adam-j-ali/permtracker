"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { Fragment, type ReactNode, type RefObject } from "react";

import type { CourtWire } from "./searchParts";
import { IntentLink } from "@/components/ui/intent-link";
import { Pagination, PER_PAGE_OPTIONS } from "@/components/ui/pagination";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Skeleton } from "@/components/ui/skeleton";
import { SortMark } from "@/components/ui/sort-mark";
import { formatInt, formatShareOf } from "@/lib/format";
import { csvCapNote } from "@/lib/lists/serverList";
import { addressOf, apiUrl, DEFAULT_VIEW } from "@/lib/search/address";
import {
  COURT_DIM_LABEL,
  COURT_DIMS,
  COURT_MEASURES,
  courtValueLabel,
  DEFAULT_COURT_SORT,
  MEASURE_LABEL,
  NAME_DIMS,
  SHARE_OF,
  shareParts,
  type CourtAsk,
  type CourtDim,
  type CourtMeasure,
  type CourtRow,
  type CourtSort,
  type CourtSortKey,
} from "@/lib/search/courts";
import { MIN_SHARE_DECISIONS } from "@/lib/eoirJudges";
import { PAGE_MAX, type SearchQuery } from "@/lib/search/query";
import { longDate } from "@convex/lib/months";
import { cn } from "@/lib/utils";
import { PageCapNote } from "./PageCapNote";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

/**
 * The immigration courts' decisions in the master search (Dec 14 2026): EOIR's own case file counted by any mix of
 * year, court, judge, outcome, in absentia, representation, custody, case type and nationality.
 *
 * The answer first (how many decisions match and how they ended), then what the rows stand for (Group by, one or
 * several, and the ready-made views as links), then the rows: a card each on a phone, a table whose every column sorts
 * on a wide screen. A share shows from MIN_SHARE_DECISIONS decisions up. The file holds the view on screen, up to the
 * site's row cap. Every choice is in the address, so a link reopens exactly this view.
 */

type Share = Exclude<CourtMeasure, "decisions">;
const SHARES = COURT_MEASURES.filter((m): m is Share => m !== "decisions");

/** The ready-made views: one grouping each, whatever the filters. */
const VIEWS: { label: string; group: CourtDim[]; sort?: CourtSort }[] = [
  { label: "By court", group: ["court"] },
  { label: "By judge", group: ["judge"] },
  { label: "By nationality", group: ["nationality"] },
  { label: "By year", group: ["fy"], sort: { key: "fy", dir: "desc" } },
  { label: "Detained or not", group: ["custody"] },
  { label: "With a representative or without", group: ["represented"] },
];

/** The order a first press on a column gives: counts and shares highest first, names A to Z, years newest first. */
const firstDir = (key: CourtSortKey): "asc" | "desc" =>
  (COURT_MEASURES as readonly string[]).includes(key) || key === "fy" ? "desc" : "asc";

function nextSort(key: CourtSortKey, sort: CourtSort): CourtSort {
  if (sort.key !== key) return { key, dir: firstDir(key) };
  return { key, dir: sort.dir === "asc" ? "desc" : "asc" };
}

/** A sort's words for the phone's sort list. */
function sortWords(key: CourtSortKey, dir: "asc" | "desc"): string {
  if ((COURT_MEASURES as readonly string[]).includes(key)) {
    const label = MEASURE_LABEL[key as CourtMeasure];
    return key === "decisions" ? (dir === "desc" ? "Most decisions first" : "Fewest decisions first") : `${label}, ${dir === "desc" ? "highest" : "lowest"} share first`;
  }
  const dim = key as CourtDim;
  if (dim === "fy") return dir === "desc" ? "Newest year first" : "Oldest year first";
  return `${COURT_DIM_LABEL[dim]}, ${dir === "asc" ? "A to Z" : "Z to A"}`;
}

export function CourtDecisions({
  query,
  answer,
  busy,
  failure,
  onRetry,
  onChange,
  per,
  path,
  heading,
  scrollTo,
}: {
  query: SearchQuery;
  answer: CourtWire | undefined;
  busy: boolean;
  /** The route's own words when the read failed, null otherwise. */
  failure: string | null;
  onRetry: () => void;
  onChange: (next: SearchQuery) => void;
  /** Rows a page: the reader's pick, or the screen's default. */
  per: number;
  /** The page the search is on, for the views' links. */
  path: string;
  /** Shown above the answer when the page lists DOL's cases too. */
  heading?: ReactNode;
  scrollTo?: RefObject<HTMLElement | null>;
}) {
  const ask = query.court;
  const set = (court: Partial<CourtAsk>) => onChange({ ...query, court: { ...ask, ...court }, page: 1 });
  const named = new Map((answer?.names ?? []).map((n) => [`${n.dim}\u0000${n.code}`, n]));
  const label = (dim: CourtDim, code: string) => {
    const n = named.get(`${dim}\u0000${code}`);
    return n ? n.label : courtValueLabel(dim, code, null);
  };
  const hrefOf = (dim: CourtDim, code: string) => named.get(`${dim}\u0000${code}`)?.href;
  const toggleGroup = (d: CourtDim) => {
    const group = ask.group.includes(d) ? ask.group.filter((x) => x !== d) : [...ask.group, d];
    // A sort by a column that's gone goes back to the most decisions first.
    const sort = (COURT_DIMS as readonly string[]).includes(ask.sort.key) && !group.includes(ask.sort.key as CourtDim) ? DEFAULT_COURT_SORT : ask.sort;
    set({ group, sort });
  };
  const viewQuery = (v: (typeof VIEWS)[number]): SearchQuery => ({
    ...query,
    court: { ...ask, group: v.group, sort: v.sort ?? DEFAULT_COURT_SORT },
    page: 1,
  });
  const pageCount = Math.max(1, Math.min(Math.ceil((answer?.groups ?? 0) / per), PAGE_MAX));
  const total = answer?.total;
  const first = answer?.fy ? answer.fy - 9 : null;
  const csvNote = answer ? csvCapNote(answer.groups) : null;
  const sortOptions: CourtSortKey[] = [...COURT_MEASURES, ...ask.group];

  return (
    <section aria-labelledby="court-decisions-heading" className="scroll-mt-24">
      <h2 id="court-decisions-heading" className={cn(SECTION_TITLE, !heading && "sr-only")}>
        Decisions counted by the groups you pick
      </h2>{" "}
      {heading}{" "}
      <AnswerLine answer={answer} first={first} yearsPicked={ask.filters.fy.length > 0} />{" "}
      <fieldset className="mt-5">
        <legend className="font-heading text-base font-bold">Group by</legend>{" "}
        <p className="text-sm text-soft">Pick one or several: each row is one mix of them.</p>{" "}
        <div className="mt-2 flex flex-wrap gap-2">
          {COURT_DIMS.map((d) => {
            const on = ask.group.includes(d);
            return (
              <Fragment key={d}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleGroup(d)}
                  className={cn(
                    "min-h-11 border-2 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    // One weight in both states, so a pick never nudges the buttons after it.
                    on ? "border-foreground bg-primary text-primary-foreground" : "border-border bg-card hover:border-foreground",
                  )}
                >
                  {/* Named apart from the filter buttons that share its word ("Court"). */}
                  <span className="sr-only">Group by</span>{" "}
                  <span>{COURT_DIM_LABEL[d]}</span>
                </button>{" "}
              </Fragment>
            );
          })}
        </div>
      </fieldset>{" "}
      <nav aria-label="Ready-made views" className="mt-4">
        <p className="text-sm font-semibold">Or start from</p>{" "}
        <ul className="mt-2 flex flex-wrap gap-2">
          {VIEWS.map((v) => {
            const next = viewQuery(v);
            return (
              <li key={v.label}>
                <Link
                  href={`${path}${addressOf(next, DEFAULT_VIEW)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onChange(next);
                  }}
                  className="inline-flex min-h-11 items-center border-2 border-border bg-card px-3 text-sm hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {v.label}
                </Link>{" "}
              </li>
            );
          })}
        </ul>
      </nav>{" "}
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-b-2 border-foreground pb-4">
        <label className="block text-sm font-semibold sm:hidden">
          Sort{" "}
          <select
            value={`${ask.sort.key}-${ask.sort.dir}`}
            onChange={(e) => {
              const [key, dir] = [e.target.value.replace(/-(asc|desc)$/, ""), e.target.value.endsWith("-asc") ? "asc" : "desc"] as const;
              set({ sort: { key: key as CourtSortKey, dir } });
            }}
            className={`mt-1 block w-full max-w-full ${FIELD_BOX}`}
          >
            {sortOptions.flatMap((key) =>
              (["desc", "asc"] as const).map((dir) => (
                <option key={`${key}-${dir}`} value={`${key}-${dir}`}>
                  {sortWords(key, dir)}
                </option>
              )),
            )}
          </select>
        </label>{" "}
        {answer && answer.groups > 0 ? (
          <div className="text-sm">
            <a
              href={apiUrl("courts", { ...query, page: 1 }, { format: "csv" })}
              download
              className="inline-flex min-h-11 items-center gap-2 border-2 border-border bg-card px-3 font-semibold hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <DownloadSimpleIcon aria-hidden="true" className="size-5" />{" "}
              <span>Download CSV</span>
            </a>{" "}
            {csvNote ? <p className="mt-1 text-soft">{csvNote}</p> : null}
          </div>
        ) : null}
      </div>{" "}
      <div className="mt-2">
        {failure && !answer ? (
          <div role="alert" className="bg-tint p-4 text-base">
            <p>{failure}</p>{" "}
            <button type="button" onClick={onRetry} className="link mt-2 min-h-11">
              Try again
            </button>
          </div>
        ) : !answer ? (
          <CourtSkeleton />
        ) : answer.groups === 0 ? (
          <div className="bg-tint p-4 sm:p-6">
            <p className="text-lg font-semibold">No decision matches this view.</p>{" "}
            <p className="mt-1 text-base">Take a filter off above, or look for fewer words.</p>
          </div>
        ) : (
          <>
            <CourtRows rows={answer.rows} ask={ask} busy={busy} label={label} hrefOf={hrefOf} onSort={(key) => set({ sort: nextSort(key, ask.sort) })} />{" "}
            <Pagination
              className="mt-6"
              page={Math.min(query.page, pageCount)}
              pageCount={pageCount}
              onPage={(page) => onChange({ ...query, page })}
              total={answer.groups}
              perPage={per}
              noun={ask.group.length ? "rows" : "row"}
              label="Pages of court decisions"
              scrollTo={scrollTo}
              per={{ per, options: PER_PAGE_OPTIONS, setPer: (n) => onChange({ ...query, per: n, page: 1 }) }}
            />{" "}
            <PageCapNote total={answer.groups} per={per} />
          </>
        )}
      </div>{" "}
      {total && total.decisions > 0 ? (
        <p className="mt-6 text-sm text-soft">
          {`Shares are over the decisions in removal, deportation and exclusion cases, the cases EOIR's own outcome table sorts, and show from ${MIN_SHARE_DECISIONS} decisions up. Represented is EOIR's own measure: those decisions, leaving out in absentia orders and terminations, where the person had a representative's form (an EOIR-28) on file by the decision.`}{" "}
          {answer?.asOf ? `From EOIR's case file dated ${longDate(answer.asOf)}.` : null}
        </p>
      ) : null}
    </section>
  );
}

/** How many decisions match and how they ended, in one sentence, before anything to pick. */
function AnswerLine({ answer, first, yearsPicked }: { answer: CourtWire | undefined; first: number | null; yearsPicked: boolean }) {
  if (!answer) return <p className="mt-3 min-h-7 text-lg text-soft" aria-hidden="true" />;
  const t = answer.total;
  if (t.decisions === 0) return null;
  // The file's whole span, unless the reader picked years (their chips say which).
  const years = first && answer.fy && !yearsPicked ? ` from FY${first} to FY${answer.fy}` : "";
  const part = (m: Share, words: string) => {
    const [n, whole] = shareParts(t, m);
    return t.shares[SHARE_OF[m]] === null ? null : `${formatShareOf(n, whole)} ${words}`;
  };
  const ends = [part("removed", "ended in a removal order"), part("relief_or_protection", "in relief or protection"), part("voluntary_departure", "in voluntary departure")].filter(Boolean);
  const rep = part("represented_share", "had a representative, by EOIR's own measure");
  return (
    <p className="mt-3 max-w-3xl text-lg leading-relaxed">
      <strong className="font-mono tabular-nums">{formatInt(t.decisions)}</strong>
      {` ${t.decisions === 1 ? "decision matches" : "decisions match"}${years}`}
      {answer.groups > 1 ? `, in ${formatInt(answer.groups)} rows` : ""}
      {ends.length ? `. In the removal, deportation and exclusion cases among them, ${ends.join(", ")}` : ""}
      {rep ? `, and ${rep}` : ""}
      {"."}
    </p>
  );
}

/** The dimensions a row was counted by, in its own order. */
const dimsOf = (r: CourtRow): CourtDim[] => (Object.keys(r.key) as CourtDim[]).filter((d) => (COURT_DIMS as readonly string[]).includes(d));

const TH = "px-2 py-2 text-left align-bottom text-sm font-semibold";
const TD = "px-2 py-2 align-top";

function ShareCell({ r, m }: { r: CourtRow; m: Share }) {
  const [n, whole] = shareParts(r, m);
  if (r.shares[SHARE_OF[m]] === null) {
    return (
      <span className="text-sm text-soft">
        <span aria-hidden="true">too few</span>{" "}
        <span className="sr-only">{`Fewer than ${MIN_SHARE_DECISIONS} decisions, so no share`}</span>
      </span>
    );
  }
  return <span className="font-mono tabular-nums">{formatShareOf(n, whole)}</span>;
}

function CourtRows({
  rows,
  ask,
  busy,
  label,
  hrefOf,
  onSort,
}: {
  rows: CourtRow[];
  ask: CourtAsk;
  busy: boolean;
  label: (dim: CourtDim, code: string) => string;
  hrefOf: (dim: CourtDim, code: string) => string | undefined;
  onSort: (key: CourtSortKey) => void;
}) {
  // The columns are the ones these rows were counted by. While a new grouping is on its way the rows on screen are still
  // the last one's, and under the new headings each read as "No court recorded", a column out of line.
  const group = rows[0] ? dimsOf(rows[0]) : ask.group;
  const value = (r: CourtRow, d: CourtDim) => {
    const code = r.key[d] ?? "";
    const words = label(d, code);
    const href = (NAME_DIMS as readonly string[]).includes(d) ? hrefOf(d, code) : undefined;
    return href ? (
      <IntentLink href={href} className="link">
        {words}
      </IntentLink>
    ) : (
      words
    );
  };
  const head = (key: CourtSortKey, words: string, numeric = false) => {
    const dir = ask.sort.key === key ? ask.sort.dir : null;
    return (
      <th key={key} scope="col" aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined} className={cn(TH, numeric && "text-right")}>
        <button
          type="button"
          onClick={() => onSort(key)}
          className={cn(
            "inline-flex min-h-11 items-center gap-1 font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            numeric && "flex-row-reverse text-right",
          )}
        >
          <span>{words}</span>{" "}
          <SortMark dir={dir} />
        </button>
      </th>
    );
  };
  const rowKey = (r: CourtRow) => group.map((d) => r.key[d] ?? "").join("|") || "all";
  return (
    <div aria-busy={busy || undefined} className={cn("transition-opacity duration-150 motion-reduce:transition-none", busy && "opacity-50")}>
      {/* A phone: a card each. */}
      <ul className="divide-y-2 divide-border border-b-2 border-border sm:hidden">
        {rows.map((r) => (
          <li key={rowKey(r)} className="py-3">
            {group.length ? (
              <dl className="text-base">
                {group.map((d) => (
                  <Fragment key={d}>
                    <dt className="sr-only">{COURT_DIM_LABEL[d]}</dt>{" "}
                    <dd className={cn(d === group[0] && "font-semibold")}>{value(r, d)}</dd>{" "}
                  </Fragment>
                ))}
              </dl>
            ) : (
              <p className="text-base font-semibold">Every matching decision</p>
            )}{" "}
            <p className="mt-1 text-base">
              <span className="font-mono tabular-nums">{formatInt(r.decisions)}</span>
              {r.decisions === 1 ? " decision" : " decisions"}
            </p>{" "}
            <dl className="mt-1 grid grid-cols-1 gap-x-4 text-sm min-[360px]:grid-cols-2 [&>*]:min-w-0">
              {SHARES.map((m) => (
                <div key={m} className="flex items-baseline justify-between gap-2">
                  <dt className="text-soft">{MEASURE_LABEL[m]}</dt>{" "}
                  <dd>
                    <ShareCell r={r} m={m} />
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>{" "}
      {/* A wide screen: one row each, every column sorting both ways. */}
      <ScrollBox label="Court decisions" className="hidden sm:block" cue>
        <table className="w-full border-collapse">
          <caption className="sr-only">Immigration court decisions, one row for each mix of the picked groups</caption>
          <thead className="border-b-2 border-foreground">
            <tr>
              {group.length ? (
                group.map((d) => head(d, COURT_DIM_LABEL[d]))
              ) : (
                <th scope="col" className={TH}>
                  Decisions matching{" "}
                </th>
              )}
              {head("decisions", "Decisions", true)}
              {SHARES.map((m) => head(m, MEASURE_LABEL[m], true))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} className="border-b border-border">
                {group.length ? (
                  group.map((d) => (
                    <td key={d} className={cn(TD, "min-w-32")}>
                      {value(r, d)}{" "}
                    </td>
                  ))
                ) : (
                  <td className={TD}>Every matching decision{" "}</td>
                )}
                <td className={cn(TD, "text-right font-mono tabular-nums")}>{formatInt(r.decisions)}{" "}</td>
                {SHARES.map((m) => (
                  <td key={m} className={cn(TD, "text-right")}>
                    <ShareCell r={r} m={m} />{" "}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
    </div>
  );
}

function CourtSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-3">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}
