"use client";

/**
 * The dashboard's deadlines: one line counting the late ones and this week's,
 * then every deadline in four groups by when it falls. Convex keeps the query
 * live, so the list is always current.
 *
 * @see perm_flow.md (Deadlines/Windows section)
 */

import { CalendarPlusIcon, CurrencyDollarIcon, FileTextIcon, MegaphoneIcon, StampIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { type ReactNode } from "react";

import { useFirstQuery } from "@/components/app/FirstReads";
import { api } from "@convex/_generated/api";
import type { DeadlineGroups } from "@convex/lib/dashboardTypes";
import { FILING_WINDOW_RULE_LIMITED } from "@/lib/cases/dateRules";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { STAGE_VISUALS } from "@/components/status/stage-visuals";
import { EmptyScreen } from "@/components/ui/empty-screen";
import { DeadlinesCollage } from "@/components/greenCard/GreenCardCollage";
import { cn } from "@/lib/utils";
import AddCaseButton from "./AddCaseButton";
import { PrintWeek } from "./PrintWeek";
import UrgencyGroup from "./UrgencyGroup";
import { WidgetHeader, WidgetLink } from "./widget-primitives";
import { boardLine, oneRowADay } from "@/lib/cases/deadlineRows";
import { TODO_TYPE } from "@convex/lib/todos";

const GROUPS = [
  { key: "overdue", title: "Overdue" },
  { key: "thisWeek", title: "This week" },
  { key: "thisMonth", title: "This month" },
  { key: "later", title: "Later" },
] as const;

/** Deadlines a month or more off show the nearest few, so what's late or due soon keeps the board. */
const LATER_SHOWN = 3;

/** The summary's groups that are still open: a green card's stages, a work visa and the other roads. Complete and closed are done. */
const OPEN_GROUPS = ["pwd", "recruitment", "eta9089", "i140", "i130", "i485", "consular", "workVisa", "otherKinds"] as const;

/** The open cases. A group the server doesn't send counts none, so the page holds while it and the site are a release apart. */
export function openCaseCount(summary: Partial<Record<(typeof OPEN_GROUPS)[number], { count: number }>> | undefined): number | undefined {
  return summary && OPEN_GROUPS.reduce((n, group) => n + (summary[group]?.count || 0), 0);
}

/**
 * The line the board opens with: how many are late and how many are due this week, or how far off the next one is. Which
 * ones they are is the rows right under it, late ones first, each with its case and its person.
 */
export function deadlineAnswer(data: Pick<DeadlineGroups, "overdue" | "thisWeek" | "thisMonth" | "later">, openCases: number | undefined): string {
  const line = boardLine([...data.overdue, ...data.thisWeek, ...data.thisMonth, ...data.later].map((d) => ({ daysUntil: d.daysUntil, todo: d.type === TODO_TYPE })));
  if (line) return line;
  if (openCases !== undefined && openCases > 0) {
    return `Nothing is due on your ${openCases.toLocaleString("en-US")} open ${openCases === 1 ? "case" : "cases"}. Deadlines appear as you add dates.`;
  }
  return "Add a case and the deadlines appear here, worked out from the dates.";
}

export const SAMPLE_ANSWER = "These are the sample case's deadlines. Add your own case to see yours.";

/** The four deadlines the app works out from a case's dates, shown to an account with no case yet. */
const DEADLINE_KINDS = [
  { Icon: CurrencyDollarIcon, stage: "pwd", name: "Wage determination", what: "The day the window ends, so the filing still falls inside." },
  { Icon: MegaphoneIcon, stage: "recruitment", name: "Recruitment", what: "When the ads must run, and when the 30-day wait after the last one ends." },
  {
    Icon: FileTextIcon, stage: "eta9089",
    name: "ETA-9089 filing window",
    what: FILING_WINDOW_RULE_LIMITED,
  },
  { Icon: StampIcon, stage: "i140", name: "I-140", what: "The last day to file before the certified ETA-9089 expires." },
] as const;

/**
 * An account with no case: what the board will hold, drawn from sample cases, beside the way to start it. The four
 * deadlines it works out are listed under the button, each with its stage's colour.
 */
function NoCasesPanel(): ReactNode {
  return (
    <EmptyScreen
      inset
      preview={<DeadlinesCollage />}
      title="Your first case fills this board"
      line="Type in the dates you have. Every deadline that follows from them lands here, sorted by how soon each one falls, and moves when a date changes."
    >
      <div className="flex w-full flex-col items-center gap-5 lg:items-start">
        <AddCaseButton />{" "}
        <ul aria-label="Deadlines worked out for each case" className="grid w-full grid-cols-1 gap-3 text-left">
          {DEADLINE_KINDS.map(({ Icon, stage, name, what }) => (
            <li key={name} className="flex min-w-0 gap-3">
              <span className={cn("flex size-9 shrink-0 items-center justify-center border-2 border-foreground", STAGE_VISUALS[stage].fill, STAGE_VISUALS[stage].onFill)}>
                <Icon aria-hidden="true" className="size-5" weight="bold" />
              </span>{" "}
              <span className="min-w-0">
                <span className="block font-semibold">{name}</span>{" "}
                <span className="block text-sm text-muted-foreground">{what}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </EmptyScreen>
  );
}

/** Straight to the one case's dates, or to the list when there are more. */
function datesHref(cases: ReadonlyArray<{ _id: string; isSample?: boolean }> | undefined): string {
  const own = cases?.filter((c) => !c.isSample) ?? [];
  return own.length === 1 ? `/cases/${own[0]!._id}/edit` : "/cases";
}

/** Open cases holding no date at all: what their dates will turn into, and the way to add them. */
function NoDatesPanel({ href }: { href: string }): ReactNode {
  return (
    <EmptyScreen inset preview={<DeadlinesCollage />} title="Dates become deadlines" line="Add the wage request or recruitment dates you have, and every deadline that follows lands here.">
      <Link href={href} className={buttonVariants({ size: "lg" })}>
        <CalendarPlusIcon weight="bold" aria-hidden="true" />
        Add dates
      </Link>
    </EmptyScreen>
  );
}

export function DeadlineHeroLoadingSkeleton(): ReactNode {
  return (
    <section className="object" aria-busy={true} aria-label="Deadlines">
      <WidgetHeader title="Deadlines" boxed />
      <div className="p-5">
        <Skeleton variant="line" className="h-7 w-full max-w-xl" />
        <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-4">
          {GROUPS.map((g) => (
            <div key={g.key}>
              <Skeleton variant="line" className="h-6 w-28" />
              <Skeleton variant="block" className="mt-3 h-14" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function DeadlineHeroWidget(): ReactNode {
  const read = useFirstQuery(api.dashboard.getDeadlines);
  // The dashboard reads the summary with these arguments too, so this shares
  // its subscription.
  const summary = useFirstQuery(api.dashboard.getSummary);
  // Shared with the other parts that read the case list: an account holding only the sample case hears that these
  // dates aren't its own, and what to do.
  const cases = useFirstQuery(api.cases.list, {});
  const sampleOnly = !!cases?.length && cases.every((c) => c.isSample);

  if (read === undefined) return <DeadlineHeroLoadingSkeleton />;

  const data = { overdue: oneRowADay(read.overdue), thisWeek: oneRowADay(read.thisWeek), thisMonth: oneRowADay(read.thisMonth), later: oneRowADay(read.later) };

  const total = data.overdue.length + data.thisWeek.length + data.thisMonth.length + data.later.length;
  const openCases = openCaseCount(summary);
  const noCases = total === 0 && openCases === 0;

  return (
    <section
      id="deadlines"
      data-tour="deadline-hero"
      aria-labelledby="deadlines-title"
      className="object"
    >
      {data.overdue.length > 0 ? (
        <div data-testid="deadlines-late-strip" aria-hidden="true" className="h-1.5 bg-destructive" />
      ) : null}
      <WidgetHeader boxed id="deadlines-title" title="Deadlines" count={noCases ? undefined : total} action={
          <span className="flex flex-wrap items-center justify-end gap-x-3 whitespace-nowrap sm:gap-x-4">
            <PrintWeek items={[...data.overdue, ...data.thisWeek]} />{" "}
            <WidgetLink href="/calendar">Calendar</WidgetLink>
          </span>
        }
      />
      <div className="p-3 sm:p-5">
        {noCases ? null : <p className="font-heading text-xl font-bold leading-snug sm:text-2xl">{sampleOnly ? SAMPLE_ANSWER : deadlineAnswer(data, openCases)}</p>}
        {noCases ? (
          <NoCasesPanel />
        ) : (
          // Each group as tall as its own deadlines: stretched to its neighbour's
          // height, a short group read as a tall empty wash. With nothing due
          // anywhere, the four zeros stay on the board, two by two on a phone.
          <>
          {total === 0 && !sampleOnly ? (
            <div className="mt-5">
              <NoDatesPanel href={datesHref(cases)} />
            </div>
          ) : null}{" "}
          <div
            className={
              total > 0
                ? "mt-5 grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-4"
                : "mt-5 grid grid-cols-2 items-start gap-3 xl:grid-cols-4"
            }
          >
            {GROUPS.map((g) => (
              <UrgencyGroup key={g.key} title={g.title} urgency={g.key} items={data[g.key]} maxItems={g.key === "later" ? LATER_SHOWN : undefined} keepWhenEmpty={total === 0} />
            ))}
          </div>
          </>
        )}
      </div>
    </section>
  );
}
