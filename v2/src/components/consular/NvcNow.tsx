/**
 * Where the National Visa Center is this week, in its own words: the day USCIS sent the cases it's creating now, the
 * day the documents it's reviewing now were sent, and the day of the questions it's answering now. Each card says how
 * far behind that is, whether it's getting faster or slower than a month ago, and draws the weeks. From State's weekly
 * NVC Timeframes page (perm_docs['nvc_timeframes'], scripts/ingest_nvc_timeframes.py, the reader the planner and /today
 * use). Nothing at all when no reading has been stored: a page this sits on answers its own question without it.
 */
import { PhonePart } from "@/components/ui/phone-part";
import { IntentLink } from "@/components/ui/intent-link";
import { ChatCircleTextIcon, FilesIcon, FolderPlusIcon } from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";

import { ChartTips } from "@/components/data/ChartTips";
import { TrendChip, type FigureTrend } from "@/components/data/FigureRow";
import { getNvcReadings } from "@/lib/db/nvcTimes";
import { formatDays } from "@/lib/format";
import { nvcDirection } from "@/lib/nvcDirection";
import { NVC_TIMES_PATH, NVC_WEEKS_ID, nvcStepsIn, nvcWeeks, type NvcStepKey, type NvcWeek } from "@/lib/nvcTimes";
import { softFail } from "@/lib/softRead";
import { cn } from "@/lib/utils";
import { longDate, monthDay } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** The weeks a card draws: about three months. */
const WEEKS = 12;

const ICON: Record<NvcStepKey, Icon> = { cases: FolderPlusIcon, documents: FilesIcon, questions: ChatCircleTextIcon };

/** The icon's ground and the bars, by which way the wait is going: the chip's own colours. */
const LOOK: Record<FigureTrend["tone"], { tile: string; now: string; before: string }> = {
  good: { tile: "bg-soft-good", now: "bg-data-good", before: "bg-data-good/40" },
  bad: { tile: "bg-soft-bad", now: "bg-data-bad", before: "bg-data-bad/40" },
  info: { tile: "bg-soft-info", now: "bg-data-info", before: "bg-data-info/40" },
  neutral: { tile: "bg-soft-info", now: "bg-data-info", before: "bg-data-info/40" },
};

/** `own` on NVC's own page, where the weeks are drawn in full further down; everywhere else the box leads there. */
export async function NvcNow({ className, own = false, foldOnPhone = false }: { className?: string; own?: boolean; foldOnPhone?: boolean }) {
  const readings = await getNvcReadings().catch(softFail("NvcNow.getNvcReadings", []));
  const r = readings[0];
  if (!r) return null;
  const weeksHref = own ? `#${NVC_WEEKS_ID}` : `${NVC_TIMES_PATH}#${NVC_WEEKS_ID}`;
  const rows = nvcStepsIn(r).map((s) => {
    const weeks = nvcWeeks(s, readings, WEEKS);
    return { key: s.key, icon: ICON[s.key], label: s.doing, day: s.through(r)!, lag: s.lag(r)!, trend: nvcDirection(weeks), weeks: weeks.reverse() };
  });
  const box = (
    <section aria-labelledby="nvc-now-h" className={cn("object p-5 sm:p-6", className)}>
      <h2 id="nvc-now-h" className={SECTION_TITLE}>
        Where the National Visa Center is this week
      </h2>{" "}
      <dl className={cn("mt-4 grid grid-cols-1 gap-3 [&>*]:min-w-0", rows.length > 2 ? "lg:grid-cols-3" : "sm:grid-cols-2")}>
        {rows.map((x) => {
          const look = LOOK[x.trend?.tone ?? "info"];
          return (
            <div key={x.key} className="flex flex-col border-2 border-border bg-card p-4">
              <dt className="flex items-center gap-3 text-base">
                <span className={cn("flex size-11 shrink-0 items-center justify-center border-2 border-border", look.tile)}>
                  <x.icon weight="fill" aria-hidden="true" className="size-6" />
                </span>{" "}
                <span className="min-w-0 text-balance">{x.label}</span>
              </dt>{" "}
              <dd className="mt-3 font-heading text-3xl font-bold tabular-nums">{longDate(x.day) ?? x.day}</dd>{" "}
              <dd className="mt-1 text-lg font-bold tabular-nums">{`${formatDays(x.lag)} behind`}</dd>{" "}
              {x.trend ? (
                <dd className="mt-2">
                  <TrendChip trend={x.trend} />
                </dd>
              ) : null}{" "}
              {x.weeks.length > 2 ? (
                <dd className="mt-4">
                  <Weeks weeks={x.weeks} now={look.now} before={look.before} label={x.label} href={weeksHref} />
                </dd>
              ) : null}
            </div>
          );
        })}
      </dl>{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        {`From the State Department's NVC Timeframes page, as of ${longDate(r.asOf) ?? r.asOf}. A new case is created about that long after USCIS sends the approved petition, and documents wait about that long for review.`}
      </p>{" "}
      {own ? null : (
        <IntentLink href={NVC_TIMES_PATH} className="link mt-2 inline-flex min-h-11 items-center font-bold">
          When NVC should reach your day, and every week
        </IntentLink>
      )}
    </section>
  );
  if (!foldOnPhone) return box;
  return (
    <PhonePart title="Where the National Visa Center is this week" line={rows[0] ? `${rows[0].label} ${longDate(rows[0].day) ?? rows[0].day}, ${formatDays(rows[0].lag)} behind.` : undefined} className="max-sm:mt-3">
      <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">{box}</div>
    </PhonePart>
  );
}

/** Days behind, a bar a week from zero, the newest in full colour. */
function Weeks({ weeks, now, before, label, href }: { weeks: readonly NvcWeek[]; now: string; before: string; label: string; href: string }) {
  const most = Math.max(...weeks.map((w) => w.lag), 1);
  return (
    <ChartTips label={`Days behind, week by week: ${label.toLowerCase()}`}>
      <div className="flex h-16 items-end gap-1 border-b-2 border-border">
        {weeks.map((w, i) => (
          <span
            key={w.asOf}
            data-tip={`${longDate(w.asOf) ?? w.asOf}\n${formatDays(w.lag)} behind`}
            data-href={href}
            data-open="every week in full"
            className={cn("block min-w-0 flex-1 cursor-pointer border-2 border-b-0 border-border", i === weeks.length - 1 ? now : before)}
            style={{ height: `${Math.max((w.lag / most) * 100, 4)}%` }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-sm text-muted-foreground">
        <span>{monthDay(weeks[0]!.asOf)}</span> <span>{monthDay(weeks[weeks.length - 1]!.asOf)}</span>
      </div>
    </ChartTips>
  );
}
