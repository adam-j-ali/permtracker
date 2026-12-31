import { api } from "@convex/_generated/api";
import { queryStatic } from "@/lib/convexStatic";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@/lib/time";

export type TimelineBoard = Awaited<ReturnType<typeof fetchTimelineBoard>>;

/** Today in Eastern time: the board's cache key, and the day an article says it read. */
export const boardDay = (): string => easternDay(Date.now());

/** The shared timelines' board, as the timelines page and an article's figures from it read it. */
export async function fetchTimelineBoard(revalidate: number) {
  // The day is only the cache key, so a new day reads a new board (the server ends the week itself). A failed first
  // read of a new day falls back to the plain board, whose key never changes and whose week names its own days.
  return queryStatic(api.communityTimelines.board, { today: boardDay() }, revalidate).catch((error: unknown) => {
    softFail("timelineBoard.fetchTimelineBoard(today)", null)(error);
    return queryStatic(api.communityTimelines.board, {}, revalidate);
  });
}
