/**
 * The whole lists the server-paged routes page over, each read once per window per server copy (ListCache). The
 * reads themselves are the lists' own, unchanged: nothing new reaches the database. One module, so a test can start
 * every cache empty.
 */
import "server-only";

// The stage feed's row ceiling: the page imports the same value.
import { STAGE_FEED_MAX } from "@/app/api/stage-cases/limits";
import { mergeChangeDays, type ChangeRangeFeed } from "@/lib/changeFeedRange";
import { CHANGE_PROGRAMS, type ChangeProgram } from "@/lib/changeProgram";
import { DAY_ROW_CAP, getChangeDay, type ChangeDayFeed } from "@/lib/db/changes";
import type { DecidedFeed } from "@/lib/db/decidedDays";
import type { UnifiedSearchResult } from "@/lib/db/unifiedSearch";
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

/**
 * A day of observed changes. A past day can't gain events, so it's kept a day; today's ten minutes, as the edge
 * cache held them.
 */
const pastDays = new ListCache<ChangeDayFeed>(86_400_000, 60);
const todaysDays = new ListCache<ChangeDayFeed>(600_000, 2);

export function wholeChangeDay(date: string, today: string): Promise<ChangeDayFeed> {
  return (date >= today ? todaysDays : pastDays).get(date, async () => {
    // A date the calendar doesn't hold (Feb 31) has no bounds: an empty day, said in words by the page.
    const day = await getChangeDay(date, DAY_ROW_CAP);
    return (
      day ?? {
        date,
        changes: [],
        total: 0,
        byProgram: Object.fromEntries(CHANGE_PROGRAMS.map((p) => [p, 0])) as Record<ChangeProgram, number>,
        transitions: [],
        expiriesExcluded: 0,
        bulkExcluded: 0,
      }
    );
  });
}

/** The days of a range merged once, so a reader paging through it keeps one list (and one sorted view). */
const ranges = new ListCache<ChangeRangeFeed>(600_000, 32);

export function wholeChangeRange(dates: readonly string[], today: string): Promise<ChangeRangeFeed> {
  return ranges.get(dates.join(","), async () => {
    const days = await Promise.all(dates.map((d) => wholeChangeDay(d, today)));
    const merged = mergeChangeDays(days);
    if (!merged) throw new Error("a change range needs a day");
    return merged;
  });
}

/** A decided feed, an hour: the quarterly files behind it change four times a year. */
const decidedFeeds = new ListCache<DecidedFeed>(3_600_000, 32);

export function wholeDecidedFeed(key: string, load: () => Promise<DecidedFeed>): Promise<DecidedFeed> {
  return decidedFeeds.get(key, load);
}

/**
 * A case search's answer (at most 1,000 rows), fifteen minutes, as the edge cache held it. An answer missing a part
 * of the record that failed to read isn't kept: the next page asks that part again.
 */
const searches = new ListCache<UnifiedSearchResult>(900_000, 64);

export async function wholeSearch(key: string, load: () => Promise<UnifiedSearchResult>): Promise<UnifiedSearchResult> {
  const result = await searches.get(key, load);
  if (result.unread.length > 0) searches.delete(key);
  return result;
}

export function resetWholeListsForTests(): void {
  searches.clear();
  entityKinds.clear();
  stages.clear();
  pastDays.clear();
  todaysDays.clear();
  ranges.clear();
  decidedFeeds.clear();
}
