/**
 * Ticking a to-do (a dated note, lib/todos.ts) from the dashboard and the case page, and undoing it. Adding and editing
 * one is the case's own note list (cases.update).
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { verifyOwnership } from "./lib/auth";
import { rateLimiter } from "./rateLimitConfig";
import { todoRemindersOpen } from "./lib/todos";

export const setDone = mutation({
  args: { caseId: v.id("cases"), noteId: v.string(), done: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const caseDoc = await ctx.db.get(args.caseId);
    await verifyOwnership(ctx, caseDoc, "case");
    await rateLimiter.limit(ctx, "caseUpdate", { key: caseDoc!.userId, throws: true });
    const notes = caseDoc!.notes ?? [];
    const note = notes.find((n) => n.id === args.noteId);
    if (!note || note.status === "deleted" || caseDoc!.deletedAt !== undefined) throw new ConvexError("That to-do isn't on the case anymore.");
    const status = args.done ? ("done" as const) : ("pending" as const);
    if (note.status === status) return null;
    await ctx.db.patch(args.caseId, { notes: notes.map((n) => (n.id === args.noteId ? { ...n, status } : n)), updatedAt: Date.now() });
    return null;
  },
});

/** Whether to-dos are emailed and put on calendar addresses yet, so Settings offers their switches only then. */
export const remindersOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => todoRemindersOpen(),
});
