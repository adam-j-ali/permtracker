"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { IntentLink } from "@/components/ui/intent-link";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";

import { usePublicQuery } from "@/hooks/usePublicQuery";
import { Pager } from "@/components/ui/pager";
import { Pagination, RowsPerPage, useListSize, usePagedRows } from "@/components/ui/pagination";
import { PendingLink } from "@/components/ui/pending-link";
import { formatMonth } from "@/lib/dolFormat";
// One line, deliberately: no-server-only-in-client.test.ts checks each import
// line on its own, so a type import wrapped over several lines reads as a
// runtime import of a "server-only" module. Keep the path on the `import type`.
import type { FlagCaseRow, FlagDisclosedRow, FlagDisclosureSummary, FlagKind, FlagListPage, FlagSummary } from "@/lib/db/flagCases";
import { comparableWage, formatWage } from "@/lib/wageFormat";
import { YearlyPayNote } from "@/components/data/YearlyPayNote";
import { mergeHalves } from "@/lib/flagMerge";
import { normaliseCaseNumber } from "@/lib/caseNumberShape";
import { hrefWithSearch } from "@/lib/search/recentSearches";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { SortableHeader } from "@/components/tools/SortableHeader";
import {
  FLAG_FILTER_FIELDS,
  anyFlagFilter,
  flagFacetOptions,
  passesFlagFilters,
  type FlagFilterItem,
  type FlagFilters,
} from "@/lib/flagFilter";
import { nextSort, sortRows, type SortColumn, type SortState } from "@/lib/tableSort";
import { ScrollBox } from "@/components/ui/scroll-box";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { LIST_PAGE_SIZE, LIST_ROW, LIST_TABLE, NUMBER_CELL, PHONE_ROW, PHONE_ROW_WITH_FORM, TITLE_ON_PHONE } from "@/components/tools/caseListRow";
import { DidYouMean, useNameSuggestions } from "@/components/search/DidYouMean";
import { seasonalForm } from "@/lib/seasonalForms";
import { formatInt } from "@/lib/format";
import { formText } from "@/lib/forms/formText";
import { choiceVariants } from "@/components/ui/choice";
import { FilterCombobox } from "@/components/ui/filter-combobox";
import { ChoiceRow } from "@/components/ui/choice-row";
import { buttonVariants } from "@/components/ui/button";
import { CaseStatusChip } from "@/components/ui/badge";
import { ISO_MONTH_RE } from "@convex/lib/months";
import { entityHref } from "@/lib/entityPayload";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { statusDates } from "@/lib/statusDates";
import { pushWithProgress } from "@/lib/navigationProgress";

/**
 * Find a FLAG case (prevailing wage request, or LCA) by employer, and browse
 * the rest. One component, two programs: the API path and the nouns differ,
 * the mechanics do not.
 *
 * The question this answers is the one people bring to Reddit: "my lawyer
 * filed it in May, I don't know the number, how do I find it and see where
 * it is." Employer, a word from the title, a month or two, and the number is
 * on the screen with its status. Every row links to the status page, which
 * asks DOL directly.
 */

export interface FlagBrowserProgram {
  /** `/api/pwd-cases` or `/api/lca-cases`. */
  api: string;
  /** Singular and plural nouns for the rows: "wage request", "wage requests". */
  noun: string;
  nouns: string;
  /** Chip labels for pending and decided. */
  pendingLabel: string;
  decidedLabel: string;
  /** What the wage column holds: the wage DOL SET (PWD) or the wage OFFERED (LCA). */
  wageLabel: string;
  /**
   * The label for widening the search past the program's default visa class,
   * or absent when there is no default. Wage requests default to PERM ones;
   * DOL's file also holds H-2B, H-1B and other requests, and the API answers
   * them on `visa=all`.
   */
  allVisasLabel?: string;
  /**
   * Add a Form column read off the case number's prefix. The H-2A and H-2B
   * program holds three forms under one table, and a row that doesn't say
   * which leaves the reader to decode H-300 from H-400 themselves.
   */
  showForm?: boolean;
}

export const PWD_PROGRAM: FlagBrowserProgram = {
  api: "/api/pwd-cases",
  noun: "wage request",
  nouns: "wage requests",
  pendingLabel: "Still waiting",
  // Every request DOL is done with, withdrawn and returned ones too, so never "Issued".
  decidedLabel: "Decided",
  wageLabel: "Wage set",
  allVisasLabel: "Include wage requests for other visas (H-2B, H-1B and the rest)",
};

export const LCA_PROGRAM: FlagBrowserProgram = {
  api: "/api/lca-cases",
  noun: "LCA",
  nouns: "LCAs",
  pendingLabel: "In process",
  decidedLabel: "Decided",
  wageLabel: "Wage offered",
};

export const SEASONAL_PROGRAM: FlagBrowserProgram = {
  api: "/api/seasonal-cases",
  noun: "H-2A, H-2B or CW-1 filing",
  nouns: "H-2A, H-2B and CW-1 filings",
  pendingLabel: "Still waiting",
  decidedLabel: "Decided",
  // DOL's quarterly H-2A, H-2B and CW-1 files (`seasonal_cases`): the wage the
  // employer offered, in the unit the file quotes (an hour, mostly).
  wageLabel: "Wage offered",
  showForm: true,
};


// A page of the list is short on purpose (first things first: the list in short pages). At 50 one page ran
// thirteen phone screens.

const ORDER_CHOICES = [
  { value: "newest", label: "Newest filing first" },
  { value: "oldest", label: "Oldest filing first" },
] as const;

