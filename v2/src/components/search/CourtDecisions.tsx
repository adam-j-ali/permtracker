"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { Fragment, useId, type ReactNode, type RefObject } from "react";

import type { CourtWire } from "./searchParts";
import { FinePrint } from "@/components/data/FinePrint";
import { ChoiceRow } from "@/components/ui/choice-row";
import { IntentLink } from "@/components/ui/intent-link";
import { Pagination, PER_PAGE_OPTIONS } from "@/components/ui/pagination";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Skeleton } from "@/components/ui/skeleton";
import { SortMark } from "@/components/ui/sort-mark";
import { formatInt, formatShareOf } from "@/lib/format";
import { csvCapNote } from "@/lib/lists/serverList";
import { apiUrl } from "@/lib/search/address";
import { rowCases } from "@/lib/search/courtCases";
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
 * The answer first (how many decisions match and how they ended), then one press for what each row stands for, a second
 * and further split beside it, then the rows: a card each on a phone, a table whose every column sorts on a wide screen.
 * A share shows from MIN_SHARE_DECISIONS decisions up. The file holds the view on screen, up to the site's row cap.
 * Every choice is in the address, so a link reopens exactly this view.
 */

type Share = Exclude<CourtMeasure, "decisions">;
const SHARES = COURT_MEASURES.filter((m): m is Share => m !== "decisions");

/** What each row can stand for, in the words a reader picks by, the most asked first. */
const COUNT_BY: readonly { value: CourtDim; label: string }[] = [
  { value: "fy", label: "Year" },
  { value: "court", label: "Court" },
  { value: "judge", label: "Judge" },
  { value: "nationality", label: "Nationality" },
  { value: "outcome", label: "Outcome" },
  { value: "custody", label: "Detained" },
  { value: "represented", label: "Represented" },
  { value: "absentia", label: "In absentia" },
  { value: "case_type", label: "Case type" },
];

/** A share's name over its column and on a card, short enough to stand in a narrow one. */
const SHORT: Record<Share, string> = { ...MEASURE_LABEL, terminated: "Terminated" };

/** How a row's cases ended, the parts of its bar, each in its outcome's colour (eoirCourts.ts OUTCOMES). */
const ENDS: readonly { m: Share | null; tone: string; of: (r: CourtRow) => number }[] = [
  { m: "removed", tone: "bg-chart-red", of: (r) => r.outcomes.removal },
  { m: "relief_or_protection", tone: "bg-chart-green", of: (r) => r.outcomes.relief + r.outcomes.protection },
  { m: "voluntary_departure", tone: "bg-chart-yellow", of: (r) => r.outcomes.voluntary_departure },
  { m: "terminated", tone: "bg-chart-blue", of: (r) => r.outcomes.terminated },
  { m: null, tone: "bg-chart-orange", of: (r) => r.outcomes.other },
];
const TONE_OF: Partial<Record<Share, string>> = Object.fromEntries(ENDS.flatMap((e) => (e.m ? [[e.m, e.tone]] : [])));

/** The order a first press on a column gives: counts and shares highest first, names A to Z, years newest first. */
const firstDir = (key: CourtSortKey): "asc" | "desc" =>
  (COURT_MEASURES as readonly string[]).includes(key) || key === "fy" ? "desc" : "asc";

function nextSort(key: CourtSortKey, sort: CourtSort): CourtSort {
  if (sort.key !== key) return { key, dir: firstDir(key) };
  return { key, dir: sort.dir === "asc" ? "desc" : "asc" };
}

/** A sort's words for the phone's sort list. */
/** `alone`: the rows have one name each, so its order needs no name of its own. */
function sortWords(key: CourtSortKey, dir: "asc" | "desc", alone: boolean): string {
  if ((COURT_MEASURES as readonly string[]).includes(key)) {
    const label = MEASURE_LABEL[key as CourtMeasure];
    return key === "decisions" ? (dir === "desc" ? "Most decisions" : "Fewest decisions") : `${label}, ${dir === "desc" ? "highest" : "lowest"} share first`;
  }
  const dim = key as CourtDim;
  if (dim === "fy") return dir === "desc" ? "Newest first" : "Oldest first";
  const order = dir === "asc" ? "A to Z" : "Z to A";
  return alone ? order : `${COURT_DIM_LABEL[dim]}, ${order}`;
}

