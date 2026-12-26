"use client";

import { useState } from "react";

import { FoldCaret } from "@/components/data/Fold";
import { WaitBars } from "@/components/data/WaitBars";
import { KeepWhole } from "@/components/ui/keep-whole";
import { longDate, shortDate } from "@convex/lib/months";
import { spanWords } from "@/lib/dolFormat";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { extractStepSpans, type CaseWithDates } from "@/lib/timeline";
import { InlineCaseTimeline } from "./InlineCaseTimeline";

const day = (iso: string) => shortDate(iso) ?? iso;

/**
 * How long each step of a person's own case took, as one bar a step: decided ones in blue, the one they're waiting on
 * in lime and still counting. How long it's been in all is said above them, and the same dates month by month wait in a
 * fold. With one step filed there's nothing to set beside it (the page's answer already counts it), so
 * `YourMonths` alone shows, folded, with the page's other folds.
 */
export function YourTimeline({ caseData, today }: { caseData: CaseWithDates; today: string }) {
  const spans = extractStepSpans(caseData, today);
  if (spans.length < 2) return null;
  const first = spans.reduce((a, b) => (b.startDate < a.startDate ? b : a));
  const waiting = spans.some((s) => s.outcome === "waiting");
  return (
    <section aria-labelledby="your-timeline">
      <h3 id="your-timeline" className={SECTION_TITLE}>
        Your timeline
      </h3>{" "}
      {waiting ? (
        <p className="mt-2 max-w-3xl text-base">
          <KeepWhole>{`It's been ${spanWords(first.startDate, today)} since your ${first.stage === "pwd" ? "wage request" : first.name} was filed on ${longDate(first.startDate) ?? first.startDate}.`}</KeepWhole>
        </p>
      ) : null}{" "}
      <WaitBars
        className="mt-5 max-w-3xl"
        label="How many days each step took"
        rows={spans.map((s) => {
          const open = s.outcome === "waiting";
          const dates = open ? `Since ${day(s.startDate)}` : `${day(s.startDate)} to ${day(s.endDate)}`;
          return {
            key: s.stage,
            label: s.name,
            days: s.count,
            figure: open ? `${s.count.toLocaleString("en-US")} ${s.count === 1 ? "day" : "days"} so far` : undefined,
            tone: open ? "own" : s.outcome === "denied" ? "denied" : "everyone",
            note: s.outcome === "denied" ? `${dates}, denied` : dates,
            tip: `${s.label}\n${dates}`,
          };
        })}
      />{" "}
      <Months caseData={caseData} className="mt-3" summary="Month by month" />
    </section>
  );
}

/** The month grid alone, as one of the page's folds: a case with a single step filed so far. */
export function YourMonths({ caseData, today }: { caseData: CaseWithDates; today: string }) {
  if (extractStepSpans(caseData, today).length !== 1) return null;
  return <Months caseData={caseData} row summary="Your timeline, month by month" />;
}

/** Drawn once it's opened: it scrolls itself to today, which a shut fold has no width to do in. */
function Months({ caseData, summary, row = false, className }: { caseData: CaseWithDates; summary: string; row?: boolean; className?: string }) {
  const [seen, setSeen] = useState(false);
  return (
    <details
      className={row ? "group/fold fold-row fold-row-wide" : `group/fold ${className ?? ""}`}
      data-fold="months"
      onToggle={(e) => e.currentTarget.open && setSeen(true)}
    >
      <summary className={`flex cursor-pointer list-none items-center gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden ${row ? "min-h-14" : "min-h-11"}`}>
        <FoldCaret className="size-4" /> {row ? <h3 className="font-heading text-lg font-bold">{summary}</h3> : summary}
      </summary>
      {seen ? <InlineCaseTimeline caseData={caseData} own className="mt-2 pb-4" /> : null}
    </details>
  );
}
