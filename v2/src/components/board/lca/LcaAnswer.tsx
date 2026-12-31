import { CheckIcon, FileTextIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole } from "@/components/ui/keep-whole";
import type { LcaWait } from "@/lib/lcaBoard";
import { addBusinessDays } from "@/lib/perm";
import { cn } from "@/lib/utils";
import { longDate, monthDay, weekdayName } from "@convex/lib/months";

/** Past this many working days the strip's days are too narrow to read on a phone. */
const DAYS_DRAWN = 9;

/**
 * The H-1B LCA page's answer: how long the LCAs DOL certified on its newest morning had waited, and that many working
 * days counted out from one filed today (addBusinessDays, DOL's calendar), as a strip of days.
 */
export function LcaAnswer({ wait, today }: { wait: LcaWait; today: string }) {
  const n = wait.workdays;
  const done = addBusinessDays(today, n);
  const days = n > 0 && n <= DAYS_DRAWN ? [today, ...Array.from({ length: n }, (_, i) => addBusinessDays(today, i + 1))] : [];
  return (
    <div className="object max-w-xl p-5 sm:p-6">
      <p className="font-mono text-4xl font-bold leading-none tabular-nums sm:text-5xl">{`${n} working ${n === 1 ? "day" : "days"}`}</p>{" "}
      <p className="mt-2 text-base font-semibold">
        <KeepWhole>{`from filing an H-1B LCA to DOL certifying it, for those certified ${monthDay(wait.date) ?? wait.date}`}</KeepWhole>
      </p>{" "}
      {days.length > 0 ? (
        <div role="img" aria-label={`Filed today, certified about ${longDate(done) ?? done}`}>
          <ol aria-hidden="true" className="mt-5 grid auto-cols-fr grid-flow-col gap-1">
            {days.map((d, i) => {
              const last = i === days.length - 1;
              return (
                <li
                  key={d}
                  className={cn(
                    "flex min-w-0 flex-col items-center border-2 py-1.5 text-sm font-semibold leading-tight",
                    i === 0 ? "border-foreground bg-primary text-primary-foreground" : last ? "border-foreground bg-soft-good" : "border-border bg-background",
                  )}
                >
                  <span>{(weekdayName(d) ?? "").slice(0, 3)}</span>{" "}
                  <span className="font-mono text-base font-bold tabular-nums">{Number(d.slice(8))}</span>{" "}
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}{" "}
      <p className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-base">
        <span className="inline-flex items-center gap-1.5">
          <FileTextIcon aria-hidden="true" weight="bold" className="size-5" /> Filed today
        </span>{" "}
        <span className="inline-flex items-center gap-1.5 font-bold">
          <CheckIcon aria-hidden="true" weight="bold" className="size-5 text-primary-text" /> {`Certified about ${longDate(done) ?? done}`}
        </span>
      </p>
    </div>
  );
}
