import type { ReactNode } from "react";
import Link from "next/link";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { TrendChip, type FigureTrend } from "@/components/data/FigureRow";
import { FinePrint } from "@/components/data/FinePrint";
import { RingChart } from "@/components/data/RingChart";
import { WindowBar } from "@/components/data/WindowBar";
import { PeerHistogramChart } from "@/components/greenCard/PeerHistogramChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { SourceKind } from "@/lib/sourceKind";
import { aheadWords, barWords, besideWords, inUnits, paceDetail, paceNow, paceWords, shareWords, type MonthStanding, type StepComparison } from "@/lib/stepPeers";
import { formatInt, formatShareOf } from "@/lib/format";
import { monthsText } from "@/lib/greenCard/stepUsual";
import { windowDays } from "@/lib/greenCard/window";
import { postedPace, type PostedComparison } from "@/lib/stepPosted";
import { cn } from "@/lib/utils";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { shortDate } from "@convex/lib/months";

const KIND: Record<StepComparison["source"], SourceKind> = { dol: "official", reports: "community", sample: "measured" };
const day = (iso: string) => shortDate(iso) ?? iso;

/** Which way the person's days run against everyone's, and whether that's good: fewer days is. */
export function paceTrend(c: StepComparison, month: MonthStanding | null = null): FigureTrend {
  if (c.bar) return { text: paceWords(c), dir: "level", tone: "info" };
  const slow = c.when === "now" ? paceNow(c, month) === "long" : c.you?.pace === "slow";
  const quick = c.you?.pace === "quick" && c.when === "done";
  return { text: paceWords(c, month), dir: quick ? "down" : slow ? "up" : "level", tone: quick ? "good" : slow ? "bad" : "info" };
}

/**
 * Everyone who filed the same month: how many have an answer. A full count (DOL's) says its cases; a random part of the
 * month says shares, with approvals apart from the rest.
 */
function MonthRing({ month }: { month: MonthStanding }) {
  const { approved, share, counted, whole, who, note } = month;
  const said = (n: number) => (whole ? formatInt(Math.round(n * counted)) : formatShareOf(n * counted, counted));
  const parts =
    approved === null
      ? [{ key: "decided", label: "Have an answer", value: share, color: "var(--chart-green)" }]
      : [
          { key: "approved", label: "Approved", value: approved, color: "var(--chart-green)" },
          ...(share - approved > 0.0005 ? [{ key: "closed", label: "Denied, closed or withdrawn", value: share - approved, color: "var(--chart-red)" }] : []),
        ];
  return (
    <div>
      <p className="mb-3 font-semibold leading-snug">Filed the same month as you</p>{" "}
      <RingChart label={`${who}, by whether they have an answer`} say={said} parts={[...parts, { key: "waiting", label: "Still waiting, like you", value: 1 - share, color: "var(--chart-waiting)" }]}>
        <span className="font-heading text-2xl font-bold leading-none tabular-nums">{shareWords(month)}</span>{" "}
        <span className="mt-1 text-sm leading-tight text-soft">have an answer</span>
      </RingChart>{" "}
      <p className="mt-2 text-sm leading-snug text-soft">
        <KeepWhole>{whole ? `Every one of the ${formatInt(counted)} ${who}.` : `${formatInt(counted)} ${who}, from the receipts we check.`}</KeepWhole>
      </p>{" "}
      {note ? <p className="mt-2 text-sm leading-snug text-soft"><KeepWhole>{note}</KeepWhole></p> : null}
    </div>
  );
}

/** What DOL's file can't show of recruitment (scripts/build_recruitment.py, recruitment_months). */
const DECIDED_ONLY =
  "DOL's file lists a case once DOL decides, so this counts cases that were filed and decided. Later months are left out, because only the fastest cases are decided so far.";

/**
 * The person's day on one bar with the days half of the others took, for a step whose last day somebody picks
 * (StepComparison.bar): the answer in one sentence, then the bar, then who they are, and how it's counted folded under.
 */