const CONTROL =
  "w-full min-w-0 min-h-[44px] border-2 border-input bg-card px-3 text-base font-medium focus-visible:ring-2 focus-visible:ring-primary";




/** How a search's results are paged, and what its pager is called (a page can hold two). */
interface FoundPaging {
  /** What the rows are, plural, for "1 to 25 of 60 LCAs". */
  noun: string;
  label: string;
}

/**
 * A table's sorted rows, a short page at a time when the caller asks: 25 on a wide screen, 10 on a phone, the
 * reader's pick after. A search returns up to 200 filings from the daily check and 200 more from DOL's file, and
 * both were drawn whole (17 to 25 screens each). The page is cut after the sort, so a column header orders the
 * whole answer and goes back to its first page. Without `paging` every row is drawn, as a server-paged list needs.
 */
function useFoundPages<T>(
  ordered: readonly T[],
  paging: FoundPaging | undefined,
  /** The table's own top, which a page turn scrolls back to. The caller owns the ref: a ref handed back beside
      the rows would make every read of them a read of a ref during render. */
  top: RefObject<HTMLDivElement | null>,
) {
  const paged = usePagedRows(ordered);
  return {
    rows: paging ? paged.shown : ordered,
    toFirst: () => paged.setPage(1),
    pager: paging ? (
      <Pagination
        className="mt-4"
        page={paged.page}
        pageCount={paged.pageCount}
        onPage={paged.setPage}
        total={ordered.length}
        perPage={paged.perPage}
        noun={paging.noun}
        label={paging.label}
        scrollTo={top}
        per={paged.per}
      />
    ) : null,
  };
}

