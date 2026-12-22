/**
 * Whether each block-news pass ran: the emails about one block, the daily email, browser notifications and Telegram.
 * The server's load asks for a pass (`askPass`), and the pass says it finished (`notePass`), whether or not anyone was
 * owed news. A pass asked for and never finished is one that died, and the morning report says so
 * (`latePasses` in convex/lib/newsPasses.ts). One row a pass, times only.
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation, type ActionCtx, type MutationCtx } from "./_generated/server";
import { createLogger } from "./lib/logging";
import type { NewsPass } from "./lib/newsPasses";

const log = createLogger("NewsPasses");

const passValidator = v.union(v.literal("load"), v.literal("email"), v.literal("daily"), v.literal("push"), v.literal("telegram"));

const rowOf = (ctx: MutationCtx, pass: NewsPass) => ctx.db.query("newsPasses").withIndex("by_pass", (q) => q.eq("pass", pass)).unique();

/** A pass was scheduled. One still waiting keeps its first asking, so a load a few hours later can't hide a dead one. */
export async function askPass(ctx: MutationCtx, pass: NewsPass): Promise<void> {
  const now = Date.now();
  const row = await rowOf(ctx, pass);
  if (!row) await ctx.db.insert("newsPasses", { pass, askedAt: now });
  else if (row.ranAt !== undefined && row.ranAt >= row.askedAt) await ctx.db.patch(row._id, { askedAt: now });
}

/** The server's block counts arrived: asked for and done at once, so its age is the feed's. */
export async function noteLoad(ctx: MutationCtx): Promise<void> {
  const now = Date.now();
  const row = await rowOf(ctx, "load");
  if (!row) await ctx.db.insert("newsPasses", { pass: "load", askedAt: now, ranAt: now });
  else await ctx.db.patch(row._id, { askedAt: now, ranAt: now });
}

export const ran = internalMutation({
  args: { pass: passValidator },
  returns: v.null(),
  handler: async (ctx, { pass }) => {
    const row = await rowOf(ctx, pass);
    // Written once per asking: many blocks' sends finish within a second of each other.
    if (row && (row.ranAt === undefined || row.ranAt < row.askedAt)) await ctx.db.patch(row._id, { ranAt: Date.now() });
    return null;
  },
});

/** A pass finished. Never throws: a stamp that can't be written mustn't undo a run whose messages went. */
export async function notePass(ctx: Pick<ActionCtx, "runMutation">, pass: NewsPass): Promise<void> {
  try {
    await ctx.runMutation(internal.newsPasses.ran, { pass });
  } catch (error) {
    log.error("the pass's stamp wasn't written", { pass, error: error instanceof Error ? error.message : String(error) });
  }
}
