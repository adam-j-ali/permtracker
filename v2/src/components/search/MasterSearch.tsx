"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { CircleNotchIcon } from "@phosphor-icons/react";
import Link from "next/link";

import { CaseSearchBox } from "./CaseSearchBox";
import { batchParam } from "@/lib/search/numbers";
import { ComparePanel } from "./ComparePanel";
import { FilterChips } from "./FilterChips";
import { FilterPanel } from "./FilterPanel";
import { FilterSheet } from "./FilterSheet";
import { PeriodView } from "./PeriodView";
import { ResultsList } from "./ResultsList";
import { StatusMix } from "./StatusMix";
import { useFacets } from "./useFacets";
import { useSearchAddress } from "./useSearchAddress";
import type { CompareWire, ListAnswer, SeriesAnswer } from "./searchParts";
import { DidYouMean, useNameSuggestions } from "@/components/search/DidYouMean";
import { EmployerFollowForm } from "@/components/employers/EmployerFollowForm";
import { ChoiceRow } from "@/components/ui/choice-row";
import { CopyButton } from "@/components/ui/copy-button";
import { Pagination, PER_PAGE_OPTIONS, useNarrowScreen } from "@/components/ui/pagination";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { KIND_NOUN } from "@/lib/search/suggestTypes";
import {
  addressOf,
  apiUrl,
  chipsOf,
  DEFAULT_VIEW,
  EXAMPLES,
  readAddress,
  SORT_LABEL,
  targetFor,
  type SearchView,
} from "@/lib/search/address";
import { MERGED_PAGE_MAX } from "@/lib/search/engine";
import { tablesFor } from "@/lib/search/plan";
import { PAGE_MAX, SORTS, type SearchQuery, type Sort, type StatusGroup } from "@/lib/search/query";
import type { Period } from "@/lib/search/periods";
import { dayFromNumber, dayNumber, easternDay } from "@/lib/time";

/**
 * The master search (U1, Dec 2026): every DOL case we hold, any filter alone or together, any sort, as a list or as
 * bars by period with a comparison, every choice held in the address so any search can be shared.
 *
 * First things first: the box, then the answer (how many cases match and where they stand), the filters on it as
 * chips, then the list or the bars. On a wide screen the filters stand beside the answer and apply at once; on a
 * phone they open in a sheet that applies them together. A case number or receipt typed, or carried in a link, opens
 * that case's own page. Each part reads one view of /api/search (src/app/api/search/route.ts).
 */

/** The bars a day or week view draws when the search names no range for its date: a screen's worth, never 1,000. */
const WINDOW_DAYS: Partial<Record<SearchView["grain"], number>> = { day: 90, week: 730 };

/** The search the bars read: a day or week view without its own range gets the last few months or two years. */
function seriesQuery(q: SearchQuery, view: SearchView, today: string): { query: SearchQuery; note?: string } {
  const days = WINDOW_DAYS[view.grain];
  const [from, to] = view.lens === "filed" ? [q.filedFrom, q.filedTo] : [q.decidedFrom, q.decidedTo];
  if (!days || from || to) return { query: q };
  const start = dayFromNumber(dayNumber(today) - days + 1);
  const window = view.lens === "filed" ? { filedFrom: start } : { decidedFrom: start };
  return {
    query: { ...q, ...window },
    note: `The last ${view.grain === "day" ? "90 days" : "two years"}. Set a ${view.lens === "filed" ? "filing" : "decision"} range in the filters to see others.`,
  };
}

/**
 * The search with a line typed in its box: two or more case numbers become the list (the receipts and mistyped pieces
 * carried along, so the address names each one it leaves out), and anything else the words.
 */
export function withTyped(q: SearchQuery, line: string): SearchQuery {
  const listed = batchParam(line);
  return listed ? { ...q, text: null, numbers: listed.split(","), page: 1 } : { ...q, text: line || null, page: 1 };
}

