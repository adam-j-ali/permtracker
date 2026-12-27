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
import Link from "next/link";

import { type CalendarEvent as CalendarEventType, CALENDAR_STAGE_COLORS, WORK_VISA_STAGE_NAME } from "@/lib/calendar/types";
import { DEADLINE_TYPE_NOTES, splitEventTitle } from "@/lib/calendar/event-mapper";
import { formatCaseStatus } from "@convex/lib/notificationHelpers";
import { ProgressStatusBadge } from "@/components/status/progress-status-badge";
import { keepWhole } from "@/components/ui/keep-whole";
import { eventWhen } from "@/components/cases/case-card.utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { caseTitle } from "@convex/lib/caseLabel";

interface CalendarEventProps {
  event: CalendarEventType;
}

const isUrgent = (e: CalendarEventType) => e.urgency === "urgent" || e.urgency === "overdue";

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
        {event.positionTitle ? (
          <p className="break-words text-sm text-muted-foreground">
            {event.positionTitle}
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
        <span className="text-sm font-semibold">{event.title.split(":")[0]}</span>{" "}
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
  /** The employer the event names, drawn apart so the privacy mask blurs it alone. */
  employer?: string;
}

/** A link to the case, so a keyboard reaches it (the grid's own event box takes no focus). */
const EventPill = forwardRef<HTMLAnchorElement, EventPillProps>(({ href, color, urgent, title, employer, style, className, ...rest }, ref) => (
  <Link
    ref={ref}
    href={href}
    className={cn("calendar-event focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary", className)}
    style={{ ...style, ["--event-color" as string]: color }}
    {...rest}
  >
    {urgent ? (
      // The countdown chip's own urgent fill (URGENCY_FILL), black on it in both themes: red ink on the stage's wash
      // fell under 4.5:1 on hover.
      <span aria-hidden="true" className="shrink-0 bg-data-bad px-1 font-bold text-black">
        {urgent}
      </span>
    ) : null}{" "}
    <span className="event-title">
      <span className="event-line">{title}</span>{" "}
      {employer ? (
        <span className="event-line font-normal" data-private>
          {employer}
        </span>
      ) : null}
    </span>
  </Link>
));
EventPill.displayName = "EventPill";

/** The month's own: its grid is a table to a screen reader, whose rows may hold only cells. */
export function CalendarMonthEvent({ event }: CalendarEventProps) {
  return (
    <div role="cell">
      <CalendarEvent event={event} />
    </div>
  );
}

export function CalendarEvent({ event }: CalendarEventProps) {
  const { what, employer } = splitEventTitle(event);
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <EventPill
            href={event.href ?? `/cases/${event.caseId}`}
            color={CALENDAR_STAGE_COLORS[event.stage] ?? "var(--muted-foreground)"}
            urgent={isUrgent(event) ? urgentWords(event.daysUntil) : null}
            title={what}
            employer={employer}
            aria-label={`${event.title}, ${eventWhen(event)}`}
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
