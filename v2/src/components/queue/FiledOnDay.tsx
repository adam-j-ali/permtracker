"use client";

import { Fragment, useEffect, useRef, useState } from "react";

import { DayCaseRow } from "@/components/queue/DayCaseRow";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { Pagination, usePerPage } from "@/components/ui/pagination";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { useUrlPatch, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { INITIAL_RE } from "@/lib/employerInitial";
import { DAY_PAGE_SIZE, dayView, sortsFor, type DayCase, type DaySort } from "@/lib/filingDay";
import { PROGRAM_NAMES, type FilingProgram } from "@/lib/filingsByDay";
import { formatInt } from "@/lib/format";
import { CASE_STATUS_FILL, caseStatusTint, prettyStatus } from "@/lib/statusTone";
import { choiceVariants } from "@/components/ui/choice";
import { checkedLine } from "@/lib/statusDates";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";
import { FIELD_BOX } from "@/lib/fieldBox";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";

/**
 * One filing day's cases, every program (owner, Oct 27 2026: a month opened down to the
 * cases; Nov 5 2026: every program, DOL's live record and its files together, searched and
 * sorted). Every status leads as a bar in the site's status colours and as chips that filter
 * the list; the employer's first letter narrows it, words search the case number, employer and
 * job, and the order can change. Picks and the page live in the address
 * (`?kind=lca&status=...&letter=B&q=amazon&sort=decided&page=2`), so a link can open any view.
 * PERM cases come from the server. Wage requests, LCAs and the seasonal programs load when a reader opens them, and
 * a day with no PERM case is handed its wage requests, since it opens on them.
 */

const KINDS: readonly FilingProgram[] = ["perm", "pwd", "lca", "seasonal"];
const LABEL: Record<FilingProgram, string> = {
  perm: "PERM cases",
  pwd: "Wage requests",
  lca: "H-1B LCAs",
  seasonal: "H-2A, H-2B and CW-1",
};

const CHIP = "inline-flex min-h-11 items-center gap-2 border-2 px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const fill = (status: string) => CASE_STATUS_FILL[caseStatusTint(status)];

type Remote = { cases: DayCase[]; capped: boolean; checked?: string };

export function FiledOnDay({
  perm,
  pwd,
  dayLabel,
  day,
  counts,
  moved = false,
  tabs = true,
  checked,
}: {
  perm: DayCase[];
  /** Left out, the wage requests load from /api/filed-on when their tab is opened (needs `day`). */
  pwd?: DayCase[];
  dayLabel: string;
  /** The day, `YYYY-MM-DD`: with it the tabs not handed over load from /api/filed-on. */
  day?: string;
  /** The day's counts from the filings document, for the tabs that load on demand. */
  counts?: Partial<Record<FilingProgram, number>>;
  /**
   * The list is of what DOL moved on the day (/perm-updates), where the default is what was filed on it. Each
   * row then says its own filing day, a case DOL moved twice is listed twice, and the words say "moved".
   */
  moved?: boolean;
  /** False for a list of one kind: the "which filings" buttons are left out. */
  tabs?: boolean;
  /** The day each program's last sweep asked DOL about its waiting cases. */
  checked?: Partial<Record<FilingProgram, string>>;
}) {
  const params = useUrlSearchParams();
  const patch = useUrlPatch();
  const kinds = day ? KINDS : KINDS.filter((k) => k === "perm" || k === "pwd");
  const fallback: FilingProgram = perm.length > 0 || !pwd?.length ? "perm" : "pwd";
  const asked = params.get("kind");
  const kind: FilingProgram = kinds.includes(asked as FilingProgram) ? (asked as FilingProgram) : fallback;
  const status = params.get("status") || null;
  const letterRaw = params.get("letter");
  const letter = letterRaw && INITIAL_RE.test(letterRaw) ? letterRaw : null;
  const sortRaw = params.get("sort");
  const page = Math.max(1, Math.floor(Number(params.get("page")) || 1));
  const top = useRef<HTMLDivElement>(null);

  // The search box writes the address as the reader types, and follows it back (a link, Back).
  const q = params.get("q") ?? "";
  const [typed, setTyped] = useState(q);
  const [seen, setSeen] = useState(q);
  if (q !== seen) {
    setSeen(q);
    setTyped(q);
  }

  const lazy = kind === "lca" || kind === "seasonal" || (kind === "pwd" && !pwd && !!day);
  const remote = usePublicQuery<Remote>(day && lazy ? `/api/filed-on?day=${day}&program=${kind}` : "skip", { clearFor: "/api/filed-on" });
  const loaded = lazy ? remote.data : undefined;
  const cases = kind === "perm" ? perm : kind === "pwd" && pwd ? pwd : (loaded?.cases ?? []);
  const rowsPer = usePerPage({ wide: DAY_PAGE_SIZE, address: { raw: params.get("per") ?? "", update: patch } });
  // Only the orders these rows can be put in; an address naming another opens in the employer order.
  const sorts = sortsFor(cases);
  const sort: DaySort = sorts.some((s) => s.key === sortRaw) ? (sortRaw as DaySort) : "employer";
  const view = dayView(cases, { status, letter, page, q, sort, per: rowsPer.per });
  const countOf = (k: FilingProgram) =>
    k === "perm" ? perm.length : k === "pwd" && pwd ? pwd.length : k === kind && loaded ? loaded.cases.length : counts?.[k];

  // A pick starts the list from its first page; the default kind leaves the address clean.
  const reset = (k: FilingProgram) =>
    patch({ kind: k === fallback ? null : k, status: null, letter: null, q: null, page: null });
  const pick = (p: Record<string, string | null>) => patch({ ...p, page: null });

  // Typing waits a moment before it moves the address, so each key isn't a history entry.
  useEffect(() => {
    if (typed === q) return;
    const t = setTimeout(() => patch({ q: typed.trim() ? typed : null, page: null }), 250);
    return () => clearTimeout(t);
  }, [typed, q, patch]);

  const noun = PROGRAM_NAMES[kind].plural;
  const checkedWords = checkedLine(view.rows, lazy ? loaded?.checked : checked?.[kind], longDate);

  return (
    <div ref={top} className="scroll-mt-24">
      <div role="group" aria-label="Which filings" className={cn("flex flex-wrap gap-2", !tabs && "hidden")}>
        {kinds.map((k) => {
          const n = countOf(k);
          return (
            <Fragment key={k}>
              <button type="button" aria-pressed={kind === k} onClick={() => reset(k)} className={choiceVariants({ on: kind === k })}>
                {LABEL[k]} {n === undefined ? null : <span className="font-mono tabular-nums">{formatInt(n)}</span>}
              </button>{" "}
            </Fragment>
          );
        })}
      </div>{" "}
      {lazy && remote.failed ? (
        <RequestFailed className="mt-6 bg-tint p-4 border-2 border-border" what={`The ${LABEL[kind]} for ${dayLabel}`} failure={remote.failure} onRetry={remote.retry} />
      ) : lazy && !loaded ? (
        <p className="mt-6 text-base text-soft" role="status">
          Loading the {noun} filed on {dayLabel}.
        </p>
      ) : cases.length === 0 ? (
        <p className="mt-6 text-base text-soft">
          {moved ? <>Our checks saw DOL move none on {dayLabel}.</> : <>DOL&apos;s record holds none filed on {dayLabel}.</>}
        </p>
      ) : (
        <>
          {/* The day by status, every case one sliver of the bar. */}
          <div aria-hidden="true" className="mt-6 flex h-6 w-full overflow-hidden border-2 border-foreground">
            {view.statuses.map((s) => (
              <span key={s.status} className={cn("h-full border-r-2 border-foreground last:border-r-0", fill(s.status))} style={{ width: `${(s.n / cases.length) * 100}%` }} />
            ))}
          </div>{" "}
          <div role="group" aria-label="Status" className="mt-4 flex flex-wrap gap-2">
            {view.statuses.map((s) => (
              <Fragment key={s.status}>
                <button
                  type="button"
                  aria-pressed={status === s.status}
                  onClick={() => pick({ status: status === s.status ? null : s.status })}
                  className={cn(CHIP, status === s.status ? "border-foreground" : "border-transparent", fill(s.status))}
                >
                  {prettyStatus(s.status)} <span className="font-mono tabular-nums">{formatInt(s.n)}</span>
                </button>{" "}
              </Fragment>
            ))}
          </div>{" "}
          {/* On a phone the 26 letters are one row that scrolls sideways: wrapped, they were five rows of buttons
              above the first case, and hidden (one release), a phone had no letters at all. */}
          <div
            role="group"
            aria-label="Employer's first letter"
            className="mt-3 flex gap-1 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
          >
            {view.letters.map((l) => (
              <Fragment key={l.letter}>
                <button
                  type="button"
                  aria-pressed={letter === l.letter}
                  aria-label={`${l.letter === "#" ? "A digit or symbol" : l.letter}, ${l.n} ${l.n === 1 ? "case" : "cases"}`}
                  onClick={() => pick({ letter: letter === l.letter ? null : l.letter })}
                  className={cn(choiceVariants({ on: letter === l.letter }), "min-w-11 shrink-0 px-2 font-mono")}
                >
                  {l.letter}
                </button>{" "}
              </Fragment>
            ))}
          </div>{" "}
          <div className="mt-5 flex flex-wrap items-end gap-3">
            {/* Around the label, so the list under the box is never read as part of the box's name. The box
                writes the address itself, so a search made here fills it again in place. */}
            <RecentSearchesField record="filter" value={typed} onRestore={setTyped} className="min-w-0 flex-[1_1_16rem]">
              <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold">
                Search the day
                <input
                  maxLength={SEARCH_TEXT_MAX}
                  type="search"
                  name="q"
                  autoComplete="off"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="Case, employer or job"
                  className={`w-full ${FIELD_BOX}`}
                />
              </label>
            </RecentSearchesField>{" "}
            <label className="flex min-w-0 flex-[0_1_14rem] flex-col gap-1 text-sm font-semibold">
              Order
              <select
                name="sort"
                value={sort}
                onChange={(e) => pick({ sort: e.target.value === "employer" ? null : e.target.value })}
                className={`w-full ${FIELD_BOX}`}
              >
                {sorts.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>{" "}
          <p className="mt-5 text-sm text-soft" aria-live="polite">
            {formatInt(view.total)} of {formatInt(cases.length)} {noun}
            {status ? `, ${prettyStatus(status)}` : ""}
            {letter ? `, employers under ${letter}` : ""}
            {q.trim() ? `, matching “${q.trim()}”` : ""}
            {checkedWords ? `. ${checkedWords}` : ""}
          </p>{" "}
          <ul className="mt-2 divide-y-2 divide-border border-y-2 border-border">
            {view.rows.map((r, i) => (
              // A list of moves can hold one case twice (denied, then reopened), so its status is in the key.
              <DayCaseRow key={moved ? `${r.caseNumber} ${r.status}` : r.caseNumber} c={r} filed={moved} className={rowsPer.narrowHidden(i)} />
            ))}
          </ul>{" "}
          {lazy && loaded?.capped ? (
            <p className="mt-4 text-sm text-soft">This day holds more than the list shows, so it lists the first of them by employer.</p>
          ) : null}
          <Pagination
            className="mt-6"
            page={view.page}
            pageCount={view.pageCount}
            onPage={(n) => patch({ page: n > 1 ? String(n) : null })}
            total={view.total}
            perPage={rowsPer.per}
            noun={kind === "perm" ? "cases" : "filings"}
            scrollTo={top}
            per={rowsPer}
          />
        </>
      )}
    </div>
  );
}
