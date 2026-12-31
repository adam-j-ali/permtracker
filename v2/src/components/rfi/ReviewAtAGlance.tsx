import type { ReactNode } from "react";

import { SplitBar } from "@/components/data/FigureVisual";
import type { BlendedRfiFunnel, ReviewStage, RfiFunnel } from "@/lib/db/rfi";
import { formatShareOf } from "@convex/lib/format";
import { StageRingOf } from "./StageCensus";

/**
 * The three things people ask when a case leaves the ordinary queue, on one card: how many are there with them, how an
 * RFI usually ends, and when one usually comes. The parts of the page under it take each further.
 */
export function ReviewAtAGlance({
  stages,
  funnel,
  rfiDay,
  decideDay,
}: {
  stages: ReviewStage[];
  funnel: RfiFunnel | BlendedRfiFunnel | null;
  /** How long after filing today's open RFIs sit: half came before it. */
  rfiDay: number | null;
  /** DOL's own average for a decision, in calendar days. */
  decideDay: number | null;
}) {
  const ended = funnel && funnel.resolved > 0 ? funnel : null;
  if (stages.length === 0) return null;
  return (
    <section aria-label="PERM cases in review, at a glance" data-answer="" className="object mt-8 grid grid-cols-1 [&>*]:min-w-0 lg:grid-cols-2">
      <div className="flex flex-col justify-center p-5 sm:p-8">
        <StageRingOf stages={stages} />
      </div>{" "}
      <div className="grid grid-cols-1 border-t-2 border-border lg:border-l-2 lg:border-t-0 [&>*]:min-w-0">
        {ended ? (
          <Fact
            question="How does an RFI usually end?"
            answer={`${formatShareOf(ended.certified, ended.resolved)} certified`}
            note={`${ended.certified.toLocaleString("en-US")} of ${ended.resolved.toLocaleString("en-US")} cases DOL decided after one.`}
            href="#after-an-rfi"
            more="How they ended, and how long it took"
          >
            <SplitBar
              className="h-6 max-w-none"
              label={`${ended.certified.toLocaleString("en-US")} certified, ${ended.denied.toLocaleString("en-US")} denied and ${ended.withdrawn.toLocaleString("en-US")} withdrawn`}
              parts={[
                { value: ended.certified, tone: "good" },
                { value: ended.denied, tone: "bad" },
                { value: ended.withdrawn, tone: "withdrawn" },
              ]}
            />
          </Fact>
        ) : null}{" "}
        {rfiDay !== null ? (
          <Fact
            question="When does an RFI come?"
            answer={`Around day ${rfiDay}`}
            note={decideDay !== null ? `Late in the wait: DOL's average decision comes on day ${decideDay}.` : "Counted from the day the case was filed."}
            href="#when"
            more="When every stage comes"
          >
            <DayLine rfiDay={rfiDay} decideDay={decideDay} />
          </Fact>
        ) : null}
      </div>
    </section>
  );
}

function Fact({ question, answer, note, href, more, children }: { question: string; answer: string; note: string; href: string; more: string; children: ReactNode }) {
  return (
    <div className="border-b-2 border-border p-5 last:border-b-0 sm:p-8">
      <h2 className="text-base font-semibold">{question}</h2>{" "}
      <p className="mt-1 font-heading text-3xl font-bold tabular-nums">{answer}</p>{" "}
      <div className="mt-3">{children}</div>{" "}
      <p className="mt-2 text-base text-soft">{note}</p>{" "}
      <a href={href} className="link inline-flex min-h-11 items-center text-base font-semibold">
        {more}
      </a>
    </div>
  );
}

/** Filing at the left, the day an RFI comes and the day DOL decides marked on one line. */
function DayLine({ rfiDay, decideDay }: { rfiDay: number; decideDay: number | null }) {
  const end = Math.max(rfiDay, decideDay ?? 0);
  return (
    <div role="img" aria-label={`Filed on day 0, an RFI around day ${rfiDay}${decideDay !== null ? `, a decision around day ${decideDay}` : ""}`}>
      <div className="relative h-6 border-2 border-foreground bg-chart-yellow">
        <span className="absolute inset-y-0 w-2 -translate-x-1/2 border-x-2 border-foreground bg-chart-orange" style={{ left: `${(rfiDay / end) * 100}%` }} />
      </div>
      <div aria-hidden="true" className="mt-1 flex justify-between text-sm text-soft">
        <span>Filed</span> <span>{decideDay !== null && decideDay >= rfiDay ? "Decided" : "RFI"}</span>
      </div>
    </div>
  );
}
