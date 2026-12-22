/**
 * A person's yes or no to each new use of facts they already saved (lib/savedFactUses.ts holds the rule): what the
 * question inside a feature and the switches in Settings read, and the one write behind both.
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { accountFirm } from "./lib/accountFirm";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { slotsForPreference, type CalendarSyncPreference } from "./lib/calendarTypes";
import { SAVED_FACTS_VERSION } from "./lib/policyConsent";
import { allowsUse, asksUse, SAVED_FACT_USES, savedFactUseOpen, savedFactUseValidator, type SavedFactUse } from "./lib/savedFactUses";

/** The uses that put days on an outside calendar, by the calendar switch those days follow. */
const CALENDAR_OF: Partial<Record<SavedFactUse, CalendarSyncPreference>> = { opt: "calendarSyncOpt", n400: "calendarSyncN400" };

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
    return SAVED_FACT_USES.filter((use) => savedFactUseOpen(use) && (use !== "firmName" || firm)).map((use) => ({ use, on: allowsUse(user, use), ask: asksUse(user, use) }));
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
      savedFactUses: { ...user.savedFactUses, [use]: { yes, at: Date.now(), version: SAVED_FACTS_VERSION } },
    });
    const calendar = CALENDAR_OF[use];
    if (was && !yes && calendar) {
      await ctx.scheduler.runAfter(0, internal.googleCalendarActions.bulkDeleteEventsByType, { userId, eventSchemaFields: slotsForPreference(calendar) });
    }
    return null;
  },
});