function Rows({
  rows,
  caption,
  wages,
  wageLabel,
  showForm,
  paged,
}: {
  rows: readonly FlagCaseRow[];
  caption: string;
  /** The file's record for rows it also holds; adds a wage column when non-empty. */
  wages?: Map<string, FlagDisclosedRow>;
  wageLabel?: string;
  showForm?: boolean;
  /** For a search's results, which can run to 200: a short page at a time, cut after the sort. */
  paged?: FoundPaging;
}) {
  const withWage = !!wages && wages.size > 0;
  const [sort, setSort] = useState<SortState>({ key: "filed", dir: -1 });
  const columns: SortColumn<FlagCaseRow>[] = useMemo(() => {
    const cols: SortColumn<FlagCaseRow>[] = [
      ...(showForm ? [{ key: "form", label: "Form", get: (r: FlagCaseRow) => seasonalForm(r.caseNumber)?.label ?? null }] : []),
      { key: "status", label: "Status", get: (r) => r.status },
      { key: "employer", label: "Employer", get: (r) => r.employerName },
      { key: "title", label: "Job title", get: (r) => r.jobTitle },
    ];
    if (withWage) {
      cols.push(
        {
          key: "wage",
          label: wageLabel ?? "Wage",
          descFirst: true,
          get: (r) => {
            const w = wages?.get(r.caseNumber);
            return comparableWage(w?.wage, w?.wageUnit);
          },
        },
        { key: "state", label: "State", get: (r) => wages?.get(r.caseNumber)?.worksiteState ?? null },
        { key: "firm", label: "Law firm", get: (r) => wages?.get(r.caseNumber)?.attorneyName ?? null },
      );
    }
    cols.push(
      { key: "filed", label: "Filed", descFirst: true, get: (r) => r.filingDate },
      { key: "since", label: "In this status since", descFirst: true, get: (r) => r.statusSince ?? null },
      { key: "checked", label: "Checked with DOL", descFirst: true, get: (r) => checkedDay(r) },
    );
    return cols;
  }, [withWage, wageLabel, wages, showForm]);
  const ordered = useMemo(() => sortRows([...rows], columns, sort), [rows, columns, sort]);
  const top = useRef<HTMLDivElement>(null);
  const found = useFoundPages(ordered, paged, top);
  // On a phone each row is four short lines by named places: caseListRow.ts.
  return (
    <div ref={top} className="scroll-mt-24">
    <ScrollBox label={caption} className="mt-4">
      <table
        className={
          LIST_TABLE + " " + (withWage ? "sm:min-w-[1100px]" : "sm:min-w-[820px]")
        }
      >
        <caption className="sr-only">{caption}</caption>
        <SortableHeader
          columns={columns}
          sort={sort}
          onSort={(k) => {
            setSort((cur) => nextSort(cur, k, columns));
            found.toFirst();
          }}
          leading={["Case"]}
        />
        <tbody translate="no" className="bg-card max-sm:block">
          {found.rows.map((r) => (
            <tr
              key={r.caseNumber}
              className={
                LIST_ROW + " " + (showForm ? PHONE_ROW_WITH_FORM : PHONE_ROW)
              }
            >
              <td className={NUMBER_CELL}>
                {/* PendingLink, not Link: /perm-case-status is dynamic, and a
                    number this site does not hold is asked of DOL live at
                    around 3.5 seconds. A bare link there is three seconds of
                    a page that looks like it ignored the click. */}
                <PendingLink
                  href={`/perm-case-status?case=${encodeURIComponent(r.caseNumber)}`}
                  className="link"
                >
                  {r.caseNumber}
                </PendingLink>
              {" "}</td>
              {showForm ? (
                <td className="whitespace-nowrap px-3 py-3 text-sm font-bold max-sm:max-w-28 max-sm:whitespace-normal! max-sm:text-right max-sm:[grid-area:form]">
                  {seasonalForm(r.caseNumber)?.label ?? ""}
                {" "}</td>
              ) : null}
              <td className="whitespace-nowrap px-3 py-3 max-sm:[grid-area:status]">
                <CaseStatusChip status={r.status} />
              {" "}</td>
              <td className="px-3 py-3 font-bold max-sm:[grid-area:emp]"><EmployerName name={r.employerName} slug={r.employerSlug} />{" "}</td>
              <td className={"px-3 py-3 text-soft " + TITLE_ON_PHONE}>{r.jobTitle ?? ""}{" "}</td>
              {withWage ? (
                <td className="whitespace-nowrap px-3 py-3 font-mono text-sm max-sm:empty:hidden max-sm:[grid-area:wage] max-sm:text-right">
                  {formatWage(wages?.get(r.caseNumber)?.wage ?? null, wages?.get(r.caseNumber)?.wageUnit ?? null) ?? ""}{" "}
                  <YearlyPayNote wage={wages?.get(r.caseNumber)?.wage} unit={wages?.get(r.caseNumber)?.wageUnit} short />
                {" "}</td>
              ) : null}
              {withWage ? (
                <td className="whitespace-nowrap px-3 py-3 font-mono text-sm max-sm:hidden">
                  {wages?.get(r.caseNumber)?.worksiteState ?? ""}
                {" "}</td>
              ) : null}
              {withWage ? (
                <td className="px-3 py-3 text-sm text-soft max-sm:hidden">
                  {wages?.get(r.caseNumber)?.attorneyName ?? ""}
                {" "}</td>
              ) : null}
              {/* On a phone the two dates share one line across the row: in the right-hand column the longer of them
                  set that column's width, and employer names wrapped to make room. */}
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm max-sm:font-sans max-sm:text-muted-foreground max-sm:[grid-area:dates]">
                <span className="sm:hidden">Filed</span>{" "}
                {/* The phone line's dates ride inside the filing date's span: the comma belongs to it, with no gap. */}
                <span>
                  {r.filingDate ?? ""}
                  <span className="sm:hidden">
                    {sinceDay(r) ? `, in this status since ${sinceDay(r)}` : ""}
                    {checkedDay(r) ? `, checked with DOL ${checkedDay(r)}` : ""}
                  </span>
                </span>
              {" "}</td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm text-soft max-sm:hidden">
                <span>{sinceDay(r) ?? ""}</span>
              {" "}</td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm text-soft max-sm:hidden">
                <span>{checkedDay(r) ?? ""}</span>
              {" "}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>{" "}
    {found.pager}
    </div>
  );
}

function DisclosedRows({
  rows,
  caption,
  wageLabel,
  paged,
}: {
  rows: readonly FlagDisclosedRow[];
  caption: string;
  wageLabel: string;
  /** For a search's results, which can run to 200: a short page at a time, cut after the sort. */
  paged?: FoundPaging;
}) {
  const [sort, setSort] = useState<SortState>({ key: "decided", dir: -1 });
  const columns: SortColumn<FlagDisclosedRow>[] = useMemo(
    () => [
      { key: "status", label: "Status", get: (r) => r.status },
      { key: "employer", label: "Employer", get: (r) => r.employerName },
      { key: "title", label: "Job title", get: (r) => r.jobTitle },
      { key: "wage", label: wageLabel, descFirst: true, get: (r) => comparableWage(r.wage, r.wageUnit) },
      { key: "state", label: "State", get: (r) => r.worksiteState },
      { key: "soc", label: "Occupation", get: (r) => r.socTitle ?? r.socCode },
      { key: "firm", label: "Law firm", get: (r) => r.attorneyName },
      { key: "visa", label: "Visa", get: (r) => r.visaClass },
      { key: "received", label: "Received", descFirst: true, get: (r) => r.receivedDate },
      { key: "decided", label: "Decided", descFirst: true, get: (r) => r.decisionDate },
    ],
    [wageLabel],
  );
  const ordered = useMemo(() => sortRows([...rows], columns, sort), [rows, columns, sort]);
  const top = useRef<HTMLDivElement>(null);
  const found = useFoundPages(ordered, paged, top);
  return (
    <div ref={top} className="scroll-mt-24">
    <ScrollBox label={caption} className="mt-4">
      <table className="w-full min-w-[1180px] border-collapse text-left text-base">
        <caption className="sr-only">{caption}</caption>
        <SortableHeader
          columns={columns}
          sort={sort}
          onSort={(k) => {
            setSort((cur) => nextSort(cur, k, columns));
            found.toFirst();
          }}
          leading={["Case"]}
        />
        <tbody translate="no" className="bg-card">
          {found.rows.map((r) => (
            <tr key={r.caseNumber} className="border-t-2 border-border/30 align-top">
              <td className="whitespace-nowrap px-3 py-3 font-mono text-base">
                {/* PendingLink, not Link: /perm-case-status is dynamic, and a
                    number this site does not hold is asked of DOL live at
                    around 3.5 seconds. A bare link there is three seconds of
                    a page that looks like it ignored the click. */}
                <PendingLink
                  href={`/perm-case-status?case=${encodeURIComponent(r.caseNumber)}`}
                  className="link"
                >
                  {r.caseNumber}
                </PendingLink>
              {" "}</td>
              <td className="whitespace-nowrap px-3 py-3">
                <CaseStatusChip status={r.status} />
              {" "}</td>
              <td className="px-3 py-3 font-bold"><EmployerName name={r.employerName} slug={r.employerSlug} />{" "}</td>
              <td className="px-3 py-3 text-soft">{r.jobTitle ?? ""}{" "}</td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm">
                {formatWage(r.wage, r.wageUnit) ?? ""}{" "}
                <YearlyPayNote wage={r.wage} unit={r.wageUnit} short />
              </td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm">{r.worksiteState ?? ""}{" "}</td>
              <td className="px-3 py-3 text-sm text-soft">{r.socTitle ?? r.socCode ?? ""}{" "}</td>
              <td className="px-3 py-3 text-sm text-soft">{r.attorneyName ?? ""}{" "}</td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm">{r.visaClass ?? ""}{" "}</td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm">{r.receivedDate ?? ""}{" "}</td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm text-soft">{r.decisionDate ?? ""}{" "}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>{" "}
    {found.pager}
    </div>
  );
}

function money(v: string): number | undefined {
  if (v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/**
 * The fields whose values run to hundreds (occupations, law firms) get a box you can type into;
 * the short ones (status, state, visa class) stay plain selects. Both list every value: a
 * select of these had cut the list at 250 without saying so.
 */
const TYPED_FIELDS: ReadonlySet<string> = new Set(["soc", "firm"]);
const FILTER_LABEL = "mb-1 block text-sm font-bold";

/**
 * Narrow one search's loaded rows. Every field past the status comes from
 * DOL's quarterly file, so a row the file doesn't hold yet (anything pending)
 * drops under those filters; the note says so. A field no loaded row carries
 * isn't offered.
 */
function FlagSearchFilters({
  items,
  value,
  onChange,
}: {
  items: readonly FlagFilterItem[];
  value: FlagFilters;
  onChange: (next: FlagFilters) => void;
}) {
  const id = useId();
  const fields = FLAG_FILTER_FIELDS.map((f) => ({ f, opts: flagFacetOptions(items, f) })).filter(
    (x) => x.opts.length > 1 || (x.opts.length === 1 && value[x.f.key] !== undefined),
  );
  const hasWage = items.some((i) => i.file?.wage != null);
  if (fields.length === 0 && !hasWage) return null;
  return (
    <div className="mt-4 bg-tint p-4 border-2 border-border">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
        {fields.map(({ f, opts }) => (
          <Fragment key={f.key}>
            {" "}
            {TYPED_FIELDS.has(f.key) ? (
              // Occupations and firms run to hundreds: a box you can type into, every one of them in it.
              <div>
                <label className={FILTER_LABEL} htmlFor={`${id}-${f.key}`}>
                  {keepWhole(f.label)}
                </label>{" "}
                <FilterCombobox
                  id={`${id}-${f.key}`}
                  noun={f.key === "firm" ? "law firms" : "occupations"}
                  emptyLabel={`Any ${f.label.toLowerCase()}`}
                  options={opts.map((o) => ({ value: o.value, label: `${o.value} (${formatInt(o.n)})` }))}
                  value={value[f.key] ?? ""}
                  onChange={(v) => onChange({ ...value, [f.key]: v || undefined })}
                  className={CONTROL}
                />
              </div>
            ) : (
              <label className="block" htmlFor={`${id}-${f.key}`}>
                <span className={FILTER_LABEL}>{keepWhole(f.label)}</span>{" "}
                <select
                  id={`${id}-${f.key}`}
                  value={value[f.key] ?? ""}
                  onChange={(e) => onChange({ ...value, [f.key]: e.target.value || undefined })}
                  className={CONTROL}
                >
                  <option value="">{`Any ${f.label.toLowerCase()}`}</option>
                  {opts.map((o) => (
                    <option key={o.value} value={o.value}>
                      {`${o.value} (${formatInt(o.n)})`}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </Fragment>
        ))}{" "}
        {hasWage ? (
          <>
            <label className="block" htmlFor={`${id}-wmin`}>
              <span className={FILTER_LABEL}>Wage at least</span>{" "}
              <input
                id={`${id}-wmin`}
            placeholder="Any"
                type="number"
                inputMode="numeric"
                min={0}
                step={1000}
                value={value.wageMin ?? ""}
                onChange={(e) => onChange({ ...value, wageMin: money(e.target.value) })}
                className={CONTROL}
              />
            </label>{" "}
            <label className="block" htmlFor={`${id}-wmax`}>
              <span className={FILTER_LABEL}>Wage at most</span>{" "}
              <input
                id={`${id}-wmax`}
            placeholder="Any"
                type="number"
                inputMode="numeric"
                min={0}
                step={1000}
                value={value.wageMax ?? ""}
                onChange={(e) => onChange({ ...value, wageMax: money(e.target.value) })}
                className={CONTROL}
              />
            </label>
          </>
        ) : null}
      </div>{" "}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm leading-relaxed text-soft">
          These narrow the rows already loaded. State, occupation, firm, visa class and wage come from
          DOL&apos;s quarterly file, so a case still in process drops out under them. Wages are as filed:
          hourly and yearly figures compare as plain numbers.
        </p>{" "}
        {anyFlagFilter(value) ? (
          <button type="button" onClick={() => onChange({})} className={choiceVariants()}>
            Clear these filters
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** When the row's status last changed, and "or earlier" when it hasn't changed since the case was first seen. */
function sinceDay(r: FlagCaseRow): string | null {
  const d = statusDates(r);
  return d.since && d.sinceOrEarlier ? `${d.since} or earlier` : d.since;
}

/** When DOL was last asked: the newest sweep for an open request; a decided one isn't asked again. */
function checkedDay(r: FlagCaseRow): string | null {
  return statusDates(r).checked;
}

export function FlagCaseBrowser({
  summary,
  disclosure,
  program,
  between,
}: {
  summary: FlagSummary | null;
  /** The quarterly file's summary, for the "through <date>" line. */
  disclosure?: FlagDisclosureSummary | null;
  program: FlagBrowserProgram;
  /**
   * Drawn between the employer search and the browse list: the page's own
   * picture of the record, below the box most visitors came for and above
   * the long list.
   */
  between?: React.ReactNode;
}) {
  const KIND_LABEL: Record<FlagKind, string> = {
    all: "All",
    pending: program.pendingLabel,
    decided: program.decidedLabel,
  };
  const router = useRouter();
  const params = useUrlSearchParams();
  const initial = params.get("q") ?? "";
  const uid = useId();

  // --- search -----------------------------------------------------------
  const [employerInput, setEmployerInput] = useState(initial);
  // Same reason as on the cross-program search: an employer search reads our
  // tables and can only miss on a number, while the lookup asks DOL live.
  const typedCaseNumber = normaliseCaseNumber(employerInput);
  const [titleInput, setTitleInput] = useState("");
  const [fromInput, setFromInput] = useState("");
  const [toInput, setToInput] = useState("");
  const [allVisasInput, setAllVisasInput] = useState(false);
  // Said when a Search press can't run as typed, so a tap is never answered by nothing.
  const [searchNote, setSearchNote] = useState<string | null>(null);
  const [query, setQuery] = useState<{ employer: string; title: string; from: string; to: string; allVisas: boolean; n: number }>({
    employer: initial.trim(),
    title: "",
    from: "",
    to: "",
    allVisas: false,
    n: 0,
  });
  const [filters, setFilters] = useState<FlagFilters>({});
  /** Run an employer search from a recent search made on this page, keeping the narrowing already chosen. */
  const searchEmployer = (employer: string) => {
    setEmployerInput(employer);
    setSearchNote(null);
    setQuery((q) => ({ ...q, employer, n: q.n + 1 }));
    setFilters({});
  };

  const searchUrl = useMemo(() => {
    if (query.employer.length < 2) return "skip" as const;
    const p = new URLSearchParams({ action: "search", text: query.employer });
    if (query.title) p.set("title", query.title);
    if (query.from) p.set("from", query.from);
    if (query.to) p.set("to", query.to);
    if (query.allVisas) p.set("visa", "all");
    p.set("s", String(query.n));
    return `${program.api}?${p.toString()}`;
  }, [query, program.api]);
  const { data: search, failed: searchFailed, failure: searchFailure, retry: retrySearch } = usePublicQuery<{ cases: FlagCaseRow[]; disclosed?: FlagDisclosedRow[] }>(searchUrl);
  const searching = query.employer.length >= 2;
  const halves = useMemo(
    () => (search ? mergeHalves(search.cases, search.disclosed ?? []) : null),
    [search],
  );
  const found = search ? search.cases.length + (halves?.fileOnly.length ?? 0) : 0;
  // No filing under that name: the closest employer names on file, each
  // running the search again under that name.
  const { suggestions: employerSuggestions, loading: employerSuggesting } = useNameSuggestions(
    "employer",
    query.employer,
    searching && Boolean(search) && found === 0 && query.employer.trim().length >= 3,
  );
  const filterItems = useMemo<FlagFilterItem[]>(() => {
    if (!search || !halves) return [];
    return [
      ...search.cases.map((c) => ({ status: c.status, file: halves.wages.get(c.caseNumber) ?? null })),
      ...halves.fileOnly.map((d) => ({ status: d.status, file: d })),
    ];
  }, [search, halves]);
  const shownLive = useMemo(
    () =>
      search && halves
        ? search.cases.filter((c) =>
            passesFlagFilters({ status: c.status, file: halves.wages.get(c.caseNumber) ?? null }, filters),
          )
        : [],
    [search, halves, filters],
  );
  const shownFile = useMemo(
    () => (halves ? halves.fileOnly.filter((d) => passesFlagFilters({ status: d.status, file: d }, filters)) : []),
    [halves, filters],
  );
  const filtering = anyFlagFilter(filters);
  const searchPending = searching && search === undefined && !searchFailed;

  // --- browse -----------------------------------------------------------
  const [kind, setKind] = useState<FlagKind>("all");
  // A board's filing month opens its requests here (`?month=2026-08#browse`, the wage request board's month picker),
  // so the list follows the address's month when it changes, and the reader's own pick otherwise.
  const urlMonth = /^\d{4}-\d{2}$/.test(params.get("month") ?? "") ? (params.get("month") ?? "") : "";
  const [month, setMonth] = useState(urlMonth);
  const [seenMonth, setSeenMonth] = useState(urlMonth);
  // The API reads `order=oldest` from the same index; the oldest filings
  // still in process are the ones people are most likely to be asking about.
  const [order, setOrder] = useState<"newest" | "oldest">("newest");
  const [cursors, setCursors] = useState<string[]>([]);
  if (urlMonth !== seenMonth) {
    setSeenMonth(urlMonth);
    setMonth(urlMonth);
    setCursors([]);
  }
  // 25 rows on a wide screen, 10 on a phone, until the reader picks. A cursor is a place in a list of one page
  // size, so a new size starts the list again.
  const list = useListSize({ wide: LIST_PAGE_SIZE });
  useEffect(() => {
    setCursors([]);
  }, [list.size]);
  const browseTop = useRef<HTMLElement>(null);
  const numberNoteId = useId();
  const months = useMemo(
    () => (summary ? [...summary.byMonth].sort((a, b) => (a.month < b.month ? 1 : -1)) : []),
    [summary],
  );
  // Every month lists its cases, however few. `withheld`
  // survives as a constant so the render branches below need no rewrite.
  const withheld = false as boolean;
  const listUrl = useMemo(() => {
    if (withheld) return "skip" as const;
    const p = new URLSearchParams({ action: "list", kind, numItems: String(list.size) });
    if (month) p.set("month", month);
    if (order === "oldest") p.set("order", "oldest");
    const cursor = cursors[cursors.length - 1];
    if (cursor) p.set("cursor", cursor);
    return `${program.api}?${p.toString()}`;
  }, [kind, month, order, cursors, withheld, program.api, list.size]);
  const { data: page, previous: previousPage, failed: listFailed, failure: listFailure, retry: retryList } = usePublicQuery<FlagListPage>(listUrl, { clearFor: program.api });
  // The rows on screen: this page, or the last one while the next loads, so a
  // filter or page change dims the table instead of collapsing it to a line.
  const shownPage = page ?? previousPage;
  const listBusy = page === undefined && !listFailed && shownPage !== undefined;

  return (
    <div className="space-y-10">
      <section className="object p-5 sm:p-6">
        {/* The page's one way in: an employer's name searches the list, and a case number goes to its own page. */}
        {/* Says what the box does, never the page's own title over it: "Find an H-2A, H-2B or CW-1 filing" twice
            was two headings reading alike. */}
        <h2 className="font-heading text-xl font-bold">Search {keepWhole(program.nouns)} by employer or case number</h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          Type the start of the employer&apos;s name, or a case number. Add a word from the job
          title or a filing month if the employer files a lot.
        </p>{" "}
        <form
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] [&>*]:min-w-0"
          onSubmit={(e) => {
            e.preventDefault();
            // Read the boxes, not only React's copy: see formText.
            const form = e.currentTarget;
            const employer = formText(form, "q", employerInput).trim();
            const title = formText(form, "title", titleInput).trim();
            const from = formText(form, "from", fromInput).trim();
            const to = formText(form, "to", toInput).trim();
            setEmployerInput(employer);
            setTitleInput(title);
            setFromInput(from);
            setToInput(to);
            // A case number isn't a search: it has its own page, where DOL is asked live.
            const asNumber = normaliseCaseNumber(employer);
            if (asNumber) {
              pushWithProgress(router, `/perm-case-status?case=${encodeURIComponent(asNumber)}`);
              return;
            }
            if (employer.length < 2) {
              setSearchNote("Type at least two letters of the employer's name.");
              return;
            }
            const unread = [
              ...(from && !ISO_MONTH_RE.test(from) ? ["Filed from"] : []),
              ...(to && !ISO_MONTH_RE.test(to) ? ["Filed to"] : []),
            ];
            setSearchNote(
              unread.length > 0
                ? `${unread.join(" and ")} needs a month written like 2026-03, so the search ran without it.`
                : null,
            );
            setQuery((q) => ({
              employer,
              title,
              from: ISO_MONTH_RE.test(from) ? from : "",
              to: ISO_MONTH_RE.test(to) ? to : "",
              allVisas: allVisasInput,
              n: q.n + 1,
            }));
            setFilters({});
          }}
        >
          {/* Around the label, so the list under the box is never read as part of the box's name. A case
              number goes to its own page, as the form sends it; a name made on this page runs again in place. */}
          <RecentSearchesField
            record="submit"
            value={employerInput}
            hrefFor={(q) =>
              normaliseCaseNumber(q) ? `/perm-case-status?case=${encodeURIComponent(q)}` : hrefWithSearch(window.location.href, "q", q)
            }
            onRestore={searchEmployer}
            className="sm:col-span-2"
          >
            <label className="block">
              <span className="mb-1 block text-sm font-bold">Employer or case number</span>{" "}
              <input
                type="text"
                name="q"
                value={employerInput}
                onChange={(e) => setEmployerInput(e.target.value)}
                /* 221.7px in a 220px box on a 320px phone: it clipped, and
                   the sentence above the form already says the start of the name
                   is enough. An example is shorter and more use than a rule. */
                placeholder="e.g. Microsoft"
                maxLength={120}
                autoComplete="off"
                aria-describedby={numberNoteId}
                className={CONTROL}
              />
            </label>
          </RecentSearchesField>{" "}
          <div className="flex items-end">
            <button type="submit" className={buttonVariants({ size: "lg" })} disabled={searchPending} aria-busy={searchPending}>
              {searchPending ? "Searching…" : "Search"}
            </button>
          </div>{" "}
          {/* What a number gets, said where the number is typed. The lists had a second box for it that carried
              this sentence; the two boxes became one (Nov 11 2026) and nothing on the page said a case can be
              watched. */}
          <p id={numberNoteId} className="text-sm text-muted-foreground sm:col-span-3">
            Have the number? Type it here: DOL is asked live, and the case&apos;s page can email you when it moves.
          </p>{" "}
          <label className="block">
            <span className="mb-1 block text-sm font-bold">Job title contains</span>{" "}
            <input
              type="text"
              name="title"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="e.g. engineer"
              maxLength={80}
              autoComplete="off"
              className={CONTROL}
            />
          </label>{" "}
          <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
            <label className="block">
              <span className="mb-1 block text-sm font-bold">Filed from</span>{" "}
              <input type="month" name="from" value={fromInput} onChange={(e) => setFromInput(e.target.value)} placeholder="YYYY-MM" className={CONTROL + " min-w-0"} />
            </label>{" "}
            <label className="block">
              <span className="mb-1 block text-sm font-bold">Filed to</span>{" "}
              <input type="month" name="to" value={toInput} onChange={(e) => setToInput(e.target.value)} placeholder="YYYY-MM" className={CONTROL + " min-w-0"} />
            </label>
          </div>{" "}
          {program.allVisasLabel ? (
            <label className="flex min-h-[44px] items-center gap-3 text-base sm:col-span-3">
              <input
                type="checkbox"
                checked={allVisasInput}
                onChange={(e) => setAllVisasInput(e.target.checked)}
                className="size-5 shrink-0 accent-foreground"
              />{" "}
              <span>{program.allVisasLabel}</span>
            </label>
          ) : null}
        </form>{" "}
        {searchNote ? (
          <p role="status" className="mt-3 text-base font-semibold">
            {searchNote}
          </p>
        ) : null}
        {typedCaseNumber ? (
          <p className="mt-4 border-2 border-primary bg-tint p-4 text-base leading-relaxed">
            That&apos;s a case number.{" "}
            <PendingLink
              href={`/perm-case-status?case=${encodeURIComponent(typedCaseNumber)}`}
              className="font-bold link"
            >
              Look up {typedCaseNumber} directly
            </PendingLink>{" "}
            and DOL is asked live, which answers even for a filing nothing here
            has recorded yet.
          </p>
        ) : null}
        {searching && searchFailed ? (
          <RequestFailed what="The search" failure={searchFailure} onRetry={retrySearch} className="mt-4 bg-tint p-4 border-2 border-border" />
        ) : null}
        {searching && search && found === 0 ? (
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
            Nothing under that employer yet. Pending filings arrive from DOL&apos;s
            nightly check and reach back only as far as the backfill has walked.
            Decided ones come from DOL&apos;s quarterly files
            {disclosure?.latestDecision ? ` (through ${disclosure.latestDecision})` : ""}.
            Have the number? The{" "}
            <IntentLink href="/perm-case-status" className="link">
              status lookup
            </IntentLink>{" "}
            asks DOL directly.
          </p>
        ) : null}
        {searching && search && found === 0 ? (
          <DidYouMean
            className="mt-4"
            label="Employers with a name close to it"
            loading={employerSuggesting}
            suggestions={employerSuggestions.map((e) => ({
              label: e.name,
              onPick: () => {
                setEmployerInput(e.name);
                setQuery((q) => ({ ...q, employer: e.name, n: q.n + 1 }));
                setFilters({});
              },
            }))}
          />
        ) : null}
        {searching && search && found > 1 ? (
          <FlagSearchFilters items={filterItems} value={filters} onChange={setFilters} />
        ) : null}
        {searching && search && filtering && shownLive.length + shownFile.length === 0 && found > 0 ? (
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
            None of the {formatInt(found)} loaded {found === 1 ? program.noun : program.nouns} match those filters.
            A filing still in process has no state, occupation, firm, visa class or wage until DOL&apos;s
            quarterly file publishes it.
          </p>
        ) : null}
        {searching && search && shownLive.length > 0 ? (
          <>
            <p className="mt-4 text-sm text-muted-foreground">
              {filtering ? `${formatInt(shownLive.length)} of ` : ""}
              {formatInt(search.cases.length)} {search.cases.length === 1 ? program.noun : program.nouns} from DOL&apos;s
              daily check, newest filing first
              {search.cases.length >= 200 ? " (the first 200, so narrow by title or month for the rest)" : ""}.
              {halves && halves.wages.size > 0
                ? ` ${formatInt(halves.wages.size)} of them ${halves.wages.size === 1 ? "has" : "have"} the wage from DOL's quarterly file.`
                : ""}
            </p>{" "}
            <Rows
              // A new search or filter is a new question: it starts from its first page.
              key={`${searchUrl}|${JSON.stringify(filters)}`}
              rows={shownLive}
              caption={`${program.nouns} matching the search`}
              wages={halves?.wages}
              wageLabel={program.wageLabel}
              showForm={program.showForm}
              paged={{ noun: program.nouns, label: "Pages of filings found" }}
            />
          </>
        ) : null}
        {searching && halves && shownFile.length > 0 ? (
          <>
            <h3 className="mt-8 font-heading text-lg font-bold">
              {shownLive.length > 0 ? "Earlier, from DOL\u2019s quarterly file" : "From DOL\u2019s quarterly file"}
            </h3>{" "}
            <p className="mt-1 text-sm text-muted-foreground">
              {filtering ? `${formatInt(shownFile.length)} of ` : ""}
              {formatInt(halves.fileOnly.length)} decided {halves.fileOnly.length === 1 ? program.noun : program.nouns} with the{" "}
              {program.wageLabel.toLowerCase()}
              {disclosure?.latestDecision ? `, decisions through ${disclosure.latestDecision}` : ""}
              {halves.fileOnly.length >= 200 ? " (the first 200, so narrow by title or month for the rest)" : ""}.
            </p>{" "}
            <DisclosedRows
              key={`${searchUrl}|${JSON.stringify(filters)}`}
              rows={shownFile}
              caption={`decided ${program.nouns} from DOL's quarterly file`}
              wageLabel={program.wageLabel}
              paged={{ noun: program.nouns, label: "Pages of decided filings from DOL's file" }}
            />
          </>
        ) : null}
      </section>

      <p className="text-base leading-relaxed text-soft">
        Looking for everything one employer has filed?{" "}
        <IntentLink
          href={`/case-search${query.employer ? `?q=${encodeURIComponent(query.employer)}` : ""}`}
          className="link"
        >
          Search every DOL program at once
        </IntentLink>{" "}
        <KeepWhole>
          {"for the PERM, the wage request, the LCA and any H-2A, H-2B or CW-1 filing side by side."}
        </KeepWhole>
      </p>

      {between}{" "}
      <section id="browse" ref={browseTop} className="scroll-mt-28 object p-5 sm:p-6">
        <h2 className="font-heading text-xl font-bold">Browse every {keepWhole(program.noun)} DOL has confirmed</h2>{" "}
        {summary ? (
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
            {formatInt(summary.total)} {keepWhole(program.nouns)} so far: {formatInt(summary.pending)} still waiting,{" "}
            {formatInt(summary.decided)} {program.decidedLabel.toLowerCase()}.
          </p>
        ) : null}{" "}
        {/* The which-requests buttons on their own row (their counts arrive
            with the data), then a fixed grid for order and month, so nothing's
            width depends on the data (Oct 30 2026). */}
        <div className="mt-4 flex flex-col gap-3">
          <div role="group" aria-label="Which requests" className="flex flex-wrap gap-2">
            {(["all", "pending", "decided"] as const).map((k) => (
              <Fragment key={k}>{" "}
              <button
                type="button"
                aria-pressed={kind === k}
                onClick={() => {
                  setKind(k);
                  setCursors([]);
                }}
                className={choiceVariants({ on: kind === k })}
              >
                {KIND_LABEL[k]}
                {summary && k !== "all" ? `, ${formatInt(summary[k])}` : ""}
              </button>
              </Fragment>
            ))}
          </div>{" "}
          <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-2 lg:max-w-3xl [&>*]:min-w-0">
            {/* Two orders, one tap each. */}
            <ChoiceRow
              className="flex flex-wrap items-center gap-2"
              label="Order"
              labelClassName="text-sm font-bold"
              rowClassName="mt-0 gap-1"
              options={ORDER_CHOICES}
              value={order}
              onChange={(v) => {
                setOrder(v);
                setCursors([]);
              }}
            />{" "}
            <label className="flex min-h-[44px] w-full min-w-0 items-center gap-2 text-sm font-bold">
              <span className="shrink-0">Filed in</span>{" "}
              <select
                value={month}
                onChange={(e) => {
                  setMonth(e.target.value);
                  setCursors([]);
                }}
                className="min-h-[44px] w-full min-w-0 flex-1 truncate border-2 border-input bg-card px-3 text-base font-medium focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value="">Any month</option>
                {months.map((m) => (
                  <option key={m.month} value={m.month}>
                    {formatMonth(m.month) ?? m.month} ({formatInt(m.total)})
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>{" "}
        {listFailed ? (
          <RequestFailed what="The list" failure={listFailure} onRetry={retryList} className="mt-4 bg-tint p-4 border-2 border-border" />
        ) : null}
        {!withheld && !listFailed && shownPage === undefined ? (
          <p className="mt-4 text-base text-muted-foreground">Loading…</p>
        ) : null}
        {!withheld && page && page.rows.length === 0 ? (
          <p className="mt-4 text-base text-muted-foreground">Nothing matches that filter.</p>
        ) : null}
        {!withheld && !listFailed && shownPage && shownPage.rows.length > 0 && (page === undefined || page.rows.length > 0) ? (
          <div className={listBusy ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={listBusy}>
            <Rows rows={shownPage.rows} caption={`${program.nouns} from DOL's case-status service`} showForm={program.showForm} />
          </div>
        ) : null}
        {!withheld && !listFailed ? (
          <Pager
            id={`${uid}-list-pager`}
            page={cursors.length + 1}
            hasPrevious={cursors.length > 0}
            hasNext={Boolean(page && !page.isDone)}
            loading={page === undefined}
            noun={program.noun.toLowerCase()}
            previousLabel={order === "oldest" ? "Older" : "Newer"}
            nextLabel={order === "oldest" ? "Newer" : "Older"}
            labelClassName="text-sm font-bold"
            buttonClassName={choiceVariants()}
            scrollTo={browseTop}
            onPrevious={() => setCursors((c) => c.slice(0, -1))}
            onNext={() => page && setCursors((c) => [...c, page.continueCursor])}
          >
            <p className="text-sm text-muted-foreground">
              &ldquo;Checked&rdquo; is the last day this site asked DOL about it.
            </p>
          </Pager>
        ) : null}{" "}
        {!withheld && !listFailed ? <RowsPerPage list={list} scrollTo={browseTop} className="mt-4" /> : null}
      </section>
    </div>
  );
}

/**
 * The employer's name, linked to its page when it has one. The API clears a slug with no page
 * (keepLinkableSlugs), so a link here never lands on a 404. 44px on a phone, the site's tap floor.
 */
function EmployerName({ name, slug }: { name: string | null; slug: string | null | undefined }) {
  if (!name) return null;
  if (!slug) return <>{name}</>;
  return (
    <IntentLink href={entityHref("employer", slug)} className="link max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
      {name}
    </IntentLink>
  );
}
