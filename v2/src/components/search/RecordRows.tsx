"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { Fragment, useRef, type MouseEvent, type ReactNode, type RefObject } from "react";

import type { RecordWire } from "./searchParts";
import { IntentLink } from "@/components/ui/intent-link";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { keepWhole } from "@/components/ui/keep-whole";
import { Pagination, PER_PAGE_OPTIONS } from "@/components/ui/pagination";
import { ScrollBox } from "@/components/ui/scroll-box";
import { SortMark } from "@/components/ui/sort-mark";
import { formatDays, formatInt, lowerFirst } from "@/lib/format";
import { csvCapNote } from "@/lib/lists/serverList";
import { addressOf, apiUrl, DEFAULT_VIEW } from "@/lib/search/address";
import { SEARCH_PATH } from "@/lib/search/paths";
import {
  columnsOf,
  fieldOf,
  groupable,
  groupAsk,
  measuresOf,
  MIXED_REPORTS,
  middleOf,
  sortOf,
  valueWords,
  type RecordAsk,
  type RecordField,
  type RecordRow,
  type RecordSet,
  type RecordSort,
} from "@/lib/search/records";
import { PAGE_MAX, type SearchQuery } from "@/lib/search/query";
import { cn } from "@/lib/utils";
import { DidYouMean, nameSuggestionChips, useNameSuggestions } from "./DidYouMean";
import { PageCapNote } from "./PageCapNote";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";
import { RowsSkeleton } from "@/components/search/RowsSkeleton";

/**
 * A list of records in the master search (Dec 14 2026): employers or law firms as rows, or counted by any mix of their
 * choices and bands (src/lib/search/records.ts).
 *
 * The answer first (how many match, and what they add up to), then what each row stands for (Group by, one or several:
 * none lists the records themselves), then the rows: a card each on a phone, a table whose every column sorts on a wide
 * screen. Each record links to its page. The file holds the view on screen, up to the site's row cap. Every choice is in
 * the address, so a link reopens exactly this view.
 */

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The order a first press on a column gives: counts and sums highest first, names A to Z, years newest first. */
function firstDir(set: RecordSet, key: string): "asc" | "desc" {
  if (key === "n") return "desc";
  const f = fieldOf(set, key);
  return f?.kind === "number" || f?.kind === "date" || f?.firstYear ? "desc" : "asc";
}

function nextSort(set: RecordSet, key: string, sort: RecordSort): RecordSort {
  if (sort.key !== key) return { key, dir: firstDir(set, key) };
  return { key, dir: sort.dir === "asc" ? "desc" : "asc" };
}

/** "PERM filings" stays as it is; "Certified" reads "certified" inside a sentence. */

/** A column's name in a view: a group's or a field's label, a sum's with "(total)", "Employers" for each group's rows. */
function columnLabel(set: RecordSet, key: string, group: readonly string[]): string {
  if (key === "n") return capital(set.many);
  const m = group.length && !group.includes(key) ? measure(set, key) : null;
  return m ? m.label : fieldOf(set, key)!.label;
}

/** A counts view's figure by its key. */
const measure = (set: RecordSet, key: string) => measuresOf(set).find((m) => m.key === key) ?? null;

/** A sort's words for the phone's sort list. */
function sortWords(set: RecordSet, key: string, dir: "asc" | "desc", group: readonly string[]): string {
  const m = group.length && !group.includes(key) ? measure(set, key) : null;
  const f = m?.field ?? fieldOf(set, key);
  if (key === "n") return dir === "desc" ? `Most ${set.many} first` : `Fewest ${set.many} first`;
  if (!f) return key;
  const label = m?.label ?? f.label;
  if (m?.thin) return `${label}, ${dir === "desc" ? "longest" : "shortest"} first`;
  if (f.kind === "text") return `${label}, ${dir === "asc" ? "A to Z" : "Z to A"}`;
  if (f.firstYear) return dir === "desc" ? "Newest year first" : "Oldest year first";
  if (f.kind === "date") return `${label}, ${dir === "desc" ? "newest" : "oldest"} first`;
  if (f.kind === "choice") return `${label}, ${dir === "asc" ? "A to Z" : "Z to A"}`;
  if (f.unit === "rank") return `${label}, ${dir === "asc" ? "top first" : "bottom first"}`;
  return `${label}, ${dir === "desc" ? "highest" : "lowest"} first`;
}

