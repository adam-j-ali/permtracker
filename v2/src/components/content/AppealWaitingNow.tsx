import Link from "next/link";

import { StageLadderTable } from "@/components/rfi/StageLadder";
import { getReviewStages } from "@/lib/db/rfi";
import { softFail } from "@/lib/softRead";

/**
 * Who's waiting at each appeal step, inside the appeal guide, read when the page renders: the RFI, audit and appeal
 * page's own table, narrowed to the appeal's steps, so no figure is typed into the article.
 */
const APPEAL_STAGES = ["RECONSIDERATION APPEALS", "NORD ISSUED", "REQUEST FOR REVIEW", "BALCA APPEALS"];

export async function AppealWaitingNow() {
  const stages = await getReviewStages().catch(softFail("AppealWaitingNow.getReviewStages", null));
  const waiting = stages?.filter((s) => APPEAL_STAGES.includes(s.status.toUpperCase())) ?? [];
  if (waiting.length === 0) {
    return (
      <p>
        The live figures are unavailable for the moment. The{" "}
        <Link href="/perm-rfi-audit#step-by-step" className="link">
          RFI, audit and appeal page
        </Link>{" "}
        carries them.
      </p>
    );
  }
  return (
    <div className="not-prose my-6">
      <StageLadderTable stages={waiting} />
    </div>
  );
}
