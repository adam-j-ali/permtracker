"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { Fragment } from "react";

import type { SearchCase } from "./searchParts";
import { CaseStatusChip } from "@/components/ui/badge";
import { IntentLink } from "@/components/ui/intent-link";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Skeleton } from "@/components/ui/skeleton";
import { SortMark } from "@/components/ui/sort-mark";
import { caseHref } from "@/lib/caseLinks";
import { entityHref } from "@/lib/entityPayload";
import { formatDollars, formatInt } from "@/lib/format";
import { PROGRAM_ONE, SOURCE_LABEL } from "@/lib/search/address";
import type { Program, Sort, Source } from "@/lib/search/query";
import { daysBetween } from "@/lib/time";
import { shortDate } from "@convex/lib/months";
import { cn } from "@/lib/utils";
import { statusShown } from "@/lib/search/words";
import { prettyStatus } from "@/lib/statusTone";

/**
 * A page of cases: on a wide screen a table whose date, wage, days and employer columns sort both ways; on a phone a
 * short card per case (number and status, then who, then when), with the sort above it in the page's sort control.
 *
 * Every case says which sources hold it (DOL's file, its live record, a job posting, a reader's report), its number
 * opens its own page (which shows each source side by side), and a decision day our check saw before DOL published
 * one is marked "seen", with the line that says what that means under the list.
 */

type Column = "filed" | "decided" | "days" | "wage" | "employer";

/** Each sortable column's two orders, the one a first press gives first. */
const COLUMN_SORTS: Record<Column, [Sort, Sort]> = {
  filed: ["filed-desc", "filed-asc"],
  decided: ["decided-desc", "decided-asc"],
  days: ["days-asc", "days-desc"],
  wage: ["wage-desc", "wage-asc"],
  employer: ["employer-asc", "employer-desc"],
};

function dirOf(column: Column, sort: Sort): "asc" | "desc" | null {
  if (!COLUMN_SORTS[column].includes(sort)) return null;
  return sort.endsWith("-asc") ? "asc" : "desc";
}

/** The next order after a press on `column`: its first order, or the other one when it's already sorted by it. */
export function nextSort(column: Column, sort: Sort): Sort {
  const [first, second] = COLUMN_SORTS[column];
  return sort === first ? second : first;
}

const day = (d: string | null) => (d ? shortDate(d) : null);
const daysTaken = (c: SearchCase) => (c.filedOn && c.decidedOn ? daysBetween(c.filedOn, c.decidedOn) : null);
const programOf = (c: SearchCase) => PROGRAM_ONE[c.program as Program] ?? c.program.toUpperCase();

/** On a search about moves: the move that matched this case, in its program's words, and its day. */
function Moved({ c }: { c: SearchCase }) {
  if (!c.moved) return null;
  const words = (status: string) => prettyStatus(statusShown(c.program, status));
  return (
    <p className="mt-1 text-sm">
      {keepWhole(`Moved from ${words(c.moved.from)} to ${words(c.moved.to)}, ${day(c.moved.day) ?? c.moved.day}`)}
    </p>
  );
}

function Sources({ list }: { list: string[] }) {
  const known = list.filter((s): s is Source => s in SOURCE_LABEL && s !== "app");
  if (known.length === 0) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {known.map((s) => (
        <span key={s} className="inline-flex items-center whitespace-nowrap border border-input px-1.5 text-sm leading-6 text-soft">
          {SOURCE_LABEL[s]}{" "}
        </span>
      ))}
    </span>
  );
}

function CaseNumber({ c }: { c: SearchCase }) {
  if (c.program === "report") return <span className="font-mono text-base">Reported timeline</span>;
  return (
    <IntentLink href={caseHref(c.caseNumber)} className="link inline-flex min-h-11 items-center whitespace-nowrap font-mono text-sm sm:text-[0.9375rem]">
      {c.caseNumber}
    </IntentLink>
  );
}

function Employer({ c }: { c: SearchCase }) {
  const name = c.employer ?? (c.program === "report" ? "Employer not shared" : "Employer not given");
  return (
    <>
      {c.employerSlug ? (
        <IntentLink href={entityHref("employer", c.employerSlug)} className="link">
          {name}
        </IntentLink>
      ) : (
        name
      )}
      {" "}
      {c.jobTitle ? <span className="block text-sm text-soft">{c.jobTitle}</span> : null}
    </>
  );
}

function Decided({ c }: { c: SearchCase }) {
  if (!c.decidedOn) return <span className="text-soft">Not yet</span>;
  const days = daysTaken(c);
  return (
    <>
      {day(c.decidedOn)}
      {c.decidedSeen ? (
        <span className="text-soft">
          {" "}
          (seen)
        </span>
      ) : null}{" "}
      {days !== null ? <span className="block text-sm text-soft">{`${formatInt(days)} days`}</span> : null}
    </>
  );
}

const TH = "px-2 py-2 text-left align-bottom text-sm font-semibold";
const TD = "px-2 py-2 align-top";

