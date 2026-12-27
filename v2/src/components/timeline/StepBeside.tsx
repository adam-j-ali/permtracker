import type { ReactNode } from "react";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { TrendChip, type FigureTrend } from "@/components/data/FigureRow";
import { RingChart } from "@/components/data/RingChart";
import { PeerHistogramChart } from "@/components/greenCard/PeerHistogramChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { SourceKind } from "@/lib/sourceKind";
import { besideWords, inUnits, paceDetail, paceNow, paceWords, shareWords, type MonthStanding, type StepComparison } from "@/lib/stepPeers";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { shortDate } from "@convex/lib/months";

const KIND: Record<StepComparison["source"], SourceKind> = { dol: "official", reports: "community", sample: "measured" };
const day = (iso: string) => shortDate(iso) ?? iso;
/** "Mar 21 to Apr 9, 2027": a year said once when both days are in it. */
const span = ({ from, to }: { from: string; to: string }) => `${from.slice(0, 4) === to.slice(0, 4) ? day(from).replace(/, \d{4}$/, "") : day(from)} to ${day(to)}`;

/** Which way the person's days run against everyone's, and whether that's good: fewer days is. */
export function paceTrend(c: StepComparison, month: MonthStanding | null = null): FigureTrend {
  const slow = c.when === "now" ? paceNow(c, month) === "long" : c.you?.pace === "slow";
  const quick = c.you?.pace === "quick" && c.when === "done";
  return { text: paceWords(c, month), dir: quick ? "down" : slow ? "up" : "level", tone: quick ? "good" : slow ? "bad" : "info" };
}

/**
 * One step beside the people in the same step (src/lib/stepPeers.ts), under its own line. A finished step says whether
 * it was fast, with the person's days over the typical ones; the step they're at shows everyone's days with their own
 * bar in lime, and how many who filed the same month have an answer; a step ahead says how long it's taking now.
 */
export function StepBeside({
  c,
  month = null,
  dates = null,
  lead = null,
  also = null,
  className,
}: {
  c: StepComparison;
  /** The people who filed the same month, for the step they're at. */
  month?: MonthStanding | null;
  /** When a step ahead would end, with what that supposes. */
  dates?: { from: string; to: string; supposing: string } | null;
  /** What the step is while its path isn't picked: "If you file an I-485". */
  lead?: string | null;
  /** One more line: what premium processing would change. */
  also?: string | null;
  className?: string;
}): ReactNode {
  const top = Math.max(c.p90, c.you?.days ?? 0);
  const typical: BarRow = { key: "typical", label: "Typical", value: c.median, text: inUnits(c.median, c), tone: "blue" };
  const bars: BarRow[] = c.you
    ? [{ key: "you", label: "You", value: c.you.days, text: inUnits(c.you.days, c), tone: "primary" }, typical]
    : [typical, { key: "slow", label: "Slowest 1 in 10", value: c.p90, text: `${formatInt(c.p90)} or more`, tone: "orange" }];
  const ring = c.when === "now" && month ? month : null;
  // Who it's compared with sits under the chart it describes.
  const against = (
    <p className="mt-3 text-sm leading-snug text-soft">
      <KeepWhole>{[besideWords(c), c.counted].filter(Boolean).join(" ")}</KeepWhole>
    </p>
  );
  return (
    <div data-source-kind={KIND[c.source]} data-beside={c.when} className={cn("@container", className)}>
      <div className={cn("grid grid-cols-1 gap-x-8 gap-y-4 [&>*]:min-w-0", (!c.bars || ring) && "@2xl:grid-cols-2")}>
        <div>
          {c.you ? <TrendChip trend={paceTrend(c, month)} className="text-base" /> : <p className="font-heading text-lg font-bold leading-tight"><KeepWhole>{lead ? `${lead}, usually about ${inUnits(c.median, c)}` : paceWords(c)}</KeepWhole></p>}{" "}
          <p className={cn("leading-snug", c.you ? "mt-2" : "mt-1")}>
            <KeepWhole>{paceDetail(c, month)}</KeepWhole>
          </p>{" "}
          {c.when === "now" && c.you?.tenths ? (
            <p className="mt-1 leading-snug">{`Half were done within ${inUnits(c.median, c)}, and 9 in 10 within ${formatInt(c.p90)}.`}</p>
          ) : null}{" "}
          {dates ? (
            <p className="mt-2 leading-snug">
              <KeepWhole>{dates.supposing}</KeepWhole>
              {", that's about "}
              <span className="font-bold">{span(dates)}</span>.
            </p>
          ) : null}{" "}
          {also ? (
            <p className="mt-2 leading-snug">
              <KeepWhole>{also}</KeepWhole>
            </p>
          ) : null}{" "}
          {c.bars && c.you ? (
            <div className="mt-5">
              <p className="font-semibold leading-snug">{`How many days it took ${c.source === "dol" ? "everyone else" : "other people"}`}</p>{" "}
              <PeerHistogramChart h={c.bars} days={c.you.days} step={null} of={c.source === "dol" ? "cases" : "people"} answered />
            </div>
          ) : null}{" "}
          {c.bars ? against : null}
        </div>{" "}
        {ring ? (
          <div>
            <p className="mb-3 font-semibold leading-snug">Filed the same month as you</p>{" "}
            <RingChart
              label={`${ring.who}, by whether they have an answer`}
              say={(n) => formatInt(Math.round(n))}
              parts={[
                { key: "decided", label: "Have an answer", value: ring.share * ring.counted, color: "var(--chart-green)" },
                { key: "waiting", label: "Still waiting, like you", value: (1 - ring.share) * ring.counted, color: "var(--chart-waiting)" },
              ]}
            >
              <span className="font-heading text-2xl font-bold leading-none tabular-nums">{shareWords(ring)}</span>{" "}
              <span className="mt-1 text-sm leading-tight text-soft">have an answer</span>
            </RingChart>{" "}
            <p className="mt-2 text-sm leading-snug text-soft">
              <KeepWhole>{ring.whole ? `Every one of the ${formatInt(ring.counted)} ${ring.who}.` : `${formatInt(ring.counted)} ${ring.who}, from our sample.`}</KeepWhole>
            </p>
          </div>
        ) : c.bars ? null : (
          <BarRows rows={bars} max={top} label={c.you ? "Your days beside the typical wait" : "How long this step takes now"} />
        )}
      </div>{" "}
      {c.bars ? null : against}
    </div>
  );
}
