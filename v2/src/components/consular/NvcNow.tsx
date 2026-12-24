/**
 * Where the National Visa Center is this week, in its own words: the day USCIS sent the cases it's creating now, the
 * day the documents it's reviewing now were sent, and the day of the questions it's answering now, each with how far
 * behind that is and how that has moved. From State's weekly NVC Timeframes page (perm_docs['nvc_timeframes'],
 * scripts/ingest_nvc_timeframes.py, the reader the planner and /today use). Nothing at all when no reading has been
 * stored: a page this sits on answers its own question without it.
 */
import { ChatCircleTextIcon, FilesIcon, FolderPlusIcon } from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";

import { Spark } from "@/components/data/FigureVisual";
import { doc } from "@/lib/db/publicData";
import type { NvcReading } from "@/lib/db/planFigures";
import { formatDays } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";

/** The weeks a card's line goes back over: about three months. */
const WEEKS = 12;

const LINES: { icon: Icon; label: string; day: (r: NvcReading) => string | undefined; lag: (r: NvcReading) => number | undefined }[] = [
  { icon: FolderPlusIcon, label: "Creating cases USCIS sent on", day: (r) => r.createdThrough, lag: (r) => r.creationLagDays },
  { icon: FilesIcon, label: "Reviewing documents sent on", day: (r) => r.reviewedThrough, lag: (r) => r.reviewLagDays },
  { icon: ChatCircleTextIcon, label: "Answering questions sent on", day: (r) => r.inquiriesThrough, lag: (r) => r.inquiryLagDays },
];

export async function NvcNow({ className }: { className?: string }) {
  const stored = await doc<{ readings?: NvcReading[] }>("nvc_timeframes").catch(softFail("NvcNow.doc", null));
  const readings = stored?.readings ?? [];
  const r = readings[0];
  if (!r) return null;
  const rows = LINES.flatMap((x) => {
    const day = x.day(r);
    if (!day) return [];
    const weeks = readings.slice(0, WEEKS).flatMap((w) => {
      const lag = x.lag(w);
      return lag !== undefined && Number.isFinite(lag) ? [{ asOf: w.asOf, lag }] : [];
    });
    return [{ icon: x.icon, label: x.label, day, lag: x.lag(r), weeks: weeks.reverse() }];
  });
  return (
    <section aria-labelledby="nvc-now-h" className={cn("object p-5 sm:p-6", className)}>
      <h2 id="nvc-now-h" className="font-heading text-2xl font-bold">
        Where the National Visa Center is this week
      </h2>{" "}
      <dl className={cn("mt-4 grid grid-cols-1 gap-3 [&>*]:min-w-0", rows.length > 2 ? "md:grid-cols-3" : "sm:grid-cols-2")}>
        {rows.map((x) => (
          <div key={x.label} className="border-2 border-border bg-card p-4">
            <dt className="flex items-center gap-2.5 text-base text-soft">
              <x.icon weight="fill" aria-hidden="true" className="size-6 shrink-0 text-foreground" /> {x.label}
            </dt>{" "}
            <dd className="mt-1 font-heading text-2xl font-bold tabular-nums">{longDate(x.day) ?? x.day}</dd>{" "}
            {x.lag !== undefined && Number.isFinite(x.lag) ? (
              <dd className="mt-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 text-base">
                <span className="tabular-nums">{`${formatDays(x.lag)} behind`}</span>{" "}
                <Spark
                  values={x.weeks.map((w) => w.lag)}
                  label={`Days behind, week by week: ${x.label.toLowerCase()}`}
                  tips={x.weeks.map((w) => `${longDate(w.asOf) ?? w.asOf}\n${formatDays(w.lag)} behind`)}
                />
              </dd>
            ) : null}
          </div>
        ))}
      </dl>{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        {`From the State Department's NVC Timeframes page, as of ${longDate(r.asOf) ?? r.asOf}. A new case is created about that long after USCIS sends the approved petition, and documents wait about that long for review.`}
      </p>
    </section>
  );
}