export function CourtDecisions({
  query,
  answer,
  busy,
  failure,
  onRetry,
  onChange,
  per,
  heading,
  views,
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
  /** Shown above the answer when the page lists DOL's cases too. */
  heading?: ReactNode;
  /** The choice between the counts and the cases, and what a list of cases still needs. */
  views?: ReactNode;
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
  // Years read newest first; any other grouping keeps a sort by a figure, and goes back to the most decisions first when
  // the column it was sorted by is gone.
  const setGroup = (group: CourtDim[]) => {
    const byFigure = (COURT_MEASURES as readonly string[]).includes(ask.sort.key);
    const kept = byFigure || group.includes(ask.sort.key as CourtDim) ? ask.sort : DEFAULT_COURT_SORT;
    set({ group, sort: group[0] === "fy" && ask.group[0] !== "fy" ? { key: "fy", dir: "desc" } : kept });
  };
  const pageCount = Math.max(1, Math.min(Math.ceil((answer?.groups ?? 0) / per), PAGE_MAX));
  const total = answer?.total;
  const first = answer?.fy ? answer.fy - 9 : null;
  const csvNote = answer ? csvCapNote(answer.groups) : null;
  const sortOptions: CourtSortKey[] = [...COURT_MEASURES, ...ask.group];

  return (
    <section aria-labelledby="court-decisions-heading" className="@container scroll-mt-24">
      <h2 id="court-decisions-heading" className={cn(SECTION_TITLE, !heading && "sr-only")}>
        Decisions counted by the groups you pick
      </h2>{" "}
      {heading}{" "}
      {views}{" "}
      <AnswerLine answer={answer} first={first} yearsPicked={ask.filters.fy.length > 0} />{" "}
      <ChoiceRow
        className="mt-5"
        label="Count by"
        labelClassName="block font-heading text-base font-bold"
        options={COUNT_BY}
        value={ask.group[0] ?? ("" as CourtDim)}
        onChange={(d) => setGroup([d, ...ask.group.slice(1).filter((x) => x !== d)])}
      />{" "}
      <div className="mt-3 grid grid-cols-2 items-end gap-3 border-b-2 border-foreground pb-4 @lg:flex @lg:flex-wrap [&>*]:min-w-0">
        <ThenBy group={ask.group} onChange={setGroup} />{" "}
        <label className="block max-w-72 text-sm font-semibold @3xl:hidden">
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
                  {sortWords(key, dir, ask.group.length < 2)}
                </option>
              )),
            )}
          </select>
        </label>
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
            <CourtRows rows={answer.rows} ask={ask} busy={busy} label={label} hrefOf={hrefOf} onCases={(court) => onChange({ ...query, court, page: 1 })} onSort={(key) => set({ sort: nextSort(key, ask.sort) })} />{" "}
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
            <PageCapNote total={answer.groups} per={per} />{" "}
            <div className="mt-6 text-sm">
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
          </>
        )}
      </div>{" "}
      {total && total.decisions > 0 ? (
        <div className="mt-6 text-sm text-soft">
          {answer?.asOf ? <p>{`From EOIR's case file dated ${longDate(answer.asOf)}.`}</p> : null}{" "}
          <FinePrint summary="What each share counts">
            <p>
              {`Shares are over the decisions in removal, deportation and exclusion cases, the cases EOIR's own outcome table sorts, and show from ${MIN_SHARE_DECISIONS} decisions up. Represented is EOIR's own measure: those decisions, leaving out in absentia orders and terminations, where the person had a representative's form (an EOIR-28) on file by the decision.`}
            </p>
          </FinePrint>
        </div>
      ) : null}
    </section>
  );
}

