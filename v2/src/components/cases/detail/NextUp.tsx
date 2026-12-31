import type { ReactNode } from "react";
import { ArrowCircleRightIcon } from "@phosphor-icons/react/ssr";

import { URGENCY_FILL } from "@/components/cases/DeadlineCountdown";
import { keepWhole } from "@/components/ui/keep-whole";
import { getUrgencyLevel } from "@/lib/status/urgency";
import { cn } from "@/lib/utils";
import { lowerFirst } from "@convex/lib/format";
import { fmtISODate, windowUse } from "./case-detail-utils";
import type { Deadline, NextAction } from "./next-up-section.utils";
import { WindowGauge } from "./WindowGauge";

/**
 * A case's "Next up" box as drawn: what to do, and the deadline it runs to. The overview wraps the first part in its
 * button (`main`); the page's opening draws it as it stands.
 */
export function NextUp({
  action,
  deadline,
  petitionForm,
  main = (content) => <div className="next-up-main max-[359px]:flex-wrap">{content}</div>,
  trailing,
  children,
}: {
  action: NextAction;
  deadline: Deadline | null;
  petitionForm: string;
  main?: (content: ReactNode) => ReactNode;
  /** The arrow or caret at the end of the first part, when pressing it does something. */
  trailing?: ReactNode;
  /** What opens under the box. */
  children?: ReactNode;
}) {
  const use = deadline?.window ? windowUse(deadline.window.opens, deadline.date, deadline.daysUntil) : null;
  const late = deadline ? deadline.daysUntil < 0 : false;
  return (
    <section aria-label="Next up">
      <div className="next-up">
        {main(
          <>
            <span className="next-up-icon" aria-hidden="true">
              <ArrowCircleRightIcon className="size-6" />
            </span>{" "}
            <span className="min-w-0 flex-1 max-[359px]:basis-32">
              <span className="next-up-label block">Next up</span>{" "}
              <h2>{keepWhole(action.action.replace("I-140", petitionForm))}</h2>{" "}
              <p>{keepWhole(action.description)}</p>
            </span>{" "}
            {trailing}
          </>,
        )}
        {deadline?.window && use ? (
          <WindowGauge use={use} to={deadline.window.to} className="px-5 pb-4 sm:py-4 sm:pl-0" />
        ) : deadline ? (
          <div className="next-up-stat">
            {/* The same urgency colours as the case folders and the dashboard. */}
            <div className={cn("big inline-flex min-w-14 justify-center px-2 py-1", URGENCY_FILL[getUrgencyLevel(deadline.daysUntil)])}>
              {Math.abs(deadline.daysUntil)}
            </div>
            <div className="label">
              {late
                ? `${Math.abs(deadline.daysUntil) === 1 ? "day" : "days"} late: ${lowerFirst(deadline.label)}`
                : `${deadline.daysUntil === 1 ? "day" : "days"} until ${lowerFirst(deadline.label)}`}
            </div>
            <div className="date">{fmtISODate(deadline.date)}</div>
          </div>
        ) : null}
      </div>
      {deadline?.note ? <p className="border border-t-0 border-border bg-card px-5 py-3 text-base">{keepWhole(deadline.note)}</p> : null}
      {children}
    </section>
  );
}
