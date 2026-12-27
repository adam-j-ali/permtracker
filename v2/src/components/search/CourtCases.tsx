"use client";

import { CaretDownIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { Fragment, useId, useState, type ReactNode, type RefObject } from "react";

import type { CourtCasesWire } from "./searchParts";
import { FoldCaret } from "@/components/data/Fold";
import { TintChip } from "@/components/ui/badge";
import { ChoiceRow } from "@/components/ui/choice-row";
import { IntentLink } from "@/components/ui/intent-link";
import { Pagination, PER_PAGE_OPTIONS } from "@/components/ui/pagination";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Skeleton } from "@/components/ui/skeleton";
import { SortMark } from "@/components/ui/sort-mark";
import { FIELD_BOX } from "@/lib/fieldBox";
import { formatInt } from "@/lib/format";
import { csvCapNote } from "@/lib/lists/serverList";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { apiUrl } from "@/lib/search/address";
import { caseColumnLabel, caseEnding, caseFacts, caseSort, hearingAhead, LEFT_OUT, type CourtCase } from "@/lib/search/courtCases";
import {
  CASE_COLUMNS,
  courtValueLabel,
  DECISION_DIMS,
  NAME_DIMS,
  NO_CASES,
  type CaseColumn,
  type CaseKind,
  type CaseSort,
  type CourtAsk,
  type NameDim,
} from "@/lib/search/courts";
import { PAGE_MAX, type SearchQuery } from "@/lib/search/query";
import { cn } from "@/lib/utils";
import { longDate, shortDate } from "@convex/lib/months";
import { PageCapNote } from "./PageCapNote";

/**
 * Immigration court cases one by one in the master search (Dec 27 2026): the ones a judge decided, or the ones still
 * waiting, under the same filters as the counts beside them (src/lib/search/courtCases.ts).
 *
 * How many match first, then a row each: how it ended (or its hearing day), the court, the judge and the nationality. A
 * row opens to what EOIR's file says of it in sentences. A card each on a phone, a table whose every column sorts on a
 * wide screen, and a file of the list up to the site's row cap.
 */

type CasesView = "counts" | CaseKind;
const VIEWS: readonly { value: CasesView; label: string }[] = [
  { value: "counts", label: "Counts" },
  { value: "decided", label: "Decided cases" },
  { value: "waiting", label: "Waiting cases" },
];

/** The counts, or the cases listed: the filters stay, but for the ones about a decision when the cases still wait. */
export function CourtViews({ ask, onChange }: { ask: CourtAsk; onChange: (next: CourtAsk) => void }) {
  const show = (view: CasesView) => {
    const kind = view === "counts" ? null : view;
    const filters = { ...ask.filters };
    if (kind === "waiting") for (const dim of DECISION_DIMS) filters[dim] = [];
    onChange({ ...ask, filters, cases: { ...NO_CASES, kind } });
  };
  return <ChoiceRow className="mt-4" label="Show" options={VIEWS} value={ask.cases.kind ?? "counts"} onChange={show} />;
}

const isDay = (c: CaseColumn): c is "decided" | "hearing" | "received" => c === "decided" || c === "hearing" || c === "received";
const isNamed = (c: CaseColumn): c is NameDim => (NAME_DIMS as readonly string[]).includes(c);

/** The order a first press on a column gives: the newest day (the soonest hearing ahead), names A to Z, represented first. */
const firstDir = (key: CaseColumn, kind: CaseKind): "asc" | "desc" =>
  key === "represented" || (isDay(key) && !(key === "hearing" && kind === "waiting")) ? "desc" : "asc";

function nextSort(key: CaseColumn, sort: CaseSort, kind: CaseKind): CaseSort {
  if (sort.key !== key) return { key, dir: firstDir(key, kind) };
  return { key, dir: sort.dir === "asc" ? "desc" : "asc" };
}