/** Further splits of each row, one list at a time: a second once the first is picked, and so on through every one. */
function ThenBy({ group, onChange }: { group: readonly CourtDim[]; onChange: (group: CourtDim[]) => void }) {
  const id = useId();
  if (!group.length) return null;
  const places = Array.from({ length: Math.min(group.length, COUNT_BY.length - 1) }, (_, i) => i + 1);
  return (
    <>
      {places.map((i) => (
        <Fragment key={i}>
          <div>
            <label htmlFor={`${id}-${i}`} className="block text-sm font-semibold">
              {i === 1 ? "Split each row by" : "and by"}
            </label>{" "}
            <select
              id={`${id}-${i}`}
              value={group[i] ?? ""}
              onChange={(e) => {
                const d = e.target.value as CourtDim | "";
                onChange(d ? [...group.slice(0, i), d, ...group.slice(i + 1)] : [...group.slice(0, i), ...group.slice(i + 1)]);
              }}
              className={cn("mt-1 w-full max-w-full", FIELD_BOX)}
            >
              <option value="">Nothing</option>
              {COUNT_BY.filter((o) => o.value === group[i] || !group.includes(o.value)).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>{" "}
        </Fragment>
      ))}
    </>
  );
}

/** How many decisions match and how they ended, before anything to pick. */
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
  const ends = [
    part("removed", "ended in a removal order"),
    part("relief_or_protection", "in relief or protection"),
    part("represented_share", "had a representative"),
  ].filter((x): x is string => x !== null);
  const said = ends.length > 1 ? `${ends.slice(0, -1).join(", ")} and ${ends.at(-1)}` : ends[0];
  return (
    <p className="mt-3 max-w-3xl text-lg leading-relaxed">
      <strong className="font-mono tabular-nums">{formatInt(t.decisions)}</strong>
      {` ${t.decisions === 1 ? "decision" : "decisions"}${years}.`}
      {said ? ` Of the removal cases, ${said}.` : ""}
    </p>
  );
}

/** The dimensions a row was counted by, in its own order. */
const dimsOf = (r: CourtRow): CourtDim[] => (Object.keys(r.key) as CourtDim[]).filter((d) => (COURT_DIMS as readonly string[]).includes(d));

const TH = "px-2 py-2 text-left align-bottom text-sm font-semibold";
const TD = "px-2 py-2 align-top";

const isThin = (r: CourtRow, m: Share) => r.shares[SHARE_OF[m]] === null;
/** No share at all: said once for the row, never six times. */
const allThin = (r: CourtRow) => SHARES.every((m) => isThin(r, m));
const THIN = `Fewer than ${MIN_SHARE_DECISIONS} removal cases, so no shares`;

function ShareCell({ r, m }: { r: CourtRow; m: Share }) {
  const [n, whole] = shareParts(r, m);
  if (isThin(r, m)) {
    return (
      <span className="font-sans text-sm text-soft">
        <span aria-hidden="true">too few</span>{" "}
        <span className="sr-only">{`Fewer than ${MIN_SHARE_DECISIONS} decisions, so no share`}</span>
      </span>
    );
  }
  return <span className="font-mono tabular-nums">{formatShareOf(n, whole)}</span>;
}

/** The square of a share's colour in the row's bar; a share that isn't a part of it has none. */
function Swatch({ m }: { m: Share }) {
  const tone = TONE_OF[m];
  return tone ? <span aria-hidden="true" className={cn("inline-block size-2.5 shrink-0 border border-foreground align-baseline", tone)} /> : null;
}

/** How a row's removal cases ended, drawn as one bar; its figures are beside it, so it says nothing to a screen reader. */
function EndsBar({ r, className }: { r: CourtRow; className?: string }) {
  if (r.sorted < MIN_SHARE_DECISIONS) return null;
  return (
    <span aria-hidden="true" className={cn("flex h-3 w-full border border-foreground", className)}>
      {ENDS.map((e) => {
        const n = e.of(r);
        return n > 0 ? <span key={e.tone} className={e.tone} style={{ width: `${((100 * n) / r.sorted).toFixed(2)}%` }} /> : null;
      })}
    </span>
  );
}

