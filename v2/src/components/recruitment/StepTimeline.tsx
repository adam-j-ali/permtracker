import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import type { RecruitmentSummary } from "@/lib/db/recruitment";
import { formatDays, formatInt } from "@/lib/format";

/** The steps DOL's record dates, by the name a reader knows. */
const STEPS: { key: keyof RecruitmentSummary["lead"]; label: string }[] = [
  { key: "firstStep", label: "First recruitment step" },
  { key: "secondAd", label: "Second Sunday ad" },
  { key: "jobOrderEnd", label: "Job order's last day" },
  { key: "lastStep", label: "Last recruitment step" },
];

/**
 * The recruitment steps on one line of time at their usual day, ending where the case is filed. Each mark is numbered,
 * and the list under the line names it with its median days and, quieter, the middle half: two of the steps run a week
 * apart, so names on the line itself would print over each other.
 */
export function StepTimeline({ lead }: { lead: RecruitmentSummary["lead"] }) {
  const steps = STEPS.flatMap(({ key, label }) => {
    const s = lead[key];
    return s ? [{ key, label, s }] : [];
  }).sort((a, b) => b.s.p50 - a.s.p50);
  const start = steps[0]?.s.p50 ?? 0;
  if (start <= 0) return null;
  const left = (days: number) => `${Math.round((1 - days / start) * 1000) / 10}%`;
  return (
    <div className="mt-6 max-w-3xl">
      <ChartTips label="The usual day of each recruitment step, in days before filing">
        <div className="relative mx-3 h-16" aria-hidden="true">
          <div className="absolute inset-x-0 top-9 h-2 bg-chart-blue" />
          {steps.map(({ key, label, s }, i) => (
            <span
              key={key}
              data-tip={`${label}\nUsually ${formatDays(s.p50)} before filing\nHalf the cases: ${s.p75} to ${s.p25} days before\n${formatInt(s.n)} cases`}
              className="absolute top-0 flex w-4 -translate-x-1/2 flex-col items-center text-base font-bold leading-6 tabular-nums"
              style={{ left: left(s.p50) }}
            >
              {i + 1}{" "}
              <span className="mt-2 block size-4 border-2 border-foreground bg-data-info" />
            </span>
          ))}
          <span className="absolute right-0 top-0 flex translate-x-3 flex-col items-end text-base font-bold leading-6">
            Filed{" "}
            <span className="mt-1.5 block size-5 border-2 border-foreground bg-chart-yellow" />
          </span>
        </div>
      </ChartTips>{" "}
      <ol className="mt-2 divide-y divide-border/40 border-y-2 border-border">
        {steps.map(({ key, label, s }, i) => (
          <Fragment key={key}>
            {" "}
            <li className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-baseline gap-x-2 py-2.5 text-base">
              <span aria-hidden="true" className="font-bold tabular-nums">{i + 1}</span>{" "}
              <span className="font-semibold">{label}</span>{" "}
              <span className="font-bold tabular-nums">{`${formatDays(s.p50)} before`}</span>{" "}
              <span className="col-start-2 col-span-2 text-sm text-muted-foreground">{`Half the cases: ${s.p75} to ${s.p25} days before filing`}</span>
            </li>
          </Fragment>
        ))}
      </ol>{" "}
      <p className="mt-3 text-sm text-muted-foreground">{`Each day is the typical one, over ${formatInt(steps[0]!.s.n)} cases.`}</p>
    </div>
  );
}