export function ResultsList({
  rows,
  sort,
  onSort,
  busy = false,
}: {
  rows: SearchCase[];
  sort: Sort;
  onSort: (next: Sort) => void;
  busy?: boolean;
}) {
  const head = (column: Column, label: string, numeric = false) => {
    const dir = dirOf(column, sort);
    return (
      <th scope="col" aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined} className={cn(TH, numeric && "text-right")}>
        <button
          type="button"
          onClick={() => onSort(nextSort(column, sort))}
          className={cn(
            "inline-flex min-h-11 items-center gap-1 font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            numeric && "flex-row-reverse",
          )}
        >
          <span>{label}</span>{" "}
          <SortMark dir={dir} />
        </button>
      </th>
    );
  };
  const seen = rows.some((r) => r.decidedSeen);

  // A first search, with nothing to show yet: the list's own outline (a card each on a phone, the table's rows on a
  // wide screen) rather than an empty space (Dec 7 2026: feedback, "not just waiting").
  if (busy && rows.length === 0) return <ResultsSkeleton />;

  // A new search over an old answer: the old rows stay, dimmed, until the new ones replace them.
  return (
    <div aria-busy={busy || undefined} className={cn("transition-opacity duration-150 motion-reduce:transition-none", busy && "opacity-50")}>
      {/* A phone: a short card each. */}
      <ul className="divide-y-2 divide-border border-b-2 border-border sm:hidden">
        {rows.map((c) => {
          const days = daysTaken(c);
          return (
            <li key={`${c.program}:${c.caseNumber}`} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <CaseNumber c={c} />{" "}
                {c.status ? <CaseStatusChip status={statusShown(c.program, c.status)} /> : null}
              </div>{" "}
              <p className="text-base">
                <Employer c={c} />
              </p>{" "}
              <p className="mt-1 text-sm text-soft">
                {keepWhole([
                  programOf(c),
                  c.filedOn ? `filed ${day(c.filedOn)}` : null,
                  c.decidedOn ? `decided ${day(c.decidedOn)}${c.decidedSeen ? " (seen)" : ""}` : null,
                  days !== null ? `${formatInt(days)} days` : null,
                  c.wageYearly !== null ? `${formatDollars(c.wageYearly)} a year` : null,
                ]
                  .filter(Boolean)
                  .join(", "))}
              </p>{" "}
              <Moved c={c} />{" "}
              <Sources list={c.sources} />{" "}
            </li>
          );
        })}
      </ul>{" "}
      {/* A wide screen: one row each, the case with its status and sources in the first column, the rest sortable. The
          days a decision took sit under its date, and sort from the page's sort control. */}
      <ScrollBox label="Matching cases" className="hidden sm:block">
        <table className="w-full border-collapse">
          <caption className="sr-only">Matching cases, one per row</caption>
          <thead className="border-b-2 border-foreground">
            <tr>
              <th scope="col" className={TH}>
                Case and status{" "}
              </th>
              {head("employer", "Employer and job")}
              {head("filed", "Filed")}
              {head("decided", "Decided")}
              {head("wage", "Wage a year", true)}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
                <Fragment key={`${c.program}:${c.caseNumber}`}>
                  <tr className="border-b border-border">
                    <td className={TD}>
                      <CaseNumber c={c} />{" "}
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {c.status ? <CaseStatusChip status={statusShown(c.program, c.status)} /> : null}{" "}
                        <span className="text-sm text-soft">{keepWhole(programOf(c))}</span>
                      </span>{" "}
                      <Moved c={c} />{" "}
                      <Sources list={c.sources} />{" "}
                    </td>
                    <td className={cn(TD, "min-w-32")}>
                      <Employer c={c} />{" "}
                    </td>
                    <td className={cn(TD, "whitespace-nowrap text-sm")}>{day(c.filedOn) ?? "Not given"}{" "}</td>
                    <td className={cn(TD, "whitespace-nowrap text-sm")}>
                      <Decided c={c} />{" "}
                    </td>
                    <td className={cn(TD, "text-right font-mono tabular-nums")}>{c.wageYearly !== null ? formatDollars(c.wageYearly) : ""}{" "}</td>
                  </tr>
                </Fragment>
            ))}
          </tbody>
        </table>
      </ScrollBox>{" "}
      {seen ? (
        <p className="mt-3 text-sm text-soft">
          A decision marked seen is dated by the day our check of DOL&apos;s record first found it final. DOL&apos;s own date
          replaces it once DOL publishes the case in its file.
        </p>
      ) : null}
    </div>
  );
}


/** The results' outline while a first search loads: six cards on a phone, ten table rows on a wide screen. */
export function ResultsSkeleton() {
  return (
    <div role="status" aria-label="Loading the matching cases">
      <ul className="grid gap-3 sm:hidden">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <li key={i}>
            <Skeleton className="h-[5.5rem]" />
          </li>
        ))}
      </ul>{" "}
      <div className="hidden sm:block">
        <Skeleton variant="line" className="h-10 border-b-2 border-foreground/40" />
        <div className="mt-1 grid gap-1">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      </div>
    </div>
  );
}