export function MasterSearch({
  socNames = {},
  defaults,
  afterBox,
}: {
  /** Shown right under the box and its filters: how fresh the search is. */
  afterBox?: ReactNode;
  /** Occupation names by job code, for the occupation filter and its chip. */
  socNames?: Record<string, string>;
  /** The search an address with none opens: a page that is a preset of this search (/perm-cases). */
  defaults?: Partial<SearchQuery>;
}) {
  const address = useSearchAddress();
  const { view, refused: addressRefused, carried, ready, go, perChosen } = address;
  const bare = addressOf(address.query, DEFAULT_VIEW) === "";
  const query = useMemo(() => (defaults && bare ? { ...address.query, ...defaults } : address.query), [address.query, defaults, bare]);
  const narrow = useNarrowScreen();
  const today = ready ? easternDay() : "";
  const top = useRef<HTMLDivElement>(null);
  const per = perChosen ? query.per : narrow ? 10 : 25;
  const asked: SearchQuery = { ...query, per };
  const target = ready ? targetFor(query.text ?? "") : null;
  const live = ready && !target;

  // A case number or receipt in a link opens its own page, as one typed does.
  useEffect(() => {
    if (target) window.location.replace(target);
  }, [target]);

  const list = usePublicQuery<ListAnswer>(live && view.mode === "list" ? apiUrl("list", asked, {}, carried) : "skip");
  const counts = useFacets(query, carried, live);
  const series = useMemo(() => (today ? seriesQuery(query, view, today) : null), [query, view, today]);
  const bars = usePublicQuery<SeriesAnswer>(
    live && view.mode === "period" && series ? apiUrl("series", series.query, { grain: view.grain, lens: view.lens }, carried) : "skip",
  );
  const compare = usePublicQuery<CompareWire>(
    live && view.mode === "period" && view.compare
      ? apiUrl("compare", query, { preset: view.compare, grain: view.grain, lens: view.lens, ...(view.focus ? { focus: view.focus } : {}) }, carried)
      : "skip",
  );

  const answer = list.data ?? (list.failed ? undefined : list.previous);
  // An occupation an old link named by its page comes back as its job code: the address takes the code.
  useEffect(() => {
    if (!list.data || !carried.has("occupation")) return;
    go({ ...readAddress(new URLSearchParams(list.data.query)).query, per: address.query.per }, view, { replace: true });
  }, [list.data, carried, go, view, address.query.per]);

  const show = (next: SearchQuery, nextView: SearchView = view) => go(next, nextView);
  const names = useMemo(() => {
    const rows = answer?.rows ?? [];
    type Row = (typeof rows)[number];
    // A picked employer's or firm's name, from a row of theirs on this page; the slug stands in until one shows.
    const byRow = (slugs: readonly string[], slugOf: (r: Row) => string | null, nameOf: (r: Row) => string | null) => {
      const out: Record<string, string> = {};
      for (const slug of slugs) {
        const row = rows.find((r) => slugOf(r) === slug);
        const name = row ? nameOf(row) : null;
        if (name) out[slug] = name;
      }
      return out;
    };
    return {
      employers: byRow(query.employers, (r) => r.employerSlug, (r) => r.employer),
      firms: byRow(query.firms, (r) => r.firmSlug, (r) => r.firm),
      socs: Object.fromEntries(query.socs.flatMap((c) => (socNames[c] ? [[c, socNames[c]!]] : []))),
    };
  }, [answer, query.employers, query.firms, query.socs, socNames]);
  // The email alert follows one employer: offered when exactly one is picked.
  const oneEmployer = query.employers.length === 1 ? query.employers[0]! : null;
  const addTo = (list: readonly string[], v: string) => (list.includes(v) ? [...list] : [...list, v]);

  const total = view.mode === "list" ? (answer?.total ?? null) : counts.total;
  const groupCounts = Object.fromEntries((counts.facets.status_group ?? []).map((v) => [v.value, v.n])) as Partial<Record<StatusGroup, number>>;
  const chipCounts: Record<string, number> = {};
  for (const v of counts.facets.program ?? []) chipCounts[`program:${v.value}`] = v.n;
  for (const v of counts.facets.status_group ?? []) chipCounts[`group:${v.value}`] = v.n;
  const refused = [...new Set([...addressRefused, ...(answer?.refused ?? [])])];
  const searched = chipsOf(query, {}).length > 0;
  const merged = tablesFor(query).length > 1;
  const pageCount = Math.max(1, Math.min(Math.ceil((answer?.total ?? 0) / per), merged ? MERGED_PAGE_MAX : PAGE_MAX));
  const words = query.text && !target ? query.text : "";
  const suggest = useNameSuggestions("all", words, live && list.data?.total === 0 && words.length >= 2);
  // Words that name an employer: one press narrows to that employer's page, which is what its email alert follows.
  const employers = useNameSuggestions("employer", words, live && words.length >= 2 && query.employers.length === 0 && (list.data?.total ?? 0) > 0);
  const marked = compare.data
    ? { base: compare.data.base.period.start, against: compare.data.against.period.start }
    : null;
  const shareUrl = ready ? `${window.location.origin}${window.location.pathname}${addressOf(query, view)}` : "";

  if (target) {
    return (
      <p role="status" className="mt-8 text-lg">
        Opening {query.text}…
      </p>
    );
  }

  return (
    <div ref={top} className="scroll-mt-24">
      <CaseSearchBox value={query.text ?? ""} onSearch={(w) => show(withTyped(query, w))} className="mt-6 sm:mt-8" />{" "}
      {/* Every way to narrow and order the cases, on a phone's first screen; the wide screen has its panel. */}
      <FilterSheet query={query} carried={carried} onApply={(q) => show(q)} socNames={socNames} names={names} quick className="mt-4 lg:hidden" />{" "}
      {afterBox}{" "}
      {!searched && !defaults ? (
        <div className="mt-4">
          <p className="text-sm font-semibold">Or start from one of these</p>{" "}
          <ul className="mt-2 flex flex-wrap gap-2">
            {EXAMPLES.map((e) => (
              <li key={e.href}>
                <Link
                  href={e.href}
                  onClick={(ev) => {
                    ev.preventDefault();
                    const next = readAddress(new URLSearchParams(e.href.split("?")[1] ?? ""));
                    show(next.query, next.view);
                  }}
                  className="inline-flex min-h-11 items-center border-2 border-border bg-card px-3 text-sm hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {keepWhole(e.label)}
                </Link>{" "}
              </li>
            ))}
          </ul>
        </div>
      ) : null}{" "}
      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-[14rem_minmax(0,1fr)] [&>*]:min-w-0">
        <aside aria-labelledby="filters-heading" className="hidden lg:block">
          <a href="#matching-cases" className="sr-only focus:not-sr-only focus:mb-3 focus:inline-flex focus:min-h-11 focus:items-center focus:bg-card focus:px-3 focus:underline">
            Skip the filters to the cases
          </a>{" "}
          <h2 id="filters-heading" className="font-heading text-2xl font-bold">
            Filters
          </h2>{" "}
          <div className="mt-4">
            <FilterPanel query={query} onChange={(q) => show(q)} facets={counts.facets} onNeed={counts.need} socNames={socNames} names={names} idPrefix="side" />
          </div>
        </aside>{" "}
        <div>
          <h2 id="matching-cases" tabIndex={-1} className="sr-only">Matching cases</h2>{" "}
          <StatusMix
            total={total}
            counts={counts.facets.status_group ? groupCounts : null}
            picked={query.groups}
            onToggle={(g) =>
              show({ ...query, groups: query.groups.includes(g) ? query.groups.filter((x) => x !== g) : [...query.groups, g], page: 1 })
            }
            busy={!counts.settled && !counts.failed}
            updatedAt={answer?.updatedAt ?? null}
            programs={query.programs}
          />{" "}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <FilterChips query={query} names={names} counts={chipCounts} onChange={(q) => show(q)} />
          </div>{" "}
          {employers.suggestions.length > 0 ? (
            <div className="mt-4">
              <p className="text-sm font-semibold">Only one employer&apos;s cases, with email alerts for it</p>{" "}
              <ul className="mt-2 flex flex-wrap gap-2">
                {employers.suggestions.slice(0, 3).map((s) => (
                  <li key={s.slug}>
                    <button
                      type="button"
                      onClick={() => show({ ...query, text: null, employers: addTo(query.employers, s.slug), page: 1 })}
                      className="inline-flex min-h-11 items-center gap-2 border-2 border-border bg-card px-3 text-sm hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>{s.name}</span>{" "}
                      <span className="font-mono tabular-nums text-soft">{s.cases.toLocaleString("en-US")}</span>
                    </button>{" "}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}{" "}
          {refused.length > 0 ? (
            <ul className="mt-4 space-y-1 bg-tint p-4 text-sm" aria-label="What this search left out">
              {refused.map((r) => (
                <li key={r}>{r}.</li>
              ))}
            </ul>
          ) : null}{" "}
          <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-b-2 border-foreground pb-4">
            <ChoiceRow<SearchView["mode"]>
              label="Show as"
              options={[
                { value: "list", label: "List" },
                { value: "period", label: "Bars by period" },
              ]}
              value={view.mode}
              onChange={(mode) => show(query, { ...view, mode })}
            />{" "}
            <div className="flex flex-wrap items-end gap-3">
              {view.mode === "list" ? (
                <label className="block text-sm font-semibold">
                  Sort{" "}
                  <select
                    value={query.sort}
                    onChange={(e) => show({ ...query, sort: e.target.value as Sort, page: 1 })}
                    className="mt-1 block h-11 min-w-0 border-2 border-input bg-card px-2 text-base font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {SORTS.map((s) => (
                      <option key={s} value={s}>
                        {SORT_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          </div>{" "}
          <p role="status" className="mt-2 flex min-h-6 items-center gap-2 text-sm text-soft">
            {live && ((view.mode === "list" && !list.data && !list.failed) || (view.mode === "period" && !bars.data && !bars.failed)) ? (
              <>
                <CircleNotchIcon size={14} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />{" "}
                <span>Updating…</span>
              </>
            ) : null}
          </p>{" "}
          {view.mode === "list" ? (
            <div className="mt-2">
              {list.failed && !answer ? (
                <div role="alert" className="bg-tint p-4 text-base">
                  <p>{list.failure?.message ?? "The search couldn't be answered just now."}</p>{" "}
                  <button type="button" onClick={list.retry} className="link mt-2 min-h-11">
                    Try again
                  </button>
                </div>
              ) : answer && answer.total === 0 ? (
                <div className="bg-tint p-4 sm:p-6">
                  <p className="text-lg font-semibold">No case matches this search.</p>{" "}
                  <p className="mt-1 text-base">Take a filter off above, or widen a date range.</p>{" "}
                  <DidYouMean
                    className="mt-3"
                    loading={suggest.loading}
                    suggestions={suggest.suggestions.map((s) => ({
                      label: s.name,
                      note: KIND_NOUN[s.kind],
                      onPick: () =>
                        show({
                          ...query,
                          text: null,
                          page: 1,
                          ...(s.kind === "employer"
                            ? { employers: addTo(query.employers, s.slug) }
                            : s.kind === "attorney"
                              ? { firms: addTo(query.firms, s.slug) }
                              : { text: s.name }),
                        }),
                    }))}
                  />
                </div>
              ) : (
                <>
                  <ResultsList rows={answer?.rows ?? []} sort={query.sort} onSort={(sort) => show({ ...query, sort, page: 1 })} busy={!list.data} />{" "}
                  {answer ? (
                    <Pagination
                      className="mt-6"
                      page={Math.min(query.page, pageCount)}
                      pageCount={pageCount}
                      onPage={(page) => show({ ...query, page })}
                      total={answer.total}
                      perPage={per}
                      noun="cases"
                      label="Pages of cases"
                      scrollTo={top}
                      per={{ per, options: PER_PAGE_OPTIONS, setPer: (n) => show({ ...query, per: n, page: 1 }) }}
                    />
                  ) : null}
                  {merged && answer && Math.ceil(answer.total / per) > MERGED_PAGE_MAX ? (
                    <p className="mt-3 text-center text-sm text-soft">
                      A search across every program pages to page {MERGED_PAGE_MAX}. Pick a program, a date range or another sort
                      to reach the rest.
                    </p>
                  ) : null}
                </>
              )}
            </div>
          ) : (
            <div className="mt-6">
              <PeriodView
                programs={query.programs}
                points={bars.data?.points}
                failed={bars.failed}
                view={view}
                onView={(v) => show(query, v)}
                onPick={(p: Period) => {
                  const narrowed = view.lens === "filed" ? { filedFrom: p.start, filedTo: p.end } : { decidedFrom: p.start, decidedTo: p.end };
                  show({ ...query, ...narrowed, page: 1 }, { ...view, mode: "list" });
                }}
                note={series?.note}
                marked={marked}
              />{" "}
              <ComparePanel programs={query.programs} view={view} onView={(v) => show(query, v)} points={bars.data?.points} answer={compare.data} failed={compare.failed} />
            </div>
          )}{" "}
          {/* The next step after an answer: keep it (a link that reopens exactly this search) and, for one employer,
              follow it by email. */}
          <div className="mt-10 flex flex-wrap items-center gap-3 border-t-2 border-border pt-6">
            <p className="text-base font-semibold">Keep this search</p>{" "}
            {shareUrl ? <CopyButton text={shareUrl} label="Copy its link" /> : null}
          </div>{" "}
          {oneEmployer ? (
            <details className="mt-6 border-l-4 border-primary bg-tint p-4 sm:p-6">
              <summary className="flex min-h-11 cursor-pointer items-center font-heading text-lg font-bold">
                Get an email when cases at {names.employers[oneEmployer] ?? "this employer"} move
              </summary>{" "}
              <div className="mt-4 max-w-xl">
                <EmployerFollowForm slug={oneEmployer} source="case-search" />
              </div>
            </details>
          ) : null}
        </div>
      </div>
    </div>
  );
}
