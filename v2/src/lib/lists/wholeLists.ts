/**
 * The whole lists the server-paged routes page over, each read once per window per server copy (ListCache). The
 * reads themselves are the lists' own, unchanged: nothing new reaches the database. One module, so a test can start
 * every cache empty.
 */
import "server-only";

// The stage feed's row ceiling: the page imports the same value.
import { STAGE_FEED_MAX } from "@/app/api/stage-cases/limits";
import { getStageHistory } from "@/lib/db/rfi";
import { getSweepCoverage } from "@/lib/db/sweepCoverage";
import { fetchAllEntitiesServer } from "@/lib/entitySeed";
import type { EntityKind, EntityRow } from "@/lib/entityPayload";
import { softFail } from "@/lib/softRead";

import { ListCache } from "./listCache";

/** Each entity kind, an hour: the quarterly files behind it change four times a year. */
const entityKinds = new ListCache<EntityRow[]>(3_600_000, 3);

export function wholeEntityKind(kind: EntityKind): Promise<EntityRow[]> {
  return entityKinds.get(kind, () => fetchAllEntitiesServer(kind));
}

export interface StageRead {
  history: Awaited<ReturnType<typeof getStageHistory>>;
  /** The day of the sweep that confirmed these statuses, or null when it couldn't be read. */
  asOf: string | null;
}

/** Each stage, an hour: the record moves with the daily sweep. */
const stages = new ListCache<StageRead>(3_600_000, 16);

export function wholeStage(status: string): Promise<StageRead> {
  return stages.get(status, async () => {
    const [history, sweep] = await Promise.all([
      getStageHistory(status, STAGE_FEED_MAX),
      getSweepCoverage().catch(softFail("api/stage-cases/route.getSweepCoverage", null)),
    ]);
    return { history, asOf: sweep?.finishedOn ?? null };
  });
}

export function resetWholeListsForTests(): void {
  entityKinds.clear();
  stages.clear();
}