/** A sort's words for the phone's sort list. */
function sortWords(key: CaseColumn, dir: "asc" | "desc", kind: CaseKind): string {
  const label = caseColumnLabel(key, kind);
  if (key === "hearing" && kind === "waiting") return dir === "asc" ? "Soonest hearing first" : "Latest hearing first";
  if (isDay(key)) return `${label}, ${dir === "desc" ? "newest" : "oldest"} first`;
  if (key === "represented") return dir === "desc" ? "Represented first" : "Not represented first";
  if (key === "outcome") return dir === "asc" ? "Outcome, removal orders first" : "Outcome, removal orders last";
  return `${label}, ${dir === "asc" ? "A to Z" : "Z to A"}`;
}

/** A column the filters leave one value in: every row would repeat what the filter's chip says. */
const oneValue = (ask: CourtAsk, c: CaseColumn): boolean =>
  (isNamed(c) || c === "represented") && ask.filters[c].length === 1 && !ask.filters[c][0]!.startsWith("~");

type NameOf = (dim: NameDim, code: string) => { label: string; href?: string };

export function CourtCases({
  kind,
  query,
  answer: given,
  busy,
  failure,
  onRetry,
  onChange,
  per,
  heading,
  views,
  scrollTo,
}: {
  kind: CaseKind;
  query: SearchQuery;
  answer: CourtCasesWire | undefined;
  busy: boolean;
  /** The route's own words when the read failed, null otherwise. */
  failure: string | null;
  onRetry: () => void;
  onChange: (next: SearchQuery) => void;
  /** Rows a page: the reader's pick, or the screen's default. */
  per: number;
  /** Shown above the answer when the page lists DOL's cases too. */
  heading?: ReactNode;
  /** The choice between the counts and the cases. */
  views: ReactNode;
  scrollTo?: RefObject<HTMLElement | null>;
}) {
  const ask = query.court;
  // The other kind's rows are never drawn as this one's while its own are read.
  const answer = given?.kind === kind ? given : undefined;
  const sort = caseSort(ask.cases)!;
  const setSort = (next: CaseSort) => onChange({ ...query, court: { ...ask, cases: { ...ask.cases, sort: next } }, page: 1 });
  const named = new Map((answer?.names ?? []).map((n) => [`${n.dim}\u0000${n.code}`, n]));
  const nameOf: NameOf = (dim, code) => named.get(`${dim}\u0000${code}`) ?? { label: courtValueLabel(dim, code, null) };
  const total = answer?.total ?? 0;
  const pageCount = Math.max(1, Math.min(Math.ceil(total / per), PAGE_MAX));
  const csvNote = answer ? csvCapNote(total) : null;

  return (
    <section aria-labelledby="court-cases-heading" className="@container scroll-mt-24">
      <h2 id="court-cases-heading" className={cn(SECTION_TITLE, !heading && "sr-only")}>
        {kind === "decided" ? "Cases a judge decided" : "Cases waiting for a decision"}
      </h2>{" "}
      {heading}{" "}
      {views}{" "}
      {answer ? (
        total > 0 && answer.file ? (
          <p className="mt-5 max-w-3xl text-lg leading-relaxed">
            <strong className="font-mono tabular-nums">{formatInt(total)}</strong>
            {` ${total === 1 ? "case" : "cases"} ${kind === "decided" ? "decided" : `waiting on ${longDate(answer.file.asOf)}`}`}
            {kind === "decided" && !ask.filters.fy.length && !ask.cases.from && !ask.cases.to ? ` from FY${answer.file.firstFy} to FY${answer.file.lastFy}` : ""}
            {"."}
          </p>
        ) : null
      ) : (
        <p className="mt-5 min-h-7 text-lg text-soft" aria-hidden="true" />
      )}{" "}
      <div className="mt-3 border-b-2 border-foreground pb-4 @3xl:pb-0">
        <label className="block max-w-72 text-sm font-semibold @3xl:hidden">
          Sort{" "}
          <select
            value={`${sort.key}-${sort.dir}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split("-") as [CaseColumn, "asc" | "desc"];
              setSort({ key, dir });
            }}
            className={`mt-1 block w-full max-w-full ${FIELD_BOX}`}
          >
            {CASE_COLUMNS[kind].flatMap((key) => {
              const first = firstDir(key, kind);
              return [first, first === "asc" ? "desc" : "asc"].map((dir) => (
                <option key={`${key}-${dir}`} value={`${key}-${dir}`}>
                  {sortWords(key, dir as "asc" | "desc", kind)}
                </option>
              ));
            })}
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
          <div aria-hidden="true" className="space-y-3">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : total === 0 ? (
          <div className="bg-tint p-4 sm:p-6">
            <p className="text-lg font-semibold">No case matches this search.</p>{" "}
            <p className="mt-1 text-base">Take a filter off above, or widen the range of days.</p>
          </div>
        ) : (
          <>
            <CaseRows
              rows={answer.rows}
              kind={kind}
              columns={CASE_COLUMNS[kind].filter((c) => !oneValue(ask, c) || c === sort.key)}
              sort={sort}
              asOf={answer.file?.asOf ?? null}
              busy={busy}
              nameOf={nameOf}
              onSort={(key) => setSort(nextSort(key, sort, kind))}
            />{" "}
            <Pagination
              className="mt-6"
              page={Math.min(query.page, pageCount)}
              pageCount={pageCount}
              onPage={(page) => onChange({ ...query, page })}
              total={total}
              perPage={per}
              noun="cases"
              label="Pages of court cases"
              scrollTo={scrollTo}
              per={{ per, options: PER_PAGE_OPTIONS, setPer: (n) => onChange({ ...query, per: n, page: 1 }) }}
            />{" "}
            <PageCapNote total={total} per={per} narrow="Narrow it by a court, a judge, a nationality or a day range" />{" "}
            <div className="mt-6 text-sm">
              <a
                href={apiUrl("court-cases", { ...query, page: 1 }, { format: "csv" })}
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
      <div className="mt-6 max-w-3xl space-y-2 text-sm text-soft">
        {answer?.file ? <p>{`From EOIR's case file dated ${longDate(answer.file.asOf)}, which has no names.`}</p> : null}{" "}
        <p>{`Left out of every row: ${LEFT_OUT}.`}</p>
      </div>
    </section>
  );
}

const TH = "px-2 py-2 text-left align-bottom text-sm font-semibold";
const TD = "px-2 py-2 align-top";

function EndingChip({ c }: { c: CourtCase }) {
  const { label, tint } = caseEnding(c);
  return (
    <TintChip tint={tint} className="shrink whitespace-normal text-left">
      {label}
    </TintChip>
  );
}

/** A waiting case's hearing in words: the one ahead, or that none is set after the last. */
function hearingWords(c: CourtCase, asOf: string | null): string {
  if (!c.hearing) return "No hearing day recorded";
  return hearingAhead(c, asOf) ? `Hearing ${shortDate(c.hearing)}` : `None set since ${shortDate(c.hearing)}`;
}

/** An opened row: what the file says in sentences, then the court's and the judge's own pages. */
function Facts({ c, kind, asOf, nameOf }: { c: CourtCase; kind: CaseKind; asOf: string | null; nameOf: NameOf }) {
  const pages = (["court", "judge"] as const).map((dim) => nameOf(dim, c[dim])).filter((n) => n.href);
  return (
    <div className="max-w-3xl space-y-1.5 text-base leading-relaxed">
      {caseFacts(c, kind, asOf, nameOf("case_type", c.case_type).label).map((f) => (
        <Fragment key={f}>
          <p>{f}</p>{" "}
        </Fragment>
      ))}
      {pages.length ? (
        <p className="flex flex-wrap gap-x-5">
          {pages.map((n) => (
            <Fragment key={n.href}>
              <IntentLink href={n.href!} className="link inline-flex min-h-11 items-center">
                {n.label}
              </IntentLink>{" "}
            </Fragment>
          ))}
        </p>
      ) : null}
    </div>
  );
}

function CaseRows({
  rows,
  kind,
  columns,
  sort,
  asOf,
  busy,
  nameOf,
  onSort,
}: {
  rows: CourtCase[];
  kind: CaseKind;
  columns: readonly CaseColumn[];
  sort: CaseSort;
  asOf: string | null;
  busy: boolean;
  nameOf: NameOf;
  onSort: (key: CaseColumn) => void;
}) {
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const id = useId();
  const toggle = (row: number) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(row)) next.add(row);
      return next;
    });
  const cell = (c: CourtCase, column: CaseColumn): ReactNode => {
    if (column === "outcome") return <EndingChip c={c} />;
    if (column === "represented") return c.represented ? "Yes" : "No";
    if (isNamed(column)) {
      const n = nameOf(column, c[column]);
      return n.href ? (
        <IntentLink href={n.href} className="link">
          {n.label}
        </IntentLink>
      ) : (
        n.label
      );
    }
    const day = c[column];
    return day ? <span className="whitespace-nowrap">{shortDate(day)}</span> : <span className="text-soft">None recorded</span>;
  };
  return (
    <div aria-busy={busy || undefined} className={cn("transition-opacity duration-150 motion-reduce:transition-none", busy && "opacity-50")}>
      {/* A phone or a tablet, wherever the columns wouldn't all fit: a card each, opening in place. */}
      <ul className="@3xl:hidden">
        {rows.map((c) => (
          <li key={c.id} className="border-b-2 border-border">
            <details className="group/fold">
              <summary className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-3 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 space-y-1.5 text-base">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {kind === "decided" ? (
                      <>
                        <EndingChip c={c} />{" "}
                        <span className="text-sm text-soft">{c.decided ? shortDate(c.decided) : null}</span>
                      </>
                    ) : (
                      <span className="font-semibold">{hearingWords(c, asOf)}</span>
                    )}
                  </span>{" "}
                  <span className="block break-words">
                    <span className="font-semibold">{nameOf("court", c.court).label}</span>
                    {c.judge ? `, judge: ${nameOf("judge", c.judge).label}` : null}
                  </span>{" "}
                  <span className="block break-words text-sm text-soft">
                    {`${nameOf("nationality", c.nationality).label}, ${courtValueLabel("represented", c.represented ? "yes" : "no").toLowerCase()}`}
                  </span>
                </span>{" "}
                <FoldCaret />
              </summary>{" "}
              <div className="pb-5">
                <Facts c={c} kind={kind} asOf={asOf} nameOf={nameOf} />
              </div>
            </details>
          </li>
        ))}
      </ul>{" "}
      {/* A wide screen: one row each, every column sorting both ways, its first cell opening the row. */}
      <ScrollBox label="Court cases" className="hidden @3xl:block" cue>
        <table className="w-full border-collapse">
          <caption className="sr-only">Immigration court cases, one row each. The day in each row opens what the file says of the case.</caption>
          <thead className="border-b-2 border-foreground">
            <tr>
              {columns.map((key) => {
                const dir = sort.key === key ? sort.dir : null;
                return (
                  <th key={key} scope="col" aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined} className={TH}>
                    <button
                      type="button"
                      onClick={() => onSort(key)}
                      className="inline-flex min-h-11 items-end gap-1 text-left font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>{caseColumnLabel(key, kind)}</span>{" "}
                      <SortMark dir={dir} />
                    </button>{" "}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const shown = open.has(c.id);
              const facts = `${id}-${c.id}`;
              return (
                <Fragment key={c.id}>
                  <tr className={cn(!shown && "border-b border-border")}>
                    {columns.map((key, i) => (
                      <td key={key} className={cn(TD, i === 0 && "py-0")}>
                        {i === 0 ? (
                          <button
                            type="button"
                            aria-expanded={shown}
                            aria-controls={shown ? facts : undefined}
                            onClick={() => toggle(c.id)}
                            className="inline-flex min-h-11 items-center gap-1.5 text-left font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <CaretDownIcon aria-hidden="true" weight="bold" className={cn("size-4 shrink-0", !shown && "-rotate-90")} />{" "}
                            <span>{cell(c, key)}</span>{" "}
                            <span className="sr-only">what the file says of this case</span>
                          </button>
                        ) : (
                          cell(c, key)
                        )}{" "}
                      </td>
                    ))}
                  </tr>
                  {shown ? (
                    <tr id={facts} className="border-b border-border">
                      <td colSpan={columns.length} className="px-2 pb-5 pl-8">
                        <Facts c={c} kind={kind} asOf={asOf} nameOf={nameOf} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </ScrollBox>
    </div>
  );
}