function DaysBeside({ c, side }: { c: StepComparison & { bar: NonNullable<StepComparison["bar"]>; you: NonNullable<StepComparison["you"]> }; side: "own" | "firm" }) {
  return (
    <>
      <p className="font-heading text-lg font-bold leading-snug">{barWords(c, side)}</p>{" "}
      <WindowBar w={c.bar} today={addDaysToISO(c.bar.started, c.you.days)} className="mt-3 max-w-3xl" />{" "}
      <p className="mt-3 text-sm leading-snug text-soft">
        <KeepWhole>{[besideWords(c), c.outcome].filter(Boolean).join(" ")}</KeepWhole>
      </p>{" "}
      <FinePrint summary="How this is worked out" className="mt-2">
        <p><KeepWhole>{c.counted ?? ""}</KeepWhole></p>{" "}
        <p>{DECIDED_ONLY}</p>
      </FinePrint>
    </>
  );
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
  side = "own",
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
  /** Whose page it's on: the person's own, or the firm's. */
  side?: "own" | "firm";
  className?: string;
}): ReactNode {
  const { bar, you } = c;
  if (bar && you) {
    return (
      <div data-source-kind={KIND[c.source]} data-beside={c.when} className={className}>
        <DaysBeside c={{ ...c, bar, you }} side={side} />
      </div>
    );
  }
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
          {c.you ? <TrendChip trend={paceTrend(c, month)} className="text-base" /> : <p className="font-heading text-lg font-bold leading-tight"><KeepWhole>{aheadWords(c, lead)}</KeepWhole></p>}{" "}
          {c.you ? (
            <p className="mt-2 leading-snug">
              <KeepWhole>{paceDetail(c, month) ?? ""}</KeepWhole>
            </p>
          ) : null}{" "}
          {c.when === "now" && c.you?.tenths ? (
            <p className="mt-1 leading-snug">{`Half took ${inUnits(c.median, c)} or less, and 9 in 10 took ${formatInt(c.p90)} or less.`}</p>
          ) : null}{" "}
          {dates ? (
            <p className="mt-2 leading-snug">
              <KeepWhole>{dates.supposing}</KeepWhole>
              {", that's about "}
              <span className="font-bold">{dates.from === dates.to ? day(dates.to) : windowDays(dates).join(" to ")}</span>.
            </p>
          ) : null}{" "}
          {also ? (
            <p className="mt-2 leading-snug">
              <KeepWhole>{also}</KeepWhole>
            </p>
          ) : null}{" "}
          {c.bars && c.you ? (
            <div className="mt-5">
              <p className="font-semibold leading-snug">{`How many days the step took ${c.source === "dol" ? "everyone else" : "other people"}`}</p>{" "}
              <PeerHistogramChart h={c.bars} days={c.you.days} step={null} of={c.source === "dol" ? "cases" : "people"} answered />
            </div>
          ) : null}{" "}
          {c.bars ? against : null}
        </div>{" "}
        {ring ? (
          <MonthRing month={ring} />
        ) : c.bars ? null : (
          <BarRows rows={bars} max={top} label={c.you ? "Your days beside the typical wait" : "How long this step takes now"} />
        )}
      </div>{" "}
      {c.bars ? null : against}
    </div>
  );
}

/** Each verdict against USCIS's posted time, by whether the step is over. */
const POSTED_WORDS: Record<PostedComparison["when"], Record<ReturnType<typeof postedPace>, FigureTrend>> = {
  now: {
    within: { text: "Still within USCIS's usual time", dir: "level", tone: "info" },
    some: { text: "Within the usual time at some offices", dir: "level", tone: "info" },
    past: { text: "Past USCIS's usual time", dir: "up", tone: "bad" },
  },
  done: {
    within: { text: "Within USCIS's usual time", dir: "down", tone: "good" },
    some: { text: "Within the usual time at some offices", dir: "level", tone: "info" },
    past: { text: "Longer than USCIS's usual time", dir: "up", tone: "bad" },
  },
};

/**
 * A step beside USCIS's posted time (src/lib/stepPosted.ts), where too few people have reported it to compare with
 * them. `sinceFiling`: the leg above counts from a later day than the filing, so the days since it are said here.
 * `officeHref`: where to add the office, for a form USCIS times by office alone.
 */
export function StepPosted({ c, sinceFiling, officeHref = null, className }: { c: PostedComparison; sinceFiling: boolean; officeHref?: string | null; className?: string }): ReactNode {
  const { posted, month } = c;
  // Once three in four who filed the same month have an answer, this wait is a long one whatever the posted time says.
  const late = c.when === "now" && month !== null && month.share >= 0.75;
  const trend: FigureTrend =
    late ? { text: "Longer than most so far", dir: "up", tone: "bad" }
    : posted ? POSTED_WORDS[c.when][postedPace(c.days, posted)]
    : { text: month!.share < 0.5 ? "Most are still waiting, like you" : "Over half have an answer", dir: "level", tone: "info" };
  const months = posted ? monthsText(posted.time.min, posted.time.max) : "";
  const bars = posted ? <PostedBars days={c.days} high={posted.high} months={months} /> : null;
  return (
    <div className={cn("@container", className)}>
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 [&>*]:min-w-0 @2xl:grid-cols-2">
        <div>
          <TrendChip trend={trend} className="text-base" />{" "}
          {sinceFiling ? <p className="mt-2 leading-snug">{`${c.when === "now" ? "So far:" : "Yours took"} ${formatInt(c.days)} days ${c.when === "now" ? "since you filed" : "from filing to the decision"}.`}</p> : null}{" "}
          {posted ? (
            <>
              <p className={cn("leading-snug", sinceFiling ? "mt-1" : "mt-2")}>
                <KeepWhole>{`USCIS finishes 8 in 10 within ${months}${posted.low === posted.high ? "" : ", depending on the office"}.`}</KeepWhole>
              </p>{" "}
              {month && bars ? <div className="mt-4">{bars}</div> : null}{" "}
              <p className="mt-3 text-sm leading-snug text-soft">
                <KeepWhole>{`USCIS's posted time for ${c.group}${posted.time.where.endsWith("field office") ? ` at the ${posted.time.where}` : ""}, ${day(posted.time.postedOn)}.`}</KeepWhole>
              </p>
            </>
          ) : (
            <p className="mt-2 leading-snug">
              <KeepWhole>{`USCIS times the ${c.form} office by office.`}</KeepWhole>{" "}
              {officeHref ? <Link href={officeHref} className="link">Add your office to see that office&apos;s time</Link> : null}
            </p>
          )}
        </div>{" "}
        {month ? <MonthRing month={month} /> : bars}
      </div>
    </div>
  );
}

function PostedBars({ days, high, months }: { days: number; high: number; months: string }) {
  return (
    <BarRows
      label="Your days beside USCIS's posted time"
      max={Math.max(days, high)}
      rows={[
        { key: "you", label: "You", value: days, text: inUnits(days, { unit: "day" }), tone: "primary" },
        { key: "posted", label: "8 in 10 done", value: high, text: months, tone: "blue" },
      ]}
    />
  );
}
