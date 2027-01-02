"use client";

import { isTodoLabel } from "@convex/lib/todos";
import { isAskLabel } from "@convex/lib/clientAsks";
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { CalendarBlankIcon, CalendarPlusIcon, FolderOpenIcon } from "@phosphor-icons/react";

import AddCaseButton from "@/components/dashboard/AddCaseButton";
import { buttonVariants } from "@/components/ui/button";
import { EmptyScreen } from "@/components/ui/empty-screen";
import { CalendarCollage } from "@/components/greenCard/PageCollages";
import { KeepWhole } from "@/components/ui/keep-whole";
import { RoadWindowOf, useWindowsByCase } from "@/components/cases/RoadWindowOf";
import { StepWindowAnswer } from "@/components/cases/StepWindowAnswer";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import type { CalendarQueryRow } from "@/lib/calendar/fromQuery";
import { caseRoadView, stepOfWindow, type RoadWindow } from "@/lib/caseRoadView";
import { printedDay } from "@/lib/greenCard/answer";
import { accountCalendar, byDay, type AccountCase, type CalendarCase, type CalendarDayGroup, type AskedCase, type SharedCalendarCase } from "@/lib/myCase/accountCalendar";
import { myCaseRoad, waitingSince } from "@/lib/myCase/road";
import { dayCount } from "@/lib/myCase/roadGlance";
import type { CaseName } from "@/lib/myCase/whose";
import { cn } from "@/lib/utils";
import { APP_PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { longDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";
import { FoldCaret } from "@/components/data/Fold";

/** A Google Calendar link that opens a new all-day event for one day; nothing is sent until the person saves. */
export function googleCalendarHref(e: { words: string; date: string }): string {
  const day = e.date.replaceAll("-", "");
  const next = new Date(Date.parse(`${e.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10).replaceAll("-", "");
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.words, dates: `${day}/${next}`, details: "From your cases on PERM Tracker." });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** The estimates shown before the rest are folded, and the past days shown before "Show all". */
const ESTIMATES_SHOWN = 3;
const PAST_SHOWN = 8;

const NONE_SHARED: readonly SharedCalendarCase[] = [];
const NONE_ASKED: readonly AskedCase[] = [];

interface CaseWindow {
  /** The cases it's for: a spouse's I-485 filed with the person's own reads the same days, so they share a card. */
  cases: readonly CalendarCase[];
  w: RoadWindow;
  step: { name: string; started: string | null };
}

/** A case's window with the step it's about. One that has passed is said only while the case is still at that step. */
function caseWindow(c: CalendarCase, w: RoadWindow | null | undefined, today: string): CaseWindow | null {
  const step = w ? stepOfWindow(c.row, w, caseRoadView(c.row as never)) : null;
  if (!w || !step || (w.to < today && step.state !== "now")) return null;
  return { cases: [c], w, step: { name: step.name, started: waitingSince(myCaseRoad(c.row).steps, w.step) } };
}

/** The soonest first, and one entry for cases at the same step with the same days. */
function together(windows: readonly CaseWindow[], today: string): CaseWindow[] {
  const same = new Map<string, CaseWindow>();
  for (const x of windows) {
    const key = [x.w.step, x.w.from, x.w.to, x.w.likely, x.w.source, x.w.started ?? x.step.started].join("|");
    const held = same.get(key);
    same.set(key, held ? { ...held, cases: [...held.cases, ...x.cases] } : x);
  }
  return [...same.values()].sort((a, b) => printedDay(a.w, today).localeCompare(printedDay(b.w, today)) || a.w.from.localeCompare(b.w.from));
}

/** Which case a day is on, when the account keeps more than one. A name the person typed is masked while they share. */
function CaseLine({ of, className }: { of: CaseName | null; className?: string }) {
  return of ? (
    <span className={cn("block text-sm text-muted-foreground [overflow-wrap:anywhere]", className)} {...(of.named ? { "data-private": true } : {})}>
      <KeepWhole>{of.title}</KeepWhole>
    </span>
  ) : null;
}

/** The way from a day to the case it's on, on every card. The day follows it for a screen reader. */
function OpenCase({ href, about }: { href: string; about: string }) {
  return (
    <IntentLink href={href} className="link inline-flex min-h-11 items-center gap-2 text-base font-semibold">
      <FolderOpenIcon className="size-4" weight="bold" aria-hidden="true" /> Open the case<span className="sr-only">{`: ${about}`}</span>
    </IntentLink>
  );
}

/** One date as a card. */
function DatedCard({ className, estimate = false, children }: { className?: string; estimate?: boolean; children: ReactNode }) {
  return (
    <li className={cn("p-4 sm:p-5", className ?? "border-2 border-border bg-card")} {...(estimate ? { "data-likely-window": true } : {})}>
      {children}
    </li>
  );
}

/** An estimate, said as one: the home's answer and its bar, never a day on the calendar. */
function EstimateCard({ cases, w, step, first, today }: CaseWindow & { first: boolean; today: string }) {
  const [c] = cases;
  return (
    <DatedCard className={first ? "object object-mine" : undefined} estimate>
      <StepWindowAnswer c={c!.row} step={step} w={w} today={today} />{" "}
      {cases.length > 1 ? (
        // Each case by its name, which opens it: "Open the case" twice wouldn't say which.
        <ul className="mt-2">
          {cases.map(({ id, href, of }) => (
            <li key={id}>
              <IntentLink href={href} className="link inline-flex min-h-11 items-center gap-2 text-base font-semibold" {...(of?.named ? { "data-private": true } : {})}>
                <FolderOpenIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" /> <KeepWhole>{of?.title ?? "Open the case"}</KeepWhole>
              </IntentLink>{" "}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <CaseLine of={c!.of} className="mt-1" />{" "}
          <p className="mt-2">
            <OpenCase href={c!.href} about={step.name} />
          </p>
        </>
      )}
    </DatedCard>
  );
}

function DayCard({ d, first, today }: { d: CalendarDayGroup; first: boolean; today: string }) {
  const n = daysBetween(today, d.date);
  // A firm's ask is "by" its day, so it's never worded as due or late.
  const late = d.ask ? "ago" : "late";
  const when = n === 0 ? (d.due ? "Due today" : "Today") : n < 0 ? `${dayCount(-n)} ${late}` : `${d.due ? "Due in" : "In"} ${dayCount(n)}`;
  return (
    <DatedCard className={d.due || d.ask ? "object object-todo" : first ? "object object-mine" : undefined}>
      <p className="font-mono text-sm font-bold text-muted-foreground">{when}</p>{" "}
      <p className="mt-1 font-heading text-2xl font-bold leading-tight">{longDate(d.date)}</p>{" "}
      {d.all.map((words) => (
        <p key={words} className="mt-1 text-base font-semibold" data-private={isTodoLabel(words) || isAskLabel(words) ? true : undefined}>
          <KeepWhole>{words}</KeepWhole>{" "}
        </p>
      ))}{" "}
      <CaseLine of={d.of} />{" "}
      <p className="mt-2 flex flex-wrap gap-x-5">
        <OpenCase href={d.href} about={d.words} />{" "}
        {d.exportable ? (
          <a href={googleCalendarHref(d)} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center gap-2 text-base font-semibold">
            <CalendarPlusIcon className="size-4" weight="bold" aria-hidden="true" /> Add to Google Calendar
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : null}
      </p>
    </DatedCard>
  );
}

/**
 * The waiting side's calendar: the appointments and milestones of every live case the account keeps (accountCalendar),
 * each naming its case when there's more than one. What's coming up first, estimates among it by date and one that has
 * passed at the top, each day with a link to add it to the person's own calendar; then what already happened, year by
 * year. The case manager's calendar of deadlines is one link away.
 */
export function MyCalendar({
  cases,
  calendarRows = [],
  shared = NONE_SHARED,
  asked = NONE_ASKED,
  today,
  onShowAll,
  sync = null,
}: {
  cases: readonly AccountCase[];
  /** The calendar page's own rows (api.calendar.getCalendarEvents), for the days no timeline step holds. */
  calendarRows?: readonly CalendarQueryRow[];
  /** The cases a firm shares with the account (api.clientCaseLinks.sharedDates). */
  shared?: readonly SharedCalendarCase[];
  /** What a firm asks for on those cases (api.clientAsks.mine). */
  asked?: readonly AskedCase[];
  today: string;
  onShowAll: () => void;
  /** The way to Google Calendar, or that it's on (GoogleSyncLink). */
  sync?: ReactNode;
}): ReactNode {
  const { shown, ahead, past } = useMemo(() => {
    const got = accountCalendar(cases, calendarRows, today, shared, asked);
    return { shown: got.cases, ahead: byDay(got.ahead), past: byDay(got.past) };
  }, [cases, calendarRows, today, shared, asked]);
  const withVisa = useVisaCurrent(useMemo(() => shown.map((c) => c.row), [shown]));
  const [read, onRead] = useWindowsByCase();
  const [allPast, setAllPast] = useState(false);
  const windows = together(shown.flatMap((c) => caseWindow(c, read[c.id], today) ?? []), today);
  const nearest = windows.slice(0, ESTIMATES_SHOWN);
  const rest = windows.slice(ESTIMATES_SHOWN);
  // One heading a year: a heading a month stood over nearly every row, and each row already says its month and day.
  const byYear = new Map<string, CalendarDayGroup[]>();
  for (const e of allPast ? past : past.slice(0, PAST_SHOWN)) byYear.set(e.date.slice(0, 4), [...(byYear.get(e.date.slice(0, 4)) || []), e]);
  const nothingAhead =
    shown.length > 0 && shown.every((c) => shared.some((s) => s.linkId === c.id))
      ? "Each date still to come shows here once added by the firm that shares the case."
      : "Add an interview or any other date on your case's page, and each one still to come shows here.";
  // In the order of the days printed on the cards.
  const comingUp = [
    ...ahead.map((d) => ({ at: d.date, day: d, window: null })),
    ...nearest.map((w) => ({ at: printedDay(w.w, today), day: null, window: w })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <div className="space-y-10">
      {shown.map(({ id, row }) => (
        <RoadWindowOf key={id} id={id} row={withVisa(row)} onRead={onRead} />
      ))}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <h1 className={APP_PAGE_TITLE}>Your calendar</h1>{" "}
          <AddCaseButton />
        </div>{" "}
        <div className="flex flex-wrap items-center gap-x-6">
          <button type="button" onClick={onShowAll} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
            <CalendarBlankIcon className="size-5" weight="bold" aria-hidden="true" /> Every deadline on the calendar
          </button>{" "}
          {sync}
        </div>
      </div>{" "}

      <section aria-labelledby="coming-up">
        <h2 id="coming-up" className={SECTION_TITLE}>
          Coming up
        </h2>{" "}
        {ahead.length > 0 || windows.length > 0 ? (
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
            {comingUp.map(({ day, window: w }, i) =>
              day ? (
                <DayCard key={day.key} d={day} first={i === 0} today={today} />
              ) : (
                <EstimateCard key={w.cases[0]!.id} {...w} first={i === 0} today={today} />
              ),
            )}
          </ul>
        ) : past.length === 0 && shown.length > 0 ? (
          <div className="mt-4">
            <EmptyScreen picture="month" preview={<CalendarCollage />} title="Nothing dated ahead yet" line={<KeepWhole>{nothingAhead}</KeepWhole>}>
              <Link href={shown[0]!.href} className={buttonVariants({ size: "lg" })}>
                <FolderOpenIcon weight="bold" aria-hidden="true" />
                Open your case
              </Link>
            </EmptyScreen>
          </div>
        ) : (
          <p className="mt-4 bg-tint p-5 text-base">
            <KeepWhole>{`Nothing dated ahead yet. ${nothingAhead}`}</KeepWhole>
          </p>
        )}{" "}
        {rest.length > 0 ? (
          <details className="group/fold mt-4">
            <summary className="link inline-flex min-h-11 cursor-pointer items-center font-semibold gap-1.5">
              {`${rest.length} more ${rest.length === 1 ? "estimate" : "estimates"}`}
              {" "}
              <FoldCaret />
            </summary>{" "}
            <ul className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
              {rest.map((w) => (
                <EstimateCard key={w.cases[0]!.id} {...w} first={false} today={today} />
              ))}
            </ul>
          </details>
        ) : null}
      </section>{" "}

      {past.length > 0 ? (
        <section aria-labelledby="already-happened">
          <h2 id="already-happened" className={SECTION_TITLE}>
            Already happened
          </h2>{" "}
          <div className="mt-4 space-y-6">
            {[...byYear.entries()].map(([year, list]) => (
              <div key={year}>
                <h3 className="font-mono text-sm font-bold text-muted-foreground">{year}</h3>{" "}
                <ul className="mt-2 divide-y-2 divide-border border-y-2 border-border">
                  {list.map((e) => (
                    <li key={e.key} className="grid grid-cols-[7rem_1fr] items-baseline gap-4 py-3 [&>*]:min-w-0">
                      <span className="font-mono text-sm font-bold">{longDate(e.date)?.replace(/, \d{4}$/, "")}</span>{" "}
                      <span>
                        <span className="font-semibold">
                          <KeepWhole>{e.words}</KeepWhole>
                        </span>{" "}
                        <CaseLine of={e.of} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>{" "}
          {past.length > PAST_SHOWN ? (
            <button type="button" aria-expanded={allPast} onClick={() => setAllPast((all) => !all)} className="link mt-4 inline-flex min-h-11 items-center font-semibold">
              {allPast ? `Show the newest ${PAST_SHOWN}` : `Show all ${past.length} dates`}
            </button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
