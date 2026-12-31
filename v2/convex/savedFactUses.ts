/**
 * A person's yes or no to each new use of facts they already saved (lib/savedFactUses.ts holds the rule): what the
 * question inside a feature and the switches in Settings read, and the one write behind both.
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { accountFirm } from "./lib/accountFirm";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { scheduleCalendarSyncBulk } from "./lib/calendarSyncHelpers";
import { slotsForPreference } from "./lib/calendarTypes";
import { countsFacts } from "./lib/countedFacts";
import { allowsUse, asksUse, COUNTED_USES, namedIn, SAVED_FACT_USES, savedFactUseOpen, savedFactUseValidator, USCIS_APPOINTMENTS, type SavedFactUse } from "./lib/savedFactUses";
import { readUserCases } from "./lib/userCases";

/** The uses that put days on an outside calendar, by the events those days make. */
const CALENDAR_OF: Partial<Record<SavedFactUse, string[]>> = {
  opt: slotsForPreference("calendarSyncOpt"),
  n400: slotsForPreference("calendarSyncN400"),
  // Its events share their two calendar switches with the I-485's and the consulate's, which stay.
  appointments: USCIS_APPOINTMENTS.map((a) => a.slot),
};

/** Every use that's switched on, whether this account allows it, and whether it may still be asked. */
export const mine = query({
  args: {},
  returns: v.array(v.object({ use: savedFactUseValidator, on: v.boolean(), ask: v.boolean() })),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    const user = userId ? await ctx.db.get("users", userId) : null;
    if (!user || user.deletedAt) return [];
    // The firm's name is a choice only for an account that holds a firm's page.
    const firm = savedFactUseOpen("firmName") && (await accountFirm(ctx, user)) !== null;
    // Days for the public figures, and a person's own beside them, are a choice only for an account whose cases count in
    // them: a no to those stands.
    const profile = COUNTED_USES.some(savedFactUseOpen) ? await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", user._id)).unique() : null;
    const counts = countsFacts({ user, profile });
    const offered = { firmName: firm, ...Object.fromEntries(COUNTED_USES.map((use) => [use, counts])) } as Partial<Record<SavedFactUse, boolean>>;
    return SAVED_FACT_USES.filter((use) => savedFactUseOpen(use) && offered[use] !== false).map((use) => ({ use, on: allowsUse(user, use), ask: asksUse(user, use) }));
  },
});

/** One use's answer, kept with the policy version that names it. A no takes the days it had sent off Google Calendar. */
export const answer = mutation({
  args: { use: savedFactUseValidator, yes: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { use, yes }) => {
    const userId = await getCurrentUserId(ctx);
    const user = await ctx.db.get("users", userId);
    if (!user || !savedFactUseOpen(use)) return null;
    const was = allowsUse(user, use);
    await ctx.db.patch("users", userId, {
      savedFactUses: { ...user.savedFactUses, [use]: { yes, at: Date.now(), version: namedIn(use) } },
    });
    const calendar = CALENDAR_OF[use];
    if (was && !yes && calendar) {
      await ctx.scheduler.runAfter(0, internal.googleCalendarActions.bulkDeleteEventsByType, { userId, eventSchemaFields: calendar });
    }
    // A yes sends the appointments already saved, since nothing else may change on those cases before the day.
    if (!was && yes && use === "appointments") {
      const { cases } = await readUserCases(ctx, userId);
      const holding = cases.filter((c) => !c.isSample && c.calendarSyncEnabled !== false && USCIS_APPOINTMENTS.some((a) => c.caseBasis === a.basis && !!c[a.field]));
      await scheduleCalendarSyncBulk(ctx, userId, holding.map((c) => c._id));
    }
    return null;
  },
});