/** The keys a view can sort by: its columns as listed. */
function sortKeys(set: RecordSet, ask: RecordAsk): string[] {
  const { group } = ask;
  if (!group.length) return columnsOf(set).map((f) => f.key);
  return [...group, "n", ...measuresOf(set, ask).filter((m) => !group.includes(m.key)).map((m) => m.key)];
}

export function RecordRows({
  set,
  query,
  answer: given,
  busy,
  failure,
  onRetry,
  onChange,
  per,
  heading,
  scrollTo,
}: {
  set: RecordSet;
  query: SearchQuery;
  answer: RecordWire | undefined;
  busy: boolean;
  /** The route's own words when the read failed, null otherwise. */
  failure: string | null;
  onRetry: () => void;
  onChange: (next: SearchQuery) => void;
  /** Rows a page: the reader's pick, or the screen's default. */
  per: number;
  /** Shown above the answer when the page lists DOL's cases too. */
  heading?: ReactNode;
  scrollTo?: RefObject<HTMLElement | null>;
}) {
  const ask = query.records;
  // While a new grouping is on its way the rows on screen are still the last one's, drawn under their own columns: under
  // the new ones every value would read as empty. Another list's rows are never drawn as this one's.
  const answer = given?.set === set.key ? given : undefined;
  const drawn = answer && answer.group.join() !== ask.group.join() ? { ...ask, group: answer.group, sort: answer.sort } : ask;
  const set_ = (records: Partial<RecordAsk>) => onChange({ ...query, records: { ...ask, ...records }, page: 1 });
  const sort = sortOf(set, ask);
  const toggleGroup = (key: string) => {
    const group = ask.group.includes(key) ? ask.group.filter((x) => x !== key) : [...ask.group, key];
    // A sort that no longer fits goes back to the view's own.
    set_({ group, sort: null });
  };
  const pageCount = Math.max(1, Math.min(Math.ceil((answer?.groups ?? 0) / per), PAGE_MAX));
  const csvNote = answer ? csvCapNote(answer.groups) : null;
  const groupFields = set.fields.filter(groupable);
  const keys = sortKeys(set, ask);
  const headingId = `records-${set.key}-heading`;
  const section = useRef<HTMLElement>(null);
  // A group's name opens the rows it counted, from the answer on screen: none while another is on its way.
  const opening =
    drawn.group.length && !busy
      ? (values: RecordRow["values"]) => {
          const records = groupAsk(set, drawn, answer?.opened, values);
          if (!records) return null;
          const next = { ...query, records, page: 1 };
          return {
            href: `${SEARCH_PATH}${addressOf(next, DEFAULT_VIEW)}`,
            // A plain press stays on this page; a new tab takes the address.
            onClick: (e: MouseEvent) => {
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              onChange(next);
              section.current?.focus({ preventScroll: true });
              section.current?.scrollIntoView();
            },
          };
        }
      : null;

  return (
    <section ref={section} tabIndex={-1} aria-labelledby={headingId} className="scroll-mt-24 focus:outline-none">
      <h2 id={headingId} className={cn(SECTION_TITLE, !heading && "sr-only")}>
        {keepWhole(set.label)}
      </h2>{" "}
      {heading}{" "}
      <AnswerLine set={set} answer={answer} ask={drawn} />{" "}
      {groupFields.length ? (
        <fieldset className="mt-5">
          <legend className="font-heading text-base font-bold">Group by</legend>{" "}
          <p className="text-sm text-soft">{`None lists the ${set.many} themselves. Pick one or several: each row is one mix of them.`}</p>{" "}
          <div className="mt-2 flex flex-wrap gap-2">
            {groupFields.map((f) => {
              const on = ask.group.includes(f.key);
              return (
                <Fragment key={f.key}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleGroup(f.key)}
                    className={cn(
                      "min-h-11 border-2 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      // One weight in both states, so a pick never nudges the buttons after it.
                      on ? "border-foreground bg-primary text-primary-foreground" : "border-border bg-card hover:border-foreground",
                    )}
                  >
                    {/* Named apart from the filter that shares its word. */}
                    <span className="sr-only">Group by</span>{" "}
                    <span>{keepWhole(f.label)}</span>
                  </button>{" "}
                </Fragment>
              );
            })}
          </div>
        </fieldset>
      ) : null}{" "}
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-b-2 border-foreground pb-4">
        <label className="block w-full min-w-0 text-sm font-semibold sm:hidden">
          Sort{" "}
          <select
            value={`${sort.key}-${sort.dir}`}
            onChange={(e) => {
              const dir = e.target.value.endsWith("-asc") ? "asc" : "desc";
              set_({ sort: { key: e.target.value.replace(/-(asc|desc)$/, ""), dir } });
            }}
            className={`mt-1 block w-full ${FIELD_BOX}`}
          >
            {keys.flatMap((key) =>
              (["desc", "asc"] as const).map((dir) => (
                <option key={`${key}-${dir}`} value={`${key}-${dir}`}>
                  {sortWords(set, key, dir, ask.group)}
                </option>
              )),
            )}
          </select>
        </label>{" "}
        {answer && answer.groups > 0 ? (
          <div className="text-sm">
            <a
              href={apiUrl("records", { ...query, page: 1 }, { format: "csv" })}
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
          <RowsSkeleton />
        ) : answer.groups === 0 ? (
          <div className="bg-tint p-4 sm:p-6">
            <p className="text-lg font-semibold">{`No ${set.one} matches this view.`}</p>{" "}
            <p className="mt-1 text-base">Take a filter off, or look for fewer words.</p>{" "}
            {set.family && query.text ? <CloseNames family={set.family} words={query.text} /> : null}
          </div>
        ) : (
          <>
            <Rows set={set} rows={answer.rows} opening={opening} ask={drawn} sort={drawn === ask ? sort : answer.sort} busy={busy} onSort={(key) => set_({ sort: nextSort(set, key, sort) })} />{" "}
            <Pagination
              className="mt-6"
              page={Math.min(query.page, pageCount)}
              pageCount={pageCount}
              onPage={(page) => onChange({ ...query, page })}
              total={answer.groups}
              perPage={per}
              noun={drawn.group.length ? "rows" : set.many}
              label={`Pages of ${set.label}`}
              scrollTo={scrollTo}
              per={{ per, options: PER_PAGE_OPTIONS, setPer: (n) => onChange({ ...query, per: n, page: 1 }) }}
            />{" "}
            <PageCapNote total={answer.groups} per={per} />
          </>
        )}
      </div>{" "}
      <p className="mt-6 max-w-3xl text-sm text-soft">{keepWhole(set.source)}</p>
    </section>
  );
}

