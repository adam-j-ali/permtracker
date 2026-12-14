"use client";

import type { ReactNode } from "react";
import { CalendarBlankIcon, CalendarPlusIcon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { useRoadWindow } from "@/components/cases/useRoadWindow";
import { caseRoadView, roadWindowWords } from "@/lib/caseRoadView";
import { longDate, shortDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";
import { myTimeline, type MyTimeline as MyTimelineData, type TimelineEvent } from "@/lib/myCase/timeline";
import { dayCount } from "@/lib/myCase/roadGlance";
import { roadDeadlines } from "@/lib/greenCard/doNow";

/** A Google Calendar link that opens a new all-day event for one appointment; nothing is sent until the person saves. */
export function googleCalendarHref(e: Pick<TimelineEvent, "label" | "step" | "date">): string {
  const day = e.date.replaceAll("-", "");
  const next = new Date(Date.parse(`${e.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10).replaceAll("-", "");
  const q = new URLSearchParams({ action: "TEMPLATE", text: `${e.step}: ${e.label}`, dates: `${day}/${next}`, details: "From your green card road on PERM Tracker." });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/**
 * An event in a few words: "PERM: certified". A label that already names its form ("I-129 filed", "LCA certified")
 * stands alone, and a form's or an agency's capitals ("DS-260 sent", "NVC case created") are never lowered.
 */
function eventWords(e: Pick<TimelineEvent, "label" | "step">): string {
  const form = e.step.split(" ")[0] ?? "";
  if (form && e.label.startsWith(form)) return e.label;
  const label = /^[A-Z][a-z]/.test(e.label) ? e.label.charAt(0).toLowerCase() + e.label.slice(1) : e.label;
  return `${e.step}: ${label}`;
}

/**
 * The waiting side's calendar: the person's own appointments and milestones. What's coming up first, large, each with a
 * link to add it to their own calendar; then what already happened, month by month. The case manager's calendar of
 * deadlines is one link away.
 */
export function MyCalendar({
  caseData,
  today,
  onShowAll,
  timeline,
}: {
  caseData: Record<string, unknown>;
  today: string;
  onShowAll: () => void;
  /** Another road's own timeline (the person's H-1B, ownVisaTimeline); the green card road's when left out. */
  timeline?: MyTimelineData;
}): ReactNode {
  const { events } = timeline ?? myTimeline(caseData, today);
  // When the step the road is on is likely decided: the case page's own estimate, the timeline's hatched window.
  const window = useRoadWindow(caseData, !timeline);
  const windowStep = window ? (caseRoadView(caseData as never).find((s) => s.id === window.step)?.name ?? null) : null;
  const likely = window && windowStep && window.to >= today ? { ...window, stepName: windowStep } : null;
  const ahead = events.filter((e) => e.ahead);
  // The green card road's deadlines (an RFE's answer, the I-140's filing, a denied PERM's review), the home's "To do
  // now" rule: the dates that matter most come first.
  const due = timeline ? [] : roadDeadlines(caseData, today);
  const past = events.filter((e) => !e.ahead).reverse();
  // One heading a year: a heading a month stood over nearly every row, and each row already says its month and day.
  const byYear = new Map<string, TimelineEvent[]>();
  for (const e of past) byYear.set(e.date.slice(0, 4), [...(byYear.get(e.date.slice(0, 4)) || []), e]);
  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold leading-tight sm:text-4xl">Your calendar</h1>{" "}
          <p className="mt-1 text-base text-muted-foreground">Your appointments and milestones, by date.</p>
        </div>{" "}
        <button type="button" onClick={onShowAll} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
          <CalendarBlankIcon className="size-5" weight="bold" aria-hidden="true" /> Every deadline on the calendar
        </button>
      </div>{" "}

      <section aria-labelledby="coming-up">
        <h2 id="coming-up" className="font-heading text-2xl font-bold">
          Coming up
        </h2>{" "}
        {ahead.length > 0 || due.length > 0 || likely ? (
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
            {likely ? (
              // An estimate, said as one: a window, hatched like the timeline's, never a day on the calendar.
              <li className={due.length === 0 ? "object object-mine p-5" : "bg-tint p-5"} data-likely-window>
                <p className="font-mono text-sm font-bold text-muted-foreground">{likely.source === "posted" ? "USCIS's posted time" : "Our estimate"}</p>{" "}
                <p className="mt-1 font-heading text-2xl font-bold leading-tight">
                  <KeepWhole>{roadWindowWords(likely, (d) => shortDate(d) ?? d)}</KeepWhole>
                </p>{" "}
                <p className="mt-1 text-base font-semibold">
                  <KeepWhole>{`${likely.stepName}: likely decided`}</KeepWhole>
                </p>{" "}
                <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                  <span aria-hidden="true" className="bg-hatch inline-block h-3 w-8 border-2 border-input text-input" />
                  {likely.source === "posted" ? "USCIS's posted time for a decision, not a set day" : "An estimate, not a set day"}
                </p>
              </li>
            ) : null}
            {due.map((d) => (
              <li key={`${d.what}-${d.due}`} className="object object-todo p-5">
                <p className="font-mono text-sm font-bold text-muted-foreground">{`Due in ${dayCount(daysBetween(today, d.due))}`}</p>{" "}
                <p className="mt-1 font-heading text-2xl font-bold leading-tight">{longDate(d.due)}</p>{" "}
                <p className="mt-1 text-base font-semibold">
                  <KeepWhole>{d.what}</KeepWhole>
                </p>{" "}
                <a
                  href={googleCalendarHref({ label: d.what, step: "Due", date: d.due })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold"
                >
                  <CalendarPlusIcon className="size-4" weight="bold" aria-hidden="true" /> Add to Google Calendar
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
            {ahead.map((e, i) => (
              <li key={`${e.step}-${e.label}-${e.date}`} className={i === 0 && due.length === 0 && !likely ? "object object-mine p-5" : "bg-tint p-5"}>
                <p className="font-mono text-sm font-bold text-muted-foreground">{`In ${dayCount(daysBetween(today, e.date))}`}</p>{" "}
                <p className="mt-1 font-heading text-2xl font-bold leading-tight">{longDate(e.date)}</p>{" "}
                <p className="mt-1 text-base font-semibold">
                  <KeepWhole>{eventWords(e)}</KeepWhole>
                </p>{" "}
                <a href={googleCalendarHref(e)} target="_blank" rel="noopener noreferrer" className="link mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold">
                  <CalendarPlusIcon className="size-4" weight="bold" aria-hidden="true" /> Add to Google Calendar
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        ) : null}{" "}
        {ahead.length > 0 || due.length > 0 ? null : (
          <p className="mt-4 bg-tint p-5 text-base">
            <KeepWhole>
              {timeline
                ? "Nothing dated ahead yet. Add your H-1B's dates on its page, and each one still to come shows here."
                : "Nothing scheduled yet. When USCIS sets your fingerprints or interview, or the consulate sets your interview, add the " +
                  "day on your case page and it shows here."}
            </KeepWhole>
          </p>
        )}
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
                    <li key={`${e.step}-${e.label}-${e.date}`} className="grid grid-cols-[7rem_1fr] items-baseline gap-4 py-3 [&>*]:min-w-0">
                      <span className="font-mono text-sm font-bold">{longDate(e.date)?.replace(/, \d{4}$/, "")}</span>{" "}
                      <span className="font-semibold">
                        <KeepWhole>{eventWords(e)}</KeepWhole>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
