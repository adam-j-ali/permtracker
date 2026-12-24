/** Whether the National Visa Center notice is on, and the once a step a case that it's told (lib/nvcDayNotice.ts). */
import { v } from "convex/values";

import { nvcWaitOf } from "../src/lib/nvcOwnDay";
import { internalMutation, internalQuery, query } from "./_generated/server";
import { nvcDayNoticeOpen, nvcStepValidator, nvcWaitingValidator } from "./lib/nvcDayNotice";
import { easternDay } from "./lib/time";
import { readUserCases } from "./lib/userCases";

/** Settings shows the switch only while the notice can come. */
export const isOpen = query({ args: {}, returns: v.boolean(), handler: async () => nvcDayNoticeOpen() });

/** How many of an account's own cases wait on each step, for its weekly summary. */
export const waitingFor = internalQuery({
  args: { userId: v.id("users") },
  returns: nvcWaitingValidator,
  handler: async (ctx, { userId }) => {
    const n = { cases: 0, documents: 0 };
    const today = easternDay();
    for (const c of (await readUserCases(ctx, userId)).cases) {
      const wait = c.isSample ? null : nvcWaitOf(c, today);
      if (wait) n[wait.key]++;
    }
    return n;
  },
});

/**
 * Take a case's one notice for a step, before anything is sent: true the first time, false ever after, so a second run
 * or a crash between can't tell it twice. False too when the case stopped waiting on that step since it was read.
 */
export const claim = internalMutation({
  args: { caseId: v.id("cases"), step: nvcStepValidator },
  returns: v.boolean(),
  handler: async (ctx, { caseId, step }) => {
    const c = nvcDayNoticeOpen() ? await ctx.db.get(caseId) : null;
    if (!c || c.deletedAt !== undefined || c.nvcDaysTold?.includes(step) || nvcWaitOf(c, easternDay())?.key !== step) return false;
    await ctx.db.patch(caseId, { nvcDaysTold: [...(c.nvcDaysTold ?? []), step] });
    return true;
  },
});