function CourtRows({
  rows,
  ask,
  busy,
  label,
  hrefOf,
  onCases,
  onSort,
}: {
  rows: CourtRow[];
  ask: CourtAsk;
  busy: boolean;
  label: (dim: CourtDim, code: string) => string;
  hrefOf: (dim: CourtDim, code: string) => string | undefined;
  /** Lists the cases a row counts. */
  onCases: (ask: CourtAsk) => void;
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
            "inline-flex min-h-11 font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            // A figure's mark stands over its name, so the column is no wider than its longest word.
            numeric ? "flex-col-reverse items-end justify-start text-right" : "items-end gap-1",
          )}
        >
          <span>{words}</span>{" "}
          <span className="inline-flex items-center gap-1">
            {(SHARES as readonly string[]).includes(key) ? <Swatch m={key as Share} /> : null}
            <SortMark dir={dir} />
          </span>
        </button>
      </th>
    );
  };
  /** A row's count, opening the cases behind it where they're few enough to list. */
  const count = (r: CourtRow, className?: string, unit?: ReactNode) => {
    const cases = rowCases(ask, r.key);
    return cases ? (
      <button type="button" onClick={() => onCases(cases)} className={className}>
        <span className="link font-mono tabular-nums">{formatInt(r.decisions)}</span>{" "}
        {unit}{" "}
        <span className="sr-only">listed one by one</span>
      </button>
    ) : (
      <span className={className}>
        <span className="font-mono tabular-nums">{formatInt(r.decisions)}</span>{" "}
        {unit}
      </span>
    );
  };
  // The bar has a column of its own while one grouping leaves it the room.
  const drawn = group.length < 2;
  const rowKey = (r: CourtRow) => group.map((d) => r.key[d] ?? "").join("|") || "all";
  return (
    <div aria-busy={busy || undefined} className={cn("transition-opacity duration-150 motion-reduce:transition-none", busy && "opacity-50")}>
      {/* A phone or a tablet, wherever the columns wouldn't all fit: a card each, two side by side once there's room. */}
      <ul className="grid grid-cols-1 gap-x-10 @lg:grid-cols-2 @3xl:hidden [&>*]:min-w-0">
        {rows.map((r) => (
          <li key={rowKey(r)} className="border-b-2 border-border py-4">
            <div className="flex items-start justify-between gap-4">
              {group.length ? (
                <dl className="min-w-0 text-base">
                  {group.map((d) => (
                    <Fragment key={d}>
                      <dt className="sr-only">{COURT_DIM_LABEL[d]}</dt>{" "}
                      <dd className={cn("break-words", d === group[0] && "font-semibold")}>{value(r, d)}</dd>{" "}
                    </Fragment>
                  ))}
                </dl>
              ) : (
                <p className="text-base font-semibold">Every matching decision</p>
              )}{" "}
              {count(
                r,
                "flex min-h-11 shrink-0 flex-col items-end text-base font-semibold",
                <span className="text-sm font-normal text-soft">{r.decisions === 1 ? "decision" : "decisions"}</span>,
              )}
            </div>{" "}
            {allThin(r) ? (
              <p className="mt-2 text-sm text-soft">{`${THIN}.`}</p>
            ) : (
              <>
                <EndsBar r={r} className="mt-3" />{" "}
                {/* Three to a line, each in its own column, so a figure stands under the same one card after card. */}
                <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-3 [&>*]:min-w-0">
                  {SHARES.map((m) => (
                    <div key={m} className="flex flex-col-reverse justify-end">
                      <dt className="text-sm leading-snug text-soft">
                        <Swatch m={m} /> {SHORT[m]}
                      </dt>{" "}
                      <dd className="text-base">
                        <ShareCell r={r} m={m} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </li>
        ))}
      </ul>{" "}
      {/* A wide screen: one row each, every column sorting both ways. */}
      <ScrollBox label="Court decisions" className="hidden @3xl:block" cue>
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
              {drawn ? (
                <th scope="col" className={cn(TH, "hidden @4xl:table-cell")}>
                  How they ended{" "}
                </th>
              ) : null}
              {SHARES.map((m) => head(m, SHORT[m], true))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} className="border-b border-border">
                {group.length ? (
                  group.map((d) => (
                    <td key={d} className={cn(TD, (NAME_DIMS as readonly string[]).includes(d) ? "min-w-36" : "min-w-24")}>
                      {value(r, d)}{" "}
                    </td>
                  ))
                ) : (
                  <td className={TD}>Every matching decision{" "}</td>
                )}
                <td className={cn(TD, "text-right")}>{count(r)}{" "}</td>
                {drawn ? (
                  <td className={cn(TD, "hidden w-40 pt-3.5 @4xl:table-cell")}>
                    <EndsBar r={r} />{" "}
                  </td>
                ) : null}
                {allThin(r) ? (
                  <td colSpan={SHARES.length} className={cn(TD, "text-right text-sm text-soft")}>{THIN}{" "}</td>
                ) : (
                  SHARES.map((m) => (
                    <td key={m} className={cn(TD, "text-right")}>
                      <ShareCell r={r} m={m} />{" "}
                    </td>
                  ))
                )}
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