/** A list that holds nothing under the words typed: the closest employers or law firms by name, each opening its page. */
function CloseNames({ family, words }: { family: "employer" | "firm"; words: string }) {
  const { suggestions, loading } = useNameSuggestions(family === "firm" ? "attorney" : "employer", words, true);
  return <DidYouMean className="mt-4" suggestions={nameSuggestionChips(suggestions.slice(0, 5))} loading={loading} />;
}

/** How many match and what they add up to, in one sentence, before anything to pick. */
function AnswerLine({ set, answer, ask }: { set: RecordSet; answer: RecordWire | undefined; ask: RecordAsk }) {
  if (!answer) return <p className="mt-3 min-h-7 text-lg text-soft" aria-hidden="true" />;
  const n = answer.total.n;
  if (n === 0) return null;
  const within = middleOf(set)?.within;
  const sums = set.lead
    .map((k) => fieldOf(set, k))
    .filter((f): f is RecordField => !!f && f.kind === "number" && !!f.sum)
    .filter((f) => !(f.held || f.stock) || answer.total.sums[f.key] !== undefined)
    .slice(0, 2)
    .map((f) => `${formatInt(answer.total.sums[f.key] ?? 0)} ${lowerFirst(f.label)}`);
  return (
    <p className="mt-3 max-w-3xl text-lg leading-relaxed">
      <strong className="font-mono tabular-nums">{formatInt(n)}</strong>
      {` ${n === 1 ? `${set.one} matches` : `${set.many} match`}`}
      {answer.group.length && answer.groups > 1 ? `, in ${formatInt(answer.groups)} rows` : ""}
      {sums.length ? keepWhole(`, with ${sums.join(" and ")} between them`) : ""}
      {"."}
      {answer.total.wait ? (
        <>
          {" The middle wait is "}
          <strong className="font-mono tabular-nums">{formatDays(answer.total.wait.middle)}</strong>
          {answer.total.wait.p90 === null ? null : (
            <>
              {", and 9 in 10 took "}
              <strong className="font-mono tabular-nums">{formatDays(answer.total.wait.p90)}</strong>
              {" or less"}
            </>
          )}
          {"."}
        </>
      ) : within && answer.total.wait === undefined && !ask.group.includes(within) ? (
        ` Pick one ${lowerFirst(fieldOf(set, within)!.label)}, or group by it, for its middle wait.`
      ) : null}
    </p>
  );
}

