import { IntentLink } from "@/components/ui/intent-link";

import { EbSplit } from "@/components/queue/EbSplit";
import { getEbSplit } from "@/lib/db/ebSplit";
import { softFail } from "@/lib/softRead";

/**
 * How many PERM jobs in DOL's line meet the EB-2 bar, live, inside an article:
 * the split /perm-queue draws, from each job's own wage request
 * (scripts/build_eb_split.py). What the jobs could file, never what they did.
 */
export async function EbSplitNow() {
  const split = await getEbSplit().catch(softFail("EbSplitNow.getEbSplit", null));
  if (!split) {
    return (
      <p>
        The live split is unavailable for the moment.{" "}
        <IntentLink href="/perm-queue" className="link">
          The PERM queue page
        </IntentLink>{" "}
        carries it.
      </p>
    );
  }
  return (
    <div className="not-prose my-8">
      <EbSplit split={split} titled={false} />
    </div>
  );
}
