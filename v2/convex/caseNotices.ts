/** The once each notice about a person's own case is told (lib/caseNotices.ts). */
import { v } from "convex/values";

import { internalMutation } from "./_generated/server";
import { visaIssuedNotice } from "./lib/caseNotices";
import { EARLY_REMINDER_TYPES, PERSONAL_DOC_FIELD_OF, earlyReminderKey } from "./lib/perm/deadlines/personalDocDeadlines";

/**
 * Take a case's one telling, before anything is sent: true the first time, false ever after, so a second run or a crash
 * between can't tell it twice. False too when the case no longer calls for it: it changed since the run read it. `today`
 * is the person's own day, as the run read it.
 */
export const claim = internalMutation({
  args: { caseId: v.id("cases"), key: v.string(), today: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { caseId, key, today }) => {
    const c = await ctx.db.get("cases", caseId);
    if (!c || c.deletedAt !== undefined || c.noticesTold?.includes(key) || visaIssuedNotice(c, today) !== key) return false;
    await ctx.db.patch("cases", caseId, { noticesTold: [...(c.noticesTold ?? []), key] });
    return true;
  },
});

/**
 * The same, for a passport's or an I-94's early reminder: taken for the day the document ends, false when it was told
 * for that day already or the case holds another day by now.
 */
export const claimEarlyReminder = internalMutation({
  args: { caseId: v.id("cases"), type: v.union(...EARLY_REMINDER_TYPES.map((t) => v.literal(t))), date: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { caseId, type, date }) => {
    const c = await ctx.db.get("cases", caseId);
    const key = earlyReminderKey(type, date);
    if (!c || c.deletedAt !== undefined || c[PERSONAL_DOC_FIELD_OF[type]] !== date || c.noticesTold?.includes(key)) return false;
    await ctx.db.patch("cases", caseId, { noticesTold: [...(c.noticesTold ?? []), key] });
    return true;
  },
});
