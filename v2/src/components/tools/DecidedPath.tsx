import { KeepWhole } from "@/components/ui/keep-whole";
import { prettyStatus } from "@/components/queue/stages";
import { shortDate } from "@convex/lib/months";
import { formatDays } from "@/lib/format";
import { statusVerdict } from "@/lib/statusTone";
import { daysBetween } from "@/lib/time";
import { cn } from "@/lib/utils";

import { DIRECTION_FILL } from "./Insight";

/** A finished case's two days and the days between them. `own`: DOL's own day, else the day our check first saw it. */
export interface DecidedSpan {
  filed: string;
  ended: string;
  days: number;
  own: boolean;
}

/** The span a finished case's bar draws, or null when a day is missing or the two are out of order: then the days stay in words. */
export function decidedSpan(filed: string | null | undefined, own: string | null | undefined, seen: string | null | undefined): DecidedSpan | null {
  const from = filed?.slice(0, 10);
  const to = (own ?? seen)?.slice(0, 10);
  if (!from || !to || to < from) return null;
  return { filed: from, ended: to, days: daysBetween(from, to), own: Boolean(own) };
}

/**
 * A finished case as one bar: filed at one end, its last status at the other, filled in that status's colour with the
 * days it took written on it. A day our check saw, rather than DOL's own, reads "by".
 */
export function DecidedPath({ span, status, word, className }: { span: DecidedSpan; status: string; /** DOL's word for the end, where a file prints its own. */ word?: string; className?: string }) {
  const day = (d: string) => shortDate(d) ?? d;
  return (
    <dl data-picture="decided-path" className={cn("grid max-w-3xl grid-cols-2 gap-x-4 gap-y-2", className)}>
      <div>
        <dt className="text-sm text-soft">Filed</dt>{" "}
        <dd className="font-heading text-lg font-bold leading-tight tabular-nums sm:text-2xl">{day(span.filed)}</dd>
      </div>{" "}
      <div className="text-right">
        <dt className="text-sm text-soft">
          <KeepWhole>{`${word ?? prettyStatus(status)}${span.own ? "" : ", by"}`}</KeepWhole>
        </dt>{" "}
        <dd className="font-heading text-lg font-bold leading-tight tabular-nums sm:text-2xl">{day(span.ended)}</dd>
      </div>{" "}
      <div className={cn("col-span-2 flex min-h-11 items-center justify-center border-2 border-black px-3 dark:border-white/70", DIRECTION_FILL[statusVerdict(status).direction])}>
        <dt className="sr-only">From filing to that day</dt>{" "}
        <dd className="font-heading text-lg font-bold tabular-nums">{span.days === 0 ? "The same day" : formatDays(span.days)}</dd>
      </div>
    </dl>
  );
}
