/**
 * Writes what was filled into a case from DOL's record, with what a save of the person's own would also do: the
 * change log, and the calendar when a date that has deadlines changed.
 */
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { logUpdate } from "./audit";
import { scheduleCalendarSync } from "./calendarSyncHelpers";
import { recordError } from "./errorRecording";
import { createLogger } from "./logging";

const log = createLogger("saveFilled");

export async function saveFilled(
  ctx: MutationCtx,
  c: Doc<"cases">,
  patch: Partial<Doc<"cases">>,
  { datesChanged, source }: { datesChanged: boolean; source: string },
): Promise<void> {
  await ctx.db.patch(c._id, { ...patch, updatedAt: Date.now() });
  const after = await ctx.db.get(c._id);
  if (after) await logUpdate(ctx, "cases", c._id, c as Record<string, unknown>, after as Record<string, unknown>, undefined, c.userId);
  if (!datesChanged || c.calendarSyncEnabled === false) return;
  try {
    await scheduleCalendarSync(ctx, c.userId, c._id);
  } catch (error) {
    log.error("calendar sync not scheduled after a fill from DOL's record", { resourceId: c._id, error: error instanceof Error ? error.message : String(error) });
    await recordError(ctx, "mutation", source, error, { userId: c.userId, resourceId: c._id.toString() });
  }
}
