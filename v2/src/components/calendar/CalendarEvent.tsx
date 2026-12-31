"use client";

/**
 * CalendarEvent
 *
 * A deadline on the calendar as a quiet pill: the stage's colour on its left
 * edge and in a faint wash, what's due over whose it is, how close it is in words on red when it's urgent
 * ("Late", "Today", "3 days": never the colour alone), and a case summary on
 * hover (the app's own Radix tooltip). A click opens the case.
 */

import { forwardRef } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { CheckIcon } from "@phosphor-icons/react/ssr";

import { type CalendarEvent as CalendarEventType, STAGE_COLORS, WORK_VISA_STAGE_NAME } from "@/lib/calendar/types";
import { isUrgent } from "@/lib/calendar/dayCounts";
import { TODO_TYPE } from "@convex/lib/todos";
import { DEADLINE_TYPE_NOTES, splitEventTitle } from "@/lib/calendar/event-mapper";
import { formatCaseStatus } from "@convex/lib/notificationHelpers";
import { ProgressStatusBadge } from "@/components/status/progress-status-badge";
import { CaseWho } from "@/components/cases/CaseWho";
import { keepWhole } from "@/components/ui/keep-whole";
import { eventWhen } from "@/components/cases/case-card.utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { caseTitle } from "@convex/lib/caseLabel";

interface CalendarEventProps {
  event: CalendarEventType;
}

/** How close an urgent deadline is, short enough for a pill in a month's square. */
export function urgentWords(daysUntil: number): string {
  if (daysUntil < 0) return "Late";
  if (daysUntil === 0) return "Today";
  return `${daysUntil} ${daysUntil === 1 ? "day" : "days"}`;
}

/** The hover summary: the case, its progress and stage, the deadline. */
function CaseSummary({ event }: { event: CalendarEventType }) {
  const note = DEADLINE_TYPE_NOTES[event.deadlineType];
  return (
    <div className="w-72">
      <div className="border-b border-border px-3 py-2">
        <p className="break-words font-heading text-sm font-bold" data-private>
          {event.ownName ?? caseTitle(event)}
        </p>{" "}
        {event.person || event.positionTitle ? (
          <p className="break-words text-sm text-muted-foreground">
            <CaseWho c={{ employerName: event.employerName, roadName: event.roadName, beneficiaryIdentifier: event.person, positionTitle: event.positionTitle }} />
          </p>
        ) : null}
      </div>
      {event.ownStep ? (
        <p className="px-3 py-2 text-sm">{keepWhole(event.ownStep)}</p>
      ) : (
      <dl className="space-y-1 px-3 py-2 text-sm">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Stage</dt>{" "}
          <dd className="font-semibold">
            {keepWhole(event.stage === "workVisa" ? WORK_VISA_STAGE_NAME : formatCaseStatus(event.stage, event.petitionForm))}
          </dd>
        </div>
        {event.progress ? (
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">Progress status</dt>{" "}
            <dd>
              <ProgressStatusBadge
                status={event.progress.progressStatus}
                waitingDaysLeft={event.progress.waitingDaysLeft}
                underAudit={event.progress.underAudit}
                className="border-transparent"
              />
            </dd>
          </div>
        ) : null}
      </dl>
      )}{" "}
      {/* Why the day falls where it does, for a kind that says (a work permit renewal's first day). */}
      {note ? (
        <p className="border-t border-border px-3 py-2 text-sm text-muted-foreground" data-testid="deadline-note">
          {keepWhole(note)}
        </p>
      ) : null}
      <div className="flex items-center justify-between gap-3 border-t border-border bg-muted px-3 py-2">
        <span className="text-sm font-semibold" data-private={event.deadlineType === TODO_TYPE ? true : undefined}>{event.deadlineType === TODO_TYPE ? splitEventTitle(event).what : event.title.split(":")[0]}</span>{" "}
        <span
          className={cn(
            "shrink-0 text-sm font-semibold tabular-nums",
            isUrgent(event) ? "text-destructive" : event.urgency === "soon" ? "text-data-warn-ink" : "text-foreground",
          )}
        >
          {eventWhen(event)}
        </span>
      </div>
    </div>
  );
}

