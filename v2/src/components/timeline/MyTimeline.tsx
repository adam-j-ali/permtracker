"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ChartBarHorizontalIcon } from "@phosphor-icons/react";

import { ScrollBox } from "@/components/ui/scroll-box";
import { KeepWhole } from "@/components/ui/keep-whole";
import { MONTH_ABBR, longDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";
import { myTimeline, type MyTimeline as MyTimelineData, type TimelineRow } from "@/lib/myCase/timeline";
import { cn } from "@/lib/utils";

const DAY = 86_400_000;

/**
 * The waiting side's timeline: the person's own road by date. One row per step, a bar from filed to decided (ink once
 * decided, lime and running to today while pending), appointments marked on their step, a line at today, and every
 * dated event listed in order under it. A case manager's timeline (every case on one chart) is one link away.
 */
export function MyTimeline({
  caseData,
  today,
  onShowAll,
  timeline,
  heading = "h1",
  title = "Your timeline",
}: {
  caseData: Record<string, unknown>;
  today: string;
  onShowAll?: () => void;
  /** Another road's own timeline (the person's H-1B, visaTimeline); the green card road's when left out. */
  timeline?: MyTimelineData;
  heading?: "h1" | "h2";
  title?: string;
}): ReactNode {
  const t = timeline ?? myTimeline(caseData, today);
  const H = heading;
  const from = Date.parse(t.from);
  const span = Date.parse(t.to) - from + DAY;
  const at = (iso: string) => `${Math.min(100, Math.max(0, ((Date.parse(iso) - from) / span) * 100))}%`;
  const width = (a: string, b: string) => `${Math.max(0.8, ((daysBetween(a, b) + 1) / (span / DAY)) * 100)}%`;
  const minWidth = `${Math.max(36, t.months.length * 4.5)}rem`;
  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <H className={cn("font-heading font-bold leading-tight", heading === "h1" ? "text-3xl sm:text-4xl" : "text-2xl")}>
            <KeepWhole>{title}</KeepWhole>
          </H>{" "}
          {heading === "h1" ? <p className="mt-1 text-base text-muted-foreground">Every step, by date.</p> : null}
        </div>{" "}
        {onShowAll ? (
          <button type="button" onClick={onShowAll} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
            <ChartBarHorizontalIcon className="size-5" weight="bold" aria-hidden="true" /> Every case on one chart
          </button>
        ) : null}
      </div>{" "}

      {t.events.length === 0 ? (
        <p className="bg-tint p-5 text-base">
          <KeepWhole>
            {"No dates yet. Add the day your PERM, petition or I-485 was filed on your case page, and each one " +
              "shows here on its step."}
          </KeepWhole>
        </p>
      ) : (
        <ScrollBox label="Your road by date" className="object">
          <div className="p-4 sm:p-5" style={{ minWidth }}>
            <ScrollToToday fraction={(Date.parse(today) - from) / span} />
            <div className="grid grid-cols-[8rem_1fr] sm:grid-cols-[10rem_1fr] [&>*]:min-w-0">
              <span aria-hidden="true" className="sticky left-0 z-[3] bg-card" />{" "}
              <div className="relative flex border-b-2 border-foreground pb-2 pt-7">
                <span
                  className="absolute top-0 -translate-x-1/2 bg-foreground px-1.5 text-sm font-semibold text-background"
                  style={{ left: at(today) }}
                >
                  Today
                </span>
                {t.months.map((m) => {
                  const [y, mm] = m.split("-");
                  const jan = mm === "01" || m === t.months[0];
                  return (
                    <span key={m} className="flex-1 text-center text-sm font-semibold">
                      {MONTH_ABBR[Number(mm) - 1]}
                      {jan ? <span className="block font-mono text-sm text-muted-foreground">{y}</span> : null}
                    </span>
                  );
                })}
              </div>
              {t.rows.map((r) => (
                <Row key={r.key} r={r} at={at} width={width} today={today} />
              ))}
            </div>
          </div>
        </ScrollBox>
      )}{" "}

      {t.events.length > 0 ? (
        <section aria-labelledby="what-happened">
          <h2 id="what-happened" className="font-heading text-2xl font-bold">
            What happened when
          </h2>{" "}
          <ol className="mt-4 divide-y-2 divide-border border-y-2 border-border">
            {[...t.events].reverse().map((e) => (
              <li key={`${e.step}-${e.label}-${e.date}`} className="grid grid-cols-[8.5rem_1fr] items-baseline gap-4 py-3 sm:grid-cols-[11rem_1fr] [&>*]:min-w-0">
                <span className="font-mono text-sm font-bold">{longDate(e.date) ?? e.date}</span>{" "}
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">
                    <KeepWhole>{`${e.step}: ${e.fromAccount ? e.label : e.label.toLowerCase()}`}</KeepWhole>
                  </span>{" "}
                  {e.ahead ? <span className="bg-foreground px-1.5 text-sm font-semibold text-background">Coming up</span> : null}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

function Row({
  r,
  at,
  width,
  today,
}: {
  r: TimelineRow;
  at: (iso: string) => string;
  width: (a: string, b: string) => string;
  today: string;
}) {
  return (
    <>
      <span className={cn("sticky left-0 z-[3] flex min-h-14 items-center border-b-2 border-r-2 border-border bg-card pr-3 font-semibold", r.state === "ahead" && "text-muted-foreground")}>
        <KeepWhole>{r.title}</KeepWhole>
      </span>{" "}
      <div className="relative min-h-14 border-b-2 border-border">
        <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: at(today) }} />
        {r.bar ? (
          <span
            title={`${longDate(r.bar.start)} to ${r.bar.open ? "today" : longDate(r.bar.end)}`}
            className={cn(
              "absolute top-1/2 h-5 -translate-y-1/2 border-2 border-foreground",
              r.bar.open ? "bg-primary" : "bg-[var(--chart-green)]",
            )}
            style={{ left: at(r.bar.start), width: width(r.bar.start, r.bar.end) }}
          />
        ) : null}
        {r.bar ? (
          <span
            aria-hidden="true"
            className="absolute top-1/2 ml-2 -translate-y-1/2 whitespace-nowrap font-mono text-sm font-bold"
            style={{ left: `calc(${at(r.bar.end)} + 0.25rem)` }}
          >
            {`${daysBetween(r.bar.start, r.bar.end)} days${r.bar.open ? " so far" : ""}`}
          </span>
        ) : r.state === "ahead" ? (
          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">Ahead</span>
        ) : r.state === "done" ? (
          // Done before its dates were saved (a later step's number says so): said, never an empty row.
          <span className="absolute left-2 top-1/2 inline-flex -translate-y-1/2 items-center border-2 border-foreground bg-[var(--chart-green)] px-2 text-sm font-semibold text-[#141414]">
            Done
          </span>
        ) : null}
        {r.marks.map((m) => (
          <span
            key={`${m.label}-${m.date}`}
            title={`${m.label}, ${longDate(m.date)}`}
            className={cn("absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-foreground", m.date > today ? "bg-card" : "bg-[var(--chart-yellow)]")}
            style={{ left: at(m.date) }}
          />
        ))}
        {r.bar ? (
          <span className="sr-only">{`${r.title}: ${longDate(r.bar.start)} to ${r.bar.open ? "today, still waiting" : longDate(r.bar.end)}.`}</span>
        ) : null}
      </div>
    </>
  );
}

/** Opens the chart with today in view: a narrow screen starts at the oldest month, and today sat off its right edge. */
function ScrollToToday({ fraction }: { fraction: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const box = ref.current?.closest(".scroll-box");
    if (!(box instanceof HTMLElement) || box.scrollWidth <= box.clientWidth) return;
    box.scrollLeft = Math.max(0, box.scrollWidth * fraction - box.clientWidth * 0.75);
  }, [fraction]);
  return <span ref={ref} aria-hidden="true" className="hidden" />;
}
