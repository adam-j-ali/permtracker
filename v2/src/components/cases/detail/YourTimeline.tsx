"use client";

import { useState } from "react";

import { FoldCaret } from "@/components/data/Fold";
import { WaitBars } from "@/components/data/WaitBars";
import { KeepWhole } from "@/components/ui/keep-whole";
import { whoseWord } from "@convex/lib/caseLabel";
import { longDate, shortDate } from "@convex/lib/months";
import { spanWords } from "@/lib/dolFormat";
import { extractStepSpans, type CaseWithDates, type StepSpan } from "@/lib/timeline";
import { InlineCaseTimeline } from "./InlineCaseTimeline";

const day = (iso: string) => shortDate(iso) ?? iso;

/** How the first step on the case began: recruitment is the employer's own, so it was never filed. */
const begun = ({ stage, name }: StepSpan, whose: string) => (stage === "recruitment" ? "recruitment began" : `${whose} ${stage === "pwd" ? "wage request" : name} was filed`);

/**
 * How long each step of a person's own case took, side by side, and the same dates month by month: one of the page's folds,
 * since the road above already says each step's days. Steps that are over are blue, the one they're waiting on lime and
 * still counting. With one step begun there's nothing to set beside it, so the months alone show; with none, nothing does.
 */
export function YourTimeline({ caseData, today }: { caseData: CaseWithDates & { householdRole?: unknown }; today: string }) {
  const whose = whoseWord(caseData.householdRole);
  const [seen, setSeen] = useState(false);
  const spans = extractStepSpans(caseData, today);
  if (spans.length === 0) return null;
  const several = spans.length > 1;
  const first = spans.reduce((a, b) => (b.startDate < a.startDate ? b : a));
  const waiting = spans.some((s) => s.outcome === "waiting");
  return (
    // The months are drawn once it's opened: they scroll to today, which a shut fold has no width to do in.
    <details className="group/fold fold-row fold-row-wide" data-fold="timeline" onToggle={(e) => e.currentTarget.open && setSeen(true)}>
      <summary className="flex min-h-14 cursor-pointer py-2 list-none items-center gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
        <FoldCaret className="size-4" /> <h3 className="font-heading text-lg font-bold">{several ? `${whose} steps, side by side and by month` : `${whose} timeline, month by month`}</h3>
      </summary>
      {several ? (
        <>
          {waiting ? (
            <p className="mt-2 max-w-3xl text-base">
              <KeepWhole>{`It's been ${spanWords(first.startDate, today)} since ${begun(first, whose.toLowerCase())} on ${longDate(first.startDate) ?? first.startDate}.`}</KeepWhole>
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
          />
        </>
      ) : null}{" "}
      {seen ? <InlineCaseTimeline caseData={caseData} own className={several ? "mt-6 pb-4" : "mt-2 pb-4"} /> : null}
    </details>
  );
}
