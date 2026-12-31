"use client";

import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import type { DeadlineGroups, DeadlineItem } from "@convex/lib/dashboardTypes";
import { ownCaseDeadlineLabel } from "@convex/lib/perm/deadlines/ownCaseWords";
import { DAYS_PER_MONTH_2DP } from "@convex/lib/time";
import { caseTitle } from "@convex/lib/caseLabel";

import { PrintWeek } from "@/components/dashboard/PrintWeek";
import { TodoTick } from "@/components/todos/TodoTick";
import { Fold } from "@/components/ui/fold";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatDeadlineDate } from "@/components/cases/case-card.utils";
import type { CaseName } from "@/lib/myCase/whose";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";

/** The days ahead the printed sheet holds. */
const WEEK_DAYS = 7;
/** How many dates show before the rest wait behind their count. */
const SHOWN = 3;
/** A date this near, or late, is said before the figures (WaitingHome). */
export const SOON_DAYS = 30;

/** Every date on the person's cases, in the waiting side's words, the earliest first. */
export function datesOf(groups: Pick<DeadlineGroups, "overdue" | "thisWeek" | "thisMonth" | "later"> | undefined | null): DeadlineItem[] {
  if (!groups) return [];
  return [...groups.overdue, ...groups.thisWeek, ...groups.thisMonth, ...groups.later]
    .map((d) => ({ ...d, label: ownCaseDeadlineLabel(d.type, d.label, d.adName) }))
    .sort((a, b) => a.daysUntil - b.daysUntil);
}

/** How far a date is, as people say it: days up to two months, then months, then years. */
export function farWords(days: number): string {
  if (days < 0) return `${-days} ${days === -1 ? "day" : "days"} late`;
  if (days === 0) return "today";
  if (days <= 60) return `in ${days} ${days === 1 ? "day" : "days"}`;
  const months = Math.round(days / DAYS_PER_MONTH_2DP);
  return months < 24 ? `in about ${months} months` : `in about ${Math.round(months / 12)} years`;
}

/**
 * "Your dates": the days on the person's own cases that something opens, ends or is due, the next one first. The case
 * manager's four-group board (DeadlineHeroWidget) is for many cases; one person has a handful, spread over years.
 */
export function YourDates({ dates, nameOf }: { dates: readonly DeadlineItem[]; nameOf: (caseId: string) => CaseName | null }) {
  if (dates.length === 0) return null;
  const rest = dates.slice(SHOWN);
  return (
    <section id="deadlines" aria-labelledby="your-dates">
      <div>
        <h2 id="your-dates" className={SECTION_TITLE}>
          Your dates
        </h2>
      </div>{" "}
      <Rows dates={dates.slice(0, SHOWN)} nameOf={nameOf} className="mt-5" />{" "}
      <div className="mt-2 flex flex-wrap items-start gap-x-8">
        {rest.length > 0 ? (
          <div className="min-w-0 flex-1 basis-72">
            <Fold name="dates" summary={`${rest.length} later ${rest.length === 1 ? "date" : "dates"}`}>
              <Rows dates={rest} nameOf={nameOf} className="mt-2" />
            </Fold>
          </div>
        ) : null}{" "}
        <Link href="/calendar" className="link inline-flex min-h-11 items-center text-base font-semibold">
          Open your calendar
        </Link>{" "}
        <PrintWeek items={dates.filter((d) => d.daysUntil <= WEEK_DAYS)} />
      </div>
    </section>
  );
}

function Rows({ dates, nameOf, className }: { dates: readonly DeadlineItem[]; nameOf: (caseId: string) => CaseName | null; className?: string }) {
  return (
    <ul className={cn("@container object divide-y-2 divide-border overflow-clip", className)}>
      {dates.map((d) => {
        const late = d.daysUntil < 0;
        const own = nameOf(d.caseId);
        // A case the page can't name yet is named as its own row on the cases page is.
        const title = own?.title ?? caseTitle({ roadName: d.roadName, employerName: d.employerName, beneficiaryIdentifier: d.beneficiaryName }, d.ownTitle);
        return (
          <li key={`${d.caseId}:${d.type}:${d.label}:${d.dueDate}:${d.noteId ?? ""}`} className={d.noteId ? "flex items-center gap-1 pl-2" : undefined}>
            {d.noteId ? <TodoTick caseId={d.caseId} noteId={d.noteId} words={d.label} /> : null}
            <IntentLink
              href={`/cases/${d.caseId}`}
              className="grid min-h-11 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 px-4 py-3 transition-colors hover:bg-tint focus-visible:-outline-offset-4 motion-reduce:transition-none sm:px-5 @xl:grid-cols-[9rem_minmax(0,1fr)_auto] @xl:gap-x-6"
            >
              <span className={cn("font-heading text-lg font-bold @xl:col-start-1 @xl:row-start-1", late && "text-destructive-text")}>{formatDeadlineDate(d.dueDate)}</span>{" "}
              {/* On a phone how far it is sits beside the date, and what it is runs the width under both. */}
              <span className="col-span-2 row-start-2 min-w-0 @xl:col-span-1 @xl:col-start-2 @xl:row-start-1">
                <span className="block text-base font-semibold" data-private={d.noteId ? true : undefined}>
                  <KeepWhole>{d.label}</KeepWhole>
                </span>{" "}
                <span className="block text-base text-muted-foreground" data-private={own && !own.named ? undefined : true}>
                  <KeepWhole>{title}</KeepWhole>
                </span>
              </span>{" "}
              <span className={cn("text-base @xl:col-start-3 @xl:row-start-1", late ? "font-semibold text-destructive-text" : "text-muted-foreground")}>{farWords(d.daysUntil)}</span>
            </IntentLink>
          </li>
        );
      })}
    </ul>
  );
}