const TH = "px-2 py-2 text-left align-bottom text-sm font-semibold";
const TD = "px-2 py-2 align-top";

/**
 * A cell's words: a number by its unit, a choice by its name. An empty one shows a quiet dash, and says so to a screen
 * reader, unless it was held back or it names a group's row.
 */
function Cell({ f, v, grouped }: { f: RecordField; v: string | number | null | undefined; grouped: boolean }) {
  if (!f.held && (v === null || v === undefined || (v === "" && !f.blank)) && !grouped) {
    return (
      <>
        <span aria-hidden="true" className="text-soft">–</span>{" "}
        <span className="sr-only">{f.kind === "text" ? "No name given" : "None recorded"}</span>
      </>
    );
  }
  return <>{keepWhole(valueWords(f, v, grouped))}</>;
}

function Rows({
  set,
  rows,
  opening,
  ask,
  sort,
  busy,
  onSort,
}: {
  set: RecordSet;
  rows: RecordRow[];
  /** Where a counts view's row leads, or null where it can't be opened. */
  opening: ((values: RecordRow["values"]) => { href: string; onClick: (e: MouseEvent) => void } | null) | null;
  ask: RecordAsk;
  sort: RecordSort;
  busy: boolean;
  onSort: (key: string) => void;
}) {
  const { group } = ask;
  const grouped = group.length > 0;
  const has = (r: RecordRow, key: string) => r.values[key] !== null && r.values[key] !== undefined && r.values[key] !== "";
  const filled = (key: string) => rows.some((r) => has(r, key));
  // A column empty in every row shown isn't drawn, but for the name and the column the list is ordered by.
  const drawn = (k: string) => grouped || k === set.title || k === sort.key || filled(k);
  const keys = sortKeys(set, ask).filter(drawn);
  const figure = (key: string) => (grouped && !group.includes(key) ? measure(set, key) : null);
  const numeric = (key: string) => key === "n" || !!figure(key) || (fieldOf(set, key)?.kind === "number" && !group.includes(key));
  const display = (r: RecordRow, key: string) => {
    if (key === "n") return <span className="font-mono tabular-nums">{formatInt(Number(r.values.n ?? 0))}</span>;
    const m = figure(key);
    const f = m?.field ?? fieldOf(set, key)!;
    const v = r.values[m?.value ?? key];
    if (m?.thin) {
      return v === null || v === undefined ? (
        <span className="text-soft">{m.thin}</span>
      ) : (
        <span className="font-mono whitespace-nowrap tabular-nums">{formatDays(Number(v))}</span>
      );
    }
    if (m?.field.stock && (v === null || v === undefined)) return <span className="text-soft">{MIXED_REPORTS}</span>;
    const words = <Cell f={f} v={v} grouped={grouped && group.includes(key)} />;
    if (!grouped && key === set.title && r.sourceUrl) return <NewTabLink href={r.sourceUrl} inline>{words}</NewTabLink>;
    if (!grouped && key === set.title && r.href) {
      return (
        <IntentLink href={r.href} className="link">
          {words}
        </IntentLink>
      );
    }
    return f.kind === "number" && !group.includes(key) ? <span className="font-mono tabular-nums">{words}</span> : words;
  };
  // A counts row's name, linked to the rows it counted: every group of the row in its accessible name.
  const named = (r: RecordRow, fields: readonly string[], className: string) => {
    const shown = fields.map((k, j) => (
      <Fragment key={k}>
        {j > 0 ? ", " : null}
        {display(r, k)}
      </Fragment>
    ));
    const to = opening?.(r.values);
    if (!to) return shown;
    const n = Number(r.values.n ?? 0);
    const all = group.map((k) => valueWords(fieldOf(set, k)!, r.values[k], true)).join(", ");
    return (
      <IntentLink href={to.href} onClick={to.onClick} className={className} aria-label={`${all}: ${formatInt(n)} ${n === 1 ? set.one : set.many}`}>
        <span>{shown}</span>
      </IntentLink>
    );
  };
  const head = (key: string) => {
    const dir = sort.key === key ? sort.dir : null;
    return (
      <th key={key} scope="col" aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined} className={cn(TH, numeric(key) && "text-right")}>
        <button
          type="button"
          onClick={() => onSort(key)}
          className={cn(
            "inline-flex min-h-11 items-center gap-1 font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            numeric(key) && "flex-row-reverse text-right",
          )}
        >
          <span>{keepWhole(columnLabel(set, key, group))}</span>{" "}
          <SortMark dir={dir} />
        </button>{" "}
      </th>
    );
  };
  const rowKey = (r: RecordRow, i: number) =>
    grouped
      ? group.map((k) => String(r.values[k] ?? "")).join("|") || "all"
      : `${set.link ? String(r.values[set.link.slug] ?? "") : set.tie.map((c) => String(r.values[c] ?? "")).join("|")}-${i}`;
  // A phone's card: the name (or the groups), then the set's lead figures.
  const cardKeys = grouped ? ["n", ...measuresOf(set, ask).filter((m) => (m.thin || set.lead.includes(m.key)) && !group.includes(m.key)).map((m) => m.key)] : set.lead;
  return (
    <div aria-busy={busy || undefined} className={cn("transition-opacity duration-150 motion-reduce:transition-none", busy && "opacity-50")}>
      <ul className="divide-y-2 divide-border border-b-2 border-border sm:hidden">
        {rows.map((r, i) => (
          <li key={rowKey(r, i)} className="py-3">
            <p className="text-base font-semibold">
              {grouped ? named(r, group, "link inline-flex min-h-11 items-center") : display(r, set.title)}
            </p>{" "}
            <dl className="mt-1 grid grid-cols-1 gap-x-4 text-sm min-[360px]:grid-cols-2 [&>*]:min-w-0">
              {cardKeys.filter((k) => drawn(k) && (!set.sparse || grouped || has(r, k))).map((k) => (
                <div key={k} className="flex items-baseline justify-between gap-2">
                  <dt className="text-soft">{keepWhole(columnLabel(set, k, group))}</dt>{" "}
                  <dd>{display(r, k)}</dd>{" "}
                </div>
              ))}
            </dl>{" "}
          </li>
        ))}
      </ul>{" "}
      <ScrollBox label={set.label} className="hidden sm:block" cue>
        <table className="w-full border-collapse">
          <caption className="sr-only">{grouped ? `${set.label}, one row for each mix of the picked groups` : set.label}{" "}</caption>
          <thead className="border-b-2 border-foreground">
            <tr>{keys.map(head)}</tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={rowKey(r, i)} className="border-b border-border">
                {keys.map((k) => (
                  <td key={k} className={cn(TD, numeric(k) ? "text-right" : k === set.title ? "min-w-56" : "min-w-36")}>
                    {grouped && k === group[0] ? named(r, [k], "link") : display(r, k)}{" "}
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

