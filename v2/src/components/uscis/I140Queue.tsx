import { formatInt, formatWholeShare, lowerFirst } from "@convex/lib/format";

import { I140QueueEstimator } from "@/components/tools/I140QueueEstimator";
import { getI140Snapshot } from "@/lib/db/uscisI140";
import { getUscisFormMedian } from "@/lib/db/uscisQuarterly";
import { softFail } from "@/lib/softRead";
import { pendingI140s, type I140Snapshot } from "@/lib/uscisI140Shape";
import { quarterLabel, quarterName } from "@/lib/uscisQuarterlyShape";

/**
 * The I-140 queue by category: USCIS's pending count and its posted time side by side, which disagree for the national
 * interest waiver because that queue grows faster than it clears. A section of the I-140 form page and the whole of
 * /embed/i140-queue. A failed read of the counts throws, so both keep their last good render.
 */
export async function I140Queue() {
  const [data, median] = await Promise.all([
    getI140Snapshot(86400),
    // The section stands on the counts without it, so a failed read is recorded and the figure is left out.
    getUscisFormMedian("I-140").catch(softFail("I140Queue.getUscisFormMedian", null)),
  ]);
  return (
    <section id="queue" data-embed="i140-queue" aria-label="The I-140 queue by category" className="mt-10 scroll-mt-24">
      <I140QueueEstimator
        subtypes={data ? data.subtypes : []}
        asOfQuarter={data ? data.asOfQuarter : null}
        quarterlyMedian={
          median
            ? { months: median.medianMonths, quarterLabel: quarterLabel(median.fy, median.quarter), completed: median.completed }
            : null
        }
      />
    </section>
  );
}

/** "National interest waivers are the largest group: 101,854, or 46%", from USCIS's own quarter. */
function pendingAnswer(snapshot: I140Snapshot): string {
  const total = pendingI140s(snapshot);
  const largest = snapshot.subtypes.reduce((a, b) => (b.pending > a.pending ? b : a));
  return `${formatInt(total)} at the end of ${quarterName(snapshot.asOfQuarter)}, by USCIS's count. The largest group is ${lowerFirst(largest.label)}: ${formatInt(largest.pending)} petitions, or ${formatWholeShare(largest.pending / total)}. USCIS publishes the count every quarter by category.`;
}

/** The queue's own questions, answered in the I-140 page's FAQ block (premium's own are in uscisWaits.ts). */
export const i140QueueFaqs = (snapshot: I140Snapshot | null) => [
  {
    q: "Why does the queue imply a longer wait than the processing time USCIS publishes?",
    a: "They measure different things. The published time looks backwards at petitions USCIS has already decided. The queue looks at the pile that's still there. When more petitions arrive than leave, as is happening with national interest waivers, the pile grows and a case filed today sits behind more work than the cases that have just finished did.",
  },
  ...(snapshot?.subtypes.length ? [{ q: "How many I-140 petitions are pending?", a: pendingAnswer(snapshot) }] : []),
  {
    q: "Can you tell me how many petitions are ahead of mine?",
    a: "No. USCIS publishes pending petitions by category but never by month of receipt, so there's no way to work out where any particular case sits in the order. The prevailing wage queue is different because DOL does publish that breakdown.",
  },
];
