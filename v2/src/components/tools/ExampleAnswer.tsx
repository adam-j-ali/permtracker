import { BellRingingIcon } from "@phosphor-icons/react/ssr";

import { WindowBar } from "@/components/data/WindowBar";
import { ToneBadge } from "@/components/ui/badge";
import type { MonthEnd } from "@/lib/caseEstimateInputs";
import { formatInt } from "@/lib/format";
import { CARD_TITLE } from "@/lib/pageTitle";
import { lastDayOf, longDate, shortDate } from "@convex/lib/months";

/** What a case number brings, drawn as the answer itself for a case filed at the end of `month`: today's own queue and
 *  the same estimate a real lookup gives (monthEndDate). */
export function ExampleAnswer({ month, end, today, className }: { month: string; end: Extract<MonthEnd, { kind: "estimate" }>; today: string; className?: string }) {
  const filed = lastDayOf(month);
  return (
    <section aria-labelledby="example-answer" className={className}>
      <div className="border-2 border-border bg-card p-5 shadow-hard sm:p-6">
        <h2 id="example-answer" className={CARD_TITLE}>
          What your number shows you
        </h2>{" "}
        <p className="mt-1 text-base text-soft">{`An example: a case filed ${longDate(filed) ?? filed}, as it stands today.`}</p>{" "}
        <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-3 [&>*]:min-w-0">
          <div>
            <dt className="text-sm text-soft">Its status</dt>{" "}
            <dd className="mt-1">
              <ToneBadge tone="warn">In line at DOL</ToneBadge>
            </dd>
          </div>{" "}
          <div>
            <dt className="text-sm text-soft">Ahead of it</dt>{" "}
            <dd className="font-heading text-2xl font-bold tabular-nums">{`${formatInt(end.casesThrough)} cases`}</dd>
          </div>{" "}
          <div>
            <dt className="text-sm text-soft">Likely decided</dt>{" "}
            <dd className="font-heading text-2xl font-bold tabular-nums">{shortDate(end.date) ?? end.date}</dd>
          </div>
        </dl>{" "}
        <WindowBar className="mt-5" today={today} w={{ step: "perm", started: filed, from: end.early, to: end.late, likely: end.date }} />{" "}
        <p className="mt-4 flex items-center gap-2 text-base">
          <BellRingingIcon aria-hidden="true" weight="bold" className="size-5 shrink-0 text-primary-text" />{" "}
          <span>And an email the day DOL changes it.</span>
        </p>
      </div>
    </section>
  );
}
