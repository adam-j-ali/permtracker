import "server-only";

import type { ReportedGroup } from "../reportedSummary";
import { softFail } from "../softRead";
import { parseDolWaits, parsePeerSteps, parseRecruitmentWaits, premiumPeers, type StepPeersPayload } from "../stepPeersRead";
import { one } from "./client";
import { getPeerGroups } from "./reportedSummary";
import { getPremiumSpeed } from "./uscisSample";

const getWaits = async (key: "step_waits" | "recruitment_waits"): Promise<string | null> => (await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = ?", [key]))?.json ?? null;

/**
 * Everyone a road's steps can be set beside (src/lib/stepPeers.ts): the listed timelines' groups for the case's basis,
 * and for an employment road DOL's two waits, recruitment's, and the premium I-140's newest weeks. Those are
 * left out when they can't be read: each step they'd answer simply has no comparison. Throws when the groups can't be.
 */
export async function getStepPeers(basis: ReportedGroup): Promise<StepPeersPayload> {
  const own = basis === "employment";
  const [groups, waits, recruitment, premium] = await Promise.all([
    getPeerGroups(basis),
    own ? getWaits("step_waits").catch(softFail("stepPeers.stepWaits", null)) : null,
    own ? getWaits("recruitment_waits").catch(softFail("stepPeers.recruitmentWaits", null)) : null,
    own ? getPremiumSpeed().catch(softFail("stepPeers.premiumSpeed", null)) : null,
  ]);
  const read = parsePeerSteps(groups);
  return { today: read?.today ?? null, steps: read?.steps ?? {}, dol: parseDolWaits(waits), recruitment: parseRecruitmentWaits(recruitment), premium: premiumPeers(premium) };
}
