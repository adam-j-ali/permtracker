/**
 * Where the National Visa Center is this week, in its own words: the day USCIS sent the cases it's creating now, and
 * the day the documents it's reviewing now were sent, each with how far behind that is. From State's weekly NVC
 * Timeframes page (perm_docs['nvc_timeframes'], scripts/ingest_nvc_timeframes.py, the reader the planner and /today
 * use). Nothing at all when no reading has been stored: a page this sits on answers its own question without it.
 */
import { doc } from "@/lib/db/publicData";
import type { NvcReading } from "@/lib/db/planFigures";
import { formatInt } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";

export async function NvcNow({ className }: { className?: string }) {
  const stored = await doc<{ readings?: NvcReading[] }>("nvc_timeframes").catch(softFail("NvcNow.doc", null));
  const r = stored?.readings?.[0];
  if (!r) return null;
  const rows = [
    { label: "Creating cases USCIS sent on", day: r.createdThrough, lag: r.creationLagDays },
    { label: "Reviewing documents sent on", day: r.reviewedThrough, lag: r.reviewLagDays },
  ];
  return (
    <section aria-labelledby="nvc-now-h" className={cn("object p-5 sm:p-6", className)}>
      <h2 id="nvc-now-h" className="font-heading text-2xl font-bold">
        Where the National Visa Center is this week
      </h2>{" "}
      <dl className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2">
        {rows.map((x) => (
          <div key={x.label} className="border-2 border-border bg-card p-4">
            <dt className="text-base text-soft">{x.label}</dt>{" "}
            <dd className="mt-1 font-heading text-2xl font-bold tabular-nums">{longDate(x.day) ?? x.day}</dd>{" "}
            {Number.isFinite(x.lag) ? (
              <dd className="mt-1 text-sm text-muted-foreground">{`${formatInt(x.lag)} days behind`}</dd>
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
