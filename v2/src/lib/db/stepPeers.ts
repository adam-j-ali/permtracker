import "server-only";

import type { ReportedGroup } from "../reportedSummary";
import { softFail } from "../softRead";
import { parseDolWaits, parsePeerSteps, premiumPeers, type StepPeersPayload } from "../stepPeersRead";
import { one } from "./client";
import { getPeerGroups } from "./reportedSummary";
import { getPremiumSpeed } from "./uscisSample";

const getStepWaits = async (): Promise<string | null> => (await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'step_waits'"))?.json ?? null;

/**
 * Everyone a road's steps can be set beside (src/lib/stepPeers.ts): the listed timelines' groups for the case's basis,
 * and for an employment road DOL's two waits and the premium I-140's newest weeks. DOL's and the premium figures are
 * left out when they can't be read: each step they'd answer simply has no comparison. Throws when the groups can't be.
 */
export async function getStepPeers(basis: ReportedGroup): Promise<StepPeersPayload> {
  const own = basis === "employment";
  const [groups, waits, premium] = await Promise.all([
    getPeerGroups(basis),
    own ? getStepWaits().catch(softFail("stepPeers.stepWaits", null)) : null,
    own ? getPremiumSpeed().catch(softFail("stepPeers.premiumSpeed", null)) : null,
  ]);
  const read = parsePeerSteps(groups);
  return { today: read?.today ?? null, steps: read?.steps ?? {}, dol: parseDolWaits(waits), premium: premiumPeers(premium) };
}
