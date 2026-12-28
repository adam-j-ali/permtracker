"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";

import { CaseWho } from "@/components/cases/CaseWho";
import { DeadlineCountdown } from "@/components/cases/DeadlineCountdown";
import { Button } from "@/components/ui/button";
import { NavLink } from "@/components/ui/nav-link";
import { keepWhole } from "@/components/ui/keep-whole";
import { splitEventTitle } from "@/lib/calendar/event-mapper";
import type { CalendarEvent } from "@/lib/calendar/types";
import { boardLine } from "@/lib/cases/deadlineRows";
import { TODO_TYPE } from "@convex/lib/todos";
import { SECTION_TITLE } from "@/lib/pageTitle";

const SHOWN = 3;

/**
 * What's late and what's due next, above the month: the dashboard's own line, then the late ones and the soonest, three
 * in all, each a link to its case with its person. A month opens on its own squares, so a deadline missed in July or due
 * next month showed nowhere. More than three late ones open under one button. A phone's list already starts with these.
 */
export function NextDue({ deadlines }: { deadlines: readonly CalendarEvent[] }) {
  const [allLate, setAllLate] = useState(false);
  const sorted = useMemo(() => [...deadlines].sort((a, b) => a.start.getTime() - b.start.getTime()), [deadlines]);
  const line = boardLine(deadlines.map((e) => ({ daysUntil: e.daysUntil, todo: e.deadlineType === TODO_TYPE })));
  if (line === null) return null;
  const late = sorted.filter((e) => e.daysUntil < 0).length;
  const shown = sorted.slice(0, allLate ? Math.max(SHOWN, late) : SHOWN);
  return (
    <section aria-labelledby="next-due-title" className="mb-6 hidden md:block">
      <h2 id="next-due-title" className={SECTION_TITLE}>
        {line}
      </h2>{" "}
      <ul className="mt-4 grid grid-cols-3 gap-4 [&>*]:min-w-0">
        {shown.map((e) => {
          const { what, employer } = splitEventTitle(e);
          const who = { employerName: employer, beneficiaryIdentifier: e.person, positionTitle: e.positionTitle };
          return (
            <li key={e.id}>
              <NavLink
                href={e.href ?? `/cases/${e.caseId}`}
                showLoading={false}
                className="flex h-full flex-col gap-3 border-2 border-border bg-card p-4 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <DeadlineCountdown deadline={format(e.start, "yyyy-MM-dd")} label={what} ownWords={e.deadlineType === TODO_TYPE} />{" "}
                {employer || e.positionTitle ? (
                  <span className="mt-auto block min-w-0 border-t border-border pt-2 text-sm">
                    {employer ? (
                      <span className="block truncate font-semibold" data-private>
                        {keepWhole(employer)}
                      </span>
                    ) : null}{" "}
                    <span className="block truncate text-soft">
                      <CaseWho c={who} />
                    </span>
                  </span>
                ) : null}
              </NavLink>
            </li>
          );
        })}
      </ul>
      {late > SHOWN ? (
        <Button variant="outline" className="mt-4 min-h-11" aria-expanded={allLate} onClick={() => setAllLate((v) => !v)}>
          {allLate ? "Show fewer" : `Show all ${late.toLocaleString("en-US")} late`}
        </Button>
      ) : null}
    </section>
  );
}
