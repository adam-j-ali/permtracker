"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarBlankIcon, CalendarPlusIcon, FolderOpenIcon } from "@phosphor-icons/react";

import AddCaseButton from "@/components/dashboard/AddCaseButton";
import { BoldPicture } from "@/components/ui/bold-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useRoadWindow } from "@/components/cases/useRoadWindow";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { dayPicture } from "@/lib/dayPictures";
import type { CalendarQueryRow } from "@/lib/calendar/fromQuery";
import { caseRoadView, roadWindowWords, windowSourceWords, type RoadWindow } from "@/lib/caseRoadView";
import { accountCalendar, type AccountCase, type CalendarCase, type CalendarDay } from "@/lib/myCase/accountCalendar";
import { dayCount } from "@/lib/myCase/roadGlance";
import type { CaseName } from "@/lib/myCase/whose";
import { cn } from "@/lib/utils";
import { longDate, shortDate } from "@convex/lib/months";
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
const PAST_SHOWN = 20;

interface CaseWindow extends RoadWindow {
  caseId: string;
  stepName: string;
  of: CaseName | null;
}

/** Reads one case's estimate (the case page's own) and hands it up, so the nearest can be shown among the days ahead. Draws nothing. */
function EstimateOf({ c, today, onRead }: { c: CalendarCase; today: string; onRead: (id: string, w: CaseWindow | null) => void }): null {
  const withVisa = useVisaCurrent(c.visa ? null : [c.row]);
  const w = useRoadWindow(withVisa(c.row), !c.visa);
  const id = String(c.row._id);
  const stepName = w ? (caseRoadView(c.row as never).find((s) => s.id === w.step)?.name ?? null) : null;
  const read: CaseWindow | null = w && stepName && w.to >= today ? { ...w, caseId: id, stepName, of: c.of } : null;
  const key = JSON.stringify(read);
  useEffect(() => {
    onRead(id, JSON.parse(key) as CaseWindow | null);
  }, [id, key, onRead]);
  return null;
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
function OpenCase({ id, about }: { id: string; about: string }) {
  return (
    <Link href={`/cases/${id}`} className="link inline-flex min-h-11 items-center gap-2 text-base font-semibold">
      <FolderOpenIcon className="size-4" weight="bold" aria-hidden="true" /> Open the case<span className="sr-only">{`: ${about}`}</span>
    </Link>
  );
}

/** One date as a card: what kind of day it is as a picture down its side, then its words. */
function DatedCard({ words, className, estimate = false, children }: { words: string; className?: string; estimate?: boolean; children: ReactNode }) {
  return (
    <li className={cn("flex", className ?? "border-2 border-border bg-card")} {...(estimate ? { "data-likely-window": true } : {})}>
      <BoldPicture name={dayPicture(words)} className="flex w-24 shrink-0 items-center border-r-2 border-border p-2 max-[359px]:w-16 max-[359px]:p-1 sm:w-32 sm:p-3" />{" "}
      <div className="min-w-0 flex-1 p-4 sm:p-5">{children}</div>
    </li>
  );
}

/** An estimate, said as one: a window, hatched like the timeline's, never a day on the calendar. */
function EstimateCard({ w, first, today }: { w: CaseWindow; first: boolean; today: string }) {
  return (
    <DatedCard words={`${w.stepName}: decided`} className={first ? "object object-mine" : undefined} estimate>
      <p className="font-mono text-sm font-bold text-muted-foreground">{windowSourceWords(w, (d) => shortDate(d) ?? d) ?? "Our estimate"}</p>{" "}
      <p className="mt-1 font-heading text-2xl font-bold leading-tight">
        <KeepWhole>{roadWindowWords(w, (d) => shortDate(d) ?? d, today)}</KeepWhole>
      </p>{" "}
      <p className="mt-1 text-base font-semibold">
        <KeepWhole>{`${w.stepName}: likely decided`}</KeepWhole>
      </p>{" "}
      <CaseLine of={w.of} />{" "}
      <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden="true" className="bg-hatch inline-block h-3 w-8 border-2 border-input text-input" />
        {w.basis === "premium" ? "The day USCIS must act by, unless it asks for evidence" : w.source === "posted" ? "A time for most cases, not a set day" : "An estimate, not a set day"}
      </p>{" "}
      <p className="mt-2">
        <OpenCase id={w.caseId} about={w.stepName} />
      </p>
    </DatedCard>
  );
}

function DayCard({ d, first, today }: { d: CalendarDay; first: boolean; today: string }) {
  const n = daysBetween(today, d.date);
  const when = n === 0 ? (d.due ? "Due today" : "Today") : `${d.due ? "Due in" : "In"} ${dayCount(n)}`;
  return (
    <DatedCard words={d.words} className={d.due ? "object object-todo" : first ? "object object-mine" : undefined}>
      <p className="font-mono text-sm font-bold text-muted-foreground">{when}</p>{" "}
      <p className="mt-1 font-heading text-2xl font-bold leading-tight">{longDate(d.date)}</p>{" "}
      <p className="mt-1 text-base font-semibold">
        <KeepWhole>{d.words}</KeepWhole>
      </p>{" "}
      <CaseLine of={d.of} />{" "}
      <p className="mt-2 flex flex-wrap gap-x-5">
        <OpenCase id={d.caseId} about={d.words} />{" "}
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
 * each naming its case when there's more than one. What's coming up first, estimates among it by date, each day with a link to add
 * it to the person's own calendar; then what already happened, year by year. The case manager's calendar of deadlines is
 * one link away.
 */
export function MyCalendar({
  cases,
  calendarRows = [],
  today,
  onShowAll,
}: {
  cases: readonly AccountCase[];
  /** The calendar page's own rows (api.calendar.getCalendarEvents), for the days no timeline step holds. */
  calendarRows?: readonly CalendarQueryRow[];
  today: string;
  onShowAll: () => void;
}): ReactNode {
  const { cases: shown, ahead, past } = useMemo(() => accountCalendar(cases, calendarRows, today), [cases, calendarRows, today]);
  const [read, setRead] = useState<Record<string, CaseWindow | null>>({});
  const onRead = useCallback((id: string, w: CaseWindow | null) => setRead((r) => ({ ...r, [id]: w })), []);
  const [allPast, setAllPast] = useState(false);
  const windows = shown
    .flatMap((c) => read[String(c.row._id)] ?? [])
    .sort((a, b) => a.to.localeCompare(b.to) || a.from.localeCompare(b.from));
  const nearest = windows.slice(0, ESTIMATES_SHOWN);
  const rest = windows.slice(ESTIMATES_SHOWN);
  // One heading a year: a heading a month stood over nearly every row, and each row already says its month and day.
  const byYear = new Map<string, CalendarDay[]>();
  for (const e of allPast ? past : past.slice(0, PAST_SHOWN)) byYear.set(e.date.slice(0, 4), [...(byYear.get(e.date.slice(0, 4)) || []), e]);
  // In date order, an estimate at the day it should be decided by, so a day already set is never under a later guess.
  const comingUp = [
    ...ahead.map((d) => ({ at: d.date, day: d, window: null })),
    ...nearest.map((w) => ({ at: w.to, day: null, window: w })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <div className="space-y-10">
      {shown.map((c) => (
        <EstimateOf key={String(c.row._id)} c={c} today={today} onRead={onRead} />
      ))}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <h1 className="font-heading text-3xl font-bold leading-tight sm:text-4xl">Your calendar</h1>{" "}
          <AddCaseButton />
        </div>{" "}
        <button type="button" onClick={onShowAll} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
          <CalendarBlankIcon className="size-5" weight="bold" aria-hidden="true" /> Every deadline on the calendar
        </button>
      </div>{" "}

      <section aria-labelledby="coming-up">
        <h2 id="coming-up" className="font-heading text-2xl font-bold">
          Coming up
        </h2>{" "}
        {ahead.length > 0 || windows.length > 0 ? (
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
            {comingUp.map(({ day, window: w }, i) =>
              day ? (
                <DayCard key={day.key} d={day} first={i === 0} today={today} />
              ) : (
                <EstimateCard key={w.caseId} w={w} first={i === 0} today={today} />
              ),
            )}
          </ul>
        ) : (
          <p className="mt-4 bg-tint p-5 text-base">
            <KeepWhole>
              {shown.length > 0 && shown.every((c) => c.visa)
                ? "Nothing dated ahead yet. Add the dates on your case's page, and each one still to come shows here."
                : "Nothing scheduled yet."}
            </KeepWhole>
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
                <EstimateCard key={w.caseId} w={w} first={false} today={today} />
              ))}
            </ul>
          </details>
        ) : null}
      </section>{" "}

      {past.length > 0 ? (
        <section aria-labelledby="already-happened">
          <h2 id="already-happened" className="font-heading text-2xl font-bold">
            Already happened
          </h2>{" "}
          <div className="mt-4 space-y-6">
            {[...byYear.entries()].map(([year, list]) => (
              <div key={year}>
                <h3 className="font-mono text-sm font-bold text-muted-foreground">{year}</h3>{" "}
                <ul className="mt-2 divide-y-2 divide-border border-y-2 border-border">
                  {list.map((e) => (
                    <li key={e.key} className="grid grid-cols-[3.5rem_1fr] items-center gap-x-4 py-3 sm:grid-cols-[3.5rem_7.5rem_1fr] [&>*]:min-w-0">
                      <BoldPicture name={dayPicture(e.words)} className="row-span-2 border-2 border-border p-0.5 sm:row-span-1" />{" "}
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
          {past.length > PAST_SHOWN && !allPast ? (
            <button type="button" onClick={() => setAllPast(true)} className="link mt-4 inline-flex min-h-11 items-center font-semibold">
              {`Show all ${past.length} dates`}
            </button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
