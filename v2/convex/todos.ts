/**
 * Ticking a to-do (a dated note, lib/todos.ts) from the dashboard and the case page, and undoing it. Adding and editing
 * one is the case's own note list (cases.update).
 */
import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { logUpdate } from "./lib/audit";
import { verifyCaseAccess } from "./lib/caseAccount";
import { rateLimiter } from "./rateLimitConfig";

export const setDone = mutation({
  args: { caseId: v.id("cases"), noteId: v.string(), done: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const caseDoc = await ctx.db.get(args.caseId);
    const { actorId } = await verifyCaseAccess(ctx, caseDoc);
    await rateLimiter.limit(ctx, "caseUpdate", { key: actorId, throws: true });
    const notes = caseDoc!.notes ?? [];
    const note = notes.find((n) => n.id === args.noteId);
    if (!note || note.status === "deleted" || caseDoc!.deletedAt !== undefined) throw new ConvexError("That to-do isn't on the case anymore.");
    const status = args.done ? ("done" as const) : ("pending" as const);
    if (note.status === status) return null;
    const ticked = { notes: notes.map((n) => (n.id === args.noteId ? { ...n, status } : n)), updatedAt: Date.now() };
    await ctx.db.patch(args.caseId, ticked);
    await logUpdate(ctx, "cases", args.caseId, caseDoc!, { ...caseDoc!, ...ticked });
    return null;
  },
});
