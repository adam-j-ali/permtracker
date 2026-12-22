import { Fragment } from "react";

import { IntentLink } from "@/components/ui/intent-link";
import { CASE_ROW_LINK } from "@/components/entities/caseRows";
import type { EmployerWeek as Week } from "@/lib/db/employerWeek";
import { filedLabel, rowsShown } from "@/lib/employerCaseMoves";
import { formatInt } from "@/lib/format";
import { keepWhole } from "@/components/ui/keep-whole";
import { monthDay } from "@convex/lib/months";
import { cn } from "@/lib/utils";

/** Case numbers printed before the rest become a count. */
const CASES_SHOWN = 12;

/**
 * The employer's cases that changed status in the week, grouped by day and kind of change, in the "every case" email's
 * own sentences. The heading names its days, so a page nobody's case has moved on since still says something true.
 * Nothing is drawn for a week with no change.
 */
export function EmployerWeek({ week, name, className }: { week: Week | null; name: string; className?: string }) {
  if (!week || week.groups.length === 0) return null;
  const shown = rowsShown(week.groups, CASES_SHOWN);
  return (
    <section aria-labelledby="week" className={cn("border-2 border-border bg-card p-5 shadow-hard sm:p-6", className)}>
      <h3 id="week" className="font-heading text-xl font-bold">
        {`Cases that changed, ${monthDay(week.from)} to ${monthDay(week.to)}`}
      </h3>{" "}
      <p className="mt-1 text-sm text-muted-foreground">{`${name}: every status change DOL recorded on its PERM cases.`}</p>{" "}
      <ol className="mt-4 divide-y divide-border/60">
        {week.groups.map((g, i) => (
          <Fragment key={g.key}>
            {" "}
            <li className="py-3">
              <span className="text-sm font-semibold tabular-nums text-muted-foreground">{monthDay(g.worked)}</span>{" "}
              <p className="text-base font-bold">{keepWhole(`${g.sentence}.`)}</p>{" "}
              {shown[i]! > 0 ? (
                <ul className="mt-1">
                  {g.cases.slice(0, shown[i]).map((c) => (
                    <Fragment key={c.caseNumber}>
                      {" "}
                      <li className="flex flex-wrap items-center gap-x-3 text-sm">
                        <IntentLink href={`/perm-case-status?case=${encodeURIComponent(c.caseNumber)}`} className={cn(CASE_ROW_LINK, "whitespace-nowrap sm:min-h-6")}>
                          {c.caseNumber}
                        </IntentLink>{" "}
                        <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
                          {keepWhole([c.jobTitle ?? "", filedLabel(c.filed)].filter(Boolean).join(", "))}
                        </span>
                      </li>
                    </Fragment>
                  ))}
                </ul>
              ) : null}{" "}
              {g.n > shown[i]! && shown[i]! > 0 ? <p className="text-sm text-muted-foreground">{`and ${formatInt(g.n - shown[i]!)} more`}</p> : null}
            </li>
          </Fragment>
        ))}
      </ol>
    </section>
  );
}