interface EventPillProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
  /** The stage's colour, drawn on the pill's left edge and in its wash. */
  color: string;
  /** How close it is, in words, when it's urgent; null otherwise. The link's own label says it to a screen reader. */
  urgent: string | null;
  /** What's due ("PWD expires"). */
  title: string;
  /** It's the person's own words (a to-do), which the privacy mask blurs. */
  ownWords?: boolean;
  /** Whose it is: the person, then the employer where the grid has room for both, so a narrow square still tells two
   *  cases at one employer apart. The privacy mask blurs them alone. */
  person?: string;
  employer?: string;
  /** A recorded day that's past: a tick and a lighter wash, so what's still open stands out. */
  done?: boolean;
}

/** A link to the case, so a keyboard reaches it (the grid's own event box takes no focus). */
const EventPill = forwardRef<HTMLAnchorElement, EventPillProps>(({ href, color, urgent, title, ownWords, person, employer, done, style, className, ...rest }, ref) => (
  <IntentLink
    ref={ref}
    href={href}
    className={cn("calendar-event focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary", className)}
    style={{ ...style, ["--event-color" as string]: color }}
    data-done={done || undefined}
    {...rest}
  >
    <span className="event-title">
      <span className="event-line">
        {done ? <CheckIcon aria-hidden="true" weight="bold" className="mr-1 inline-block size-3.5 align-[-2px] text-muted-foreground" /> : null}
        {ownWords ? <span data-private>{title}</span> : title}
      </span>{" "}
      {urgent || person || employer ? (
        <span className="event-line event-whose font-normal">
          {urgent ? (
            // The countdown chip's own urgent fill (URGENCY_FILL), black on it in both themes: red ink on the stage's wash
            // fell under 4.5:1 on hover. On the second line, so what's due keeps the whole first one.
            <span aria-hidden="true" className="mr-1.5 whitespace-nowrap bg-data-bad px-1 font-bold text-black">
              {urgent}
            </span>
          ) : null}{" "}
          {person || employer ? (
            <span data-private>
              {person}
              {employer ? <span className={person ? "event-employer" : undefined}>{person ? `, ${employer}` : employer}</span> : null}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  </IntentLink>
));
EventPill.displayName = "EventPill";

/** The month's own: its grid is a table to a screen reader, whose rows may hold only cells. */
export function CalendarMonthEvent({ event }: CalendarEventProps) {
  return (
    <div role="cell" className="@container">
      <CalendarEvent event={event} />
    </div>
  );
}

export function CalendarEvent({ event }: CalendarEventProps) {
  const { what, employer } = splitEventTitle(event);
  const whose = [event.person, employer].filter(Boolean).join(", ");
  const urgent = isUrgent(event) ? urgentWords(event.daysUntil) : null;
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <EventPill
            href={event.href ?? `/cases/${event.caseId}`}
            color={STAGE_COLORS[event.stage] ?? "var(--muted-foreground)"}
            urgent={urgent}
            title={what}
            ownWords={event.deadlineType === TODO_TYPE}
            person={event.person}
            employer={employer}
            done={event.urgency === "done"}
            // In the order the pill prints it, so a voice command that reads the pill aloud finds it.
            aria-label={`${[what, urgent].filter(Boolean).join(", ")}${whose ? `: ${whose}` : ""}, ${eventWhen(event)}`}
            // The grid's own click handler would also select the event; the link alone opens the case.
            onClick={(e) => e.stopPropagation()}
          />
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={8} collisionPadding={10} className="overflow-hidden bg-card p-0 text-foreground shadow-hard">
          <CaseSummary event={event} />
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
