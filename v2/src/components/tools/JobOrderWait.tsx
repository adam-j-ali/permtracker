import { StageTag } from "@/components/data/ExpectedSign";
import { PageSection } from "@/components/data/PageSection";
import { keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { formatAsOf } from "@/lib/dolFormat";
import { jobOrderWords, type JobOrderView } from "@/lib/jobOrderTiming";

const day = (iso: string) => formatAsOf(iso) ?? iso;
const RULE = "https://www.ecfr.gov/current/title-20/chapter-V/part-655/subpart-B/section-655.121#p-655.121(e)(2)";

/** How long until an H-2A job order's application can be filed, on the lookup of one nobody has acted on. */
export function JobOrderWait({ view }: { view: JobOrderView }) {
  const { usual, own, past } = jobOrderWords(view, day);
  return (
    <PageSection id="job-order-wait" title="When its application can be filed">
      <p className="max-w-2xl text-base leading-relaxed text-soft">
        {keepWhole(`${usual} For this one, filed ${day(view.filed)}, that's `)}
        <b className="font-semibold text-foreground">{own}</b>.{past ? ` ${past}` : ""}
      </p>{" "}
      {view.pastMiddle ? <StageTag stage="late" className="mt-3" /> : null}{" "}
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft">
        {keepWhole("Ready means the job order was approved, or opened for its application without an answer. That's usually on day 7, when the state agency's 7 days to raise a problem end (")}
        <NewTabLink href={RULE} inline>20 CFR 655.121(e)(2)</NewTabLink>
        {")."}
      </p>{" "}
      <p className="mt-2 max-w-2xl text-sm text-soft">
        {`From ${view.timing.daysToReady.n.toLocaleString("en-US")} job orders that became ready ${day(view.timing.from)} to ${day(view.timing.to)}. DOL doesn't publish the day.`}
      </p>
    </PageSection>
  );
}
