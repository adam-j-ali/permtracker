import { useMemo } from "react";
import { format } from "date-fns";

import { DeadlineCountdown } from "@/components/cases/DeadlineCountdown";
import { NavLink } from "@/components/ui/nav-link";
import { keepWhole } from "@/components/ui/keep-whole";
import { splitEventTitle } from "@/lib/calendar/event-mapper";
import { RECORDED_EVENT_TYPES, type CalendarEvent } from "@/lib/calendar/types";

const SHOWN = 3;

/**
 * The deadlines to look at first, above a computer's month: the late ones, then the soonest, three in all, each a link
 * to its case. A month opened on its squares said nothing about what's due in the next one. A phone's list already
 * starts with these.
 */
export function NextDue({ events }: { events: readonly CalendarEvent[] }) {
  const next = useMemo(() => {
    // Two limits a case meets on one day (its wage expires, so its filing window closes) take one place here.
    const taken = new Set<string>();
    return events
      .filter((e) => !RECORDED_EVENT_TYPES.has(e.deadlineType) && e.urgency !== "done")
      .sort((a, b) => a.start.getTime() - b.start.getTime())
      .filter((e) => {
        const key = `${e.caseId}:${e.start.getTime()}`;
        return taken.has(key) ? false : taken.add(key);
      })
      .slice(0, SHOWN);
  }, [events]);
  if (next.length === 0) return null;
  return (
    <section aria-label="Due next" className="mb-4 hidden md:block">
      <ul className="grid grid-cols-3 gap-4 [&>*]:min-w-0">
        {next.map((e) => {
          const { what, employer } = splitEventTitle(e);
          return (
            <li key={e.id}>
              <NavLink href={e.href ?? `/cases/${e.caseId}`} showLoading={false} className="flex h-full items-center bg-tint p-3 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                <div className="w-full min-w-0">
                  <DeadlineCountdown deadline={format(e.start, "yyyy-MM-dd")} label={what} />{" "}
                  {employer ? (
                    <span className="mt-2 block truncate text-sm text-soft" data-private>
                      {keepWhole(employer)}
                    </span>
                  ) : null}
                </div>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
