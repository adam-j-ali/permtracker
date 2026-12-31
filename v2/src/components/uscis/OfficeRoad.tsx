import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { FinePrint } from "@/components/data/FinePrint";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { waitWords } from "@/lib/officeWait";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { windowText, type StepFigure } from "@/lib/reportedSummary";
import { typicalWords } from "@/lib/stepTimes";
import { cn } from "@/lib/utils";

/** The steps counted from the day of filing, in the road's order, each in the words people use. */
const FROM_FILING: readonly { id: string; name: string; fill: string }[] = [
  { id: "i485-bio", name: "Fingerprints", fill: "bg-chart-blue" },
  { id: "i485-ead", name: "Work permit", fill: "bg-chart-orange" },
  { id: "i485-ap", name: "Travel document", fill: "bg-chart-orange" },
  { id: "i485-office", name: "Case moved to this office", fill: "bg-chart-purple" },
  { id: "i485-notice", name: "Interview notice", fill: "bg-chart-yellow" },
  { id: "i485-interview", name: "Interview", fill: "bg-chart-yellow" },
  { id: "i485-gc", name: "Green card", fill: "bg-chart-green" },
];

/** The road's end stays last, whatever its days say. */
const END = "i485-gc";

/** Fewer steps than this draw no road. */
const LEAST_STEPS = 2;

/** The days most people had a step in as one box on a track, with a mark where half of them had: every wait here is drawn so. */
export function StepTrack({ from, half, to, top, fill, tip, className }: { from: number; half: number; to: number; /** What the whole track stands for, in days. */ top: number; fill: string; tip?: string; className?: string }) {
  const at = (days: number) => `${Math.round((days / top) * 1000) / 10}%`;
  return (
    <span aria-hidden="true" className={cn("relative block h-8 bg-tint", className)} data-tip={tip}>
      <span className={cn("absolute inset-y-0 border-2 border-foreground", fill)} style={{ left: at(from), width: `max(0.75rem, ${at(to - from)})` }} />
      <span className="absolute -inset-y-0.5 w-1 -translate-x-1/2 bg-foreground" style={{ left: at(half) }} />
    </span>
  );
}

/**
 * What happens after filing, and when, as one road from the day of filing: each step's bar covers the days most people
 * had it in, with a mark where half of them had. People's own reports, each step over the people who reached it.
 */
export function OfficeRoad({ id, title, steps, cases }: { id: string; title: string; steps: readonly StepFigure[]; /** How many cases the office's figures come from. */ cases: number }) {
  const rows = FROM_FILING.flatMap(({ id: step, name, fill }) => {
    const s = steps.find((x) => x.id === step);
    return s && s.median !== null ? [{ ...s, median: s.median, from: s.p25 ?? s.median, to: s.p75 ?? s.median, name, fill }] : [];
  }).sort((a, b) => Number(a.id === END) - Number(b.id === END) || a.median - b.median);
  if (rows.length < LEAST_STEPS) return null;
  const top = Math.max(...rows.map((r) => r.to)) * 1.04;
  const card = rows.find((r) => r.id === END);
  const interview = rows.find((r) => r.id === "i485-interview");
  // The card's own days can be fewer than the interview's: the people approved without one are in the card's bar alone.
  const without = card && interview && card.median < interview.median;
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mt-14 scroll-mt-24">
      <h2 id={`${id}-h`} className={SECTION_TITLE}>
        {title}
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
        How long after filing people here had each step. The mark is where half of them had it.{without ? " Some were approved with no interview, so the green card can come sooner than the interview does." : ""}
      </p>{" "}
      <ChartTips label={title} className="mt-5">
        <ol className="grid grid-cols-1 gap-3">
          {rows.map((r) => (
            <Fragment key={r.id}>
              {" "}
              <li className="grid grid-cols-1 items-center gap-x-5 gap-y-1 sm:grid-cols-[13rem_minmax(0,1fr)]">
                <span className="flex items-baseline justify-between gap-3 sm:block">
                  <span className="text-base font-semibold leading-tight">{r.name}</span>{" "}
                  <span className="shrink-0 font-heading text-lg font-bold sm:block">{waitWords(r.median)}</span>
                </span>{" "}
                <StepTrack
                  from={r.from}
                  half={r.median}
                  to={r.to}
                  top={top}
                  fill={r.fill}
                  className="sm:h-10"
                  tip={`${r.name}\nHalf of ${formatInt(r.n)} people had it within ${formatInt(r.median)} days\n${typicalWords(r.from, r.to).replace(/^t/, "T")}`}
                />
                <span className="sr-only">
                  {` ${typicalWords(r.from, r.to)}, from ${formatInt(r.n)} people.`}
                </span>
              </li>
            </Fragment>
          ))}
        </ol>
      </ChartTips>{" "}
      <div aria-hidden="true" className="mt-1 flex justify-between font-mono text-sm text-muted-foreground sm:ml-[14.25rem]">
        <span>Filed</span> <span>{waitWords(top)}</span>
      </div>{" "}
      <FinePrint summary="Who these times come from" className="mt-2">
        <p>
          <KeepWhole>
            {`${formatInt(cases)} cases people here posted publicly or shared with us, each person once, counting who had the step in ${windowText(rows[0]!.windowDays)}. Each bar is a different set of people, so a later step can show fewer days than an earlier one. People still waiting for a step aren't in its bar.`}
          </KeepWhole>
        </p>
      </FinePrint>
    </section>
  );
}
