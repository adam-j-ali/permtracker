import { TODO_TYPE } from "@convex/lib/todos";
import { joinedByKey } from "@/lib/cases/deadlineRows";
import { splitEventTitle } from "./event-mapper";
import { RECORDED_EVENT_TYPES, type CalendarEvent } from "./types";

/**
 * A case's deadlines on one day as one event, as the dashboard counts them (oneRowADay), for the calendar's count, its
 * line and its lists. The month's squares keep each. A recorded day (an ad run, a form filed) isn't a deadline, so it
 * stays its own row.
 */
export function oneEventADay(events: readonly CalendarEvent[]): CalendarEvent[] {
  return joinedByKey(
    events,
    // A to-do is the person's own and keeps its row: it's never read together with a legal deadline.
    (e) => (RECORDED_EVENT_TYPES.has(e.deadlineType) || e.deadlineType === TODO_TYPE ? null : `${e.caseId}|${e.start.getTime()}`),
    (e) => splitEventTitle(e).what,
    (e, what) => {
      const { employer } = splitEventTitle(e);
      return { ...e, title: employer ? `${what}: ${employer}` : what };
    },
  );
}
