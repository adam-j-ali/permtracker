import { StageTag } from "@/components/data/ExpectedSign";
import { PageSection } from "@/components/data/PageSection";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import type { JobOrderView } from "@/lib/jobOrderTiming";

const day = (iso: string) => formatAsOf(iso) ?? iso;
const count = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** How long an H-2A job order's approval takes, on the lookup of one DOL hasn't acted on. */
export function JobOrderWait({ view }: { view: JobOrderView }) {
  const { p25, p50, p75, p90, n } = view.timing.daysToApproval;
  const middle = p25 === p75 ? count(p25) : `${p25} to ${count(p75)}`;
  const span = view.early === view.late ? day(view.early) : `${day(view.early)} to ${day(view.late)}`;
  return (
    <PageSection id="job-order-wait" title="How long an approval takes">
      <p className="max-w-2xl text-base leading-relaxed text-soft">
        {keepWhole(`The middle half of H-2A job orders were approved ${middle} after filing, and the typical one took ${count(p50)}. For this one, filed ${day(view.filed)}, that's `)}
        <b className="font-semibold text-foreground">{span}</b>
        {view.pastMost
          ? `. It has waited longer than 9 in 10 of them, which were approved within ${count(p90)}.`
          : view.pastMiddle
            ? `. 9 in 10 were approved within ${count(p90)}.`
            : "."}
      </p>{" "}
      {view.pastMiddle ? <StageTag stage="late" className="mt-3" /> : null}{" "}
      <p className="mt-2 max-w-2xl text-sm text-soft">
        {`From the ${n.toLocaleString("en-US")} job orders whose approval our check of DOL's case system saw, ${day(view.timing.from)} to ${day(view.timing.to)}. DOL doesn't publish the approval day.`}
      </p>
    </PageSection>
  );
}
