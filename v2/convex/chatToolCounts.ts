/**
 * Which of the assistant's tools are called, how often, and how many fail: a counter per Eastern day and tool, for
 * the admin page. Counted as a reply is saved (conversationMessages.ts), so the admin page never reads a
 * conversation.
 *
 * Counters only: no person, conversation, question, argument, result, error text or time of day, and the tool's name
 * is one of ours (lib/chatTools.ts), so nothing here is personal data.
 */

import { v } from "convex/values";

import { query, type MutationCtx } from "./_generated/server";
import { requireAdmin } from "./lib/admin";
import { countedTool } from "./lib/chatTools";
import { easternDay } from "./lib/time";

type Counts = { called: number; failed: number; declined: number };

async function add(ctx: MutationCtx, tool: string, by: Counts): Promise<void> {
  const day = easternDay(Date.now());
  const row = await ctx.db
    .query("chatToolDays")
    .withIndex("by_day_and_tool", (q) => q.eq("day", day).eq("tool", tool))
    .unique();
  if (row) await ctx.db.patch(row._id, { called: row.called + by.called, failed: row.failed + by.failed, declined: row.declined + by.declined });
  else await ctx.db.insert("chatToolDays", { day, tool, ...by });
}

/** One saved reply's calls. A call still waiting for the person's yes counts as called; how it ended comes later. */
export async function countToolCalls(ctx: MutationCtx, calls: readonly { tool: string; status?: "pending" | "success" | "error" }[]): Promise<void> {
  const sums = new Map<string, Counts>();
  for (const c of calls) {
    const tool = countedTool(c.tool);
    const had = sums.get(tool) ?? { called: 0, failed: 0, declined: 0 };
    had.called += 1;
    if (c.status === "error") had.failed += 1;
    sums.set(tool, had);
  }
  for (const [tool, by] of sums) await add(ctx, tool, by);
}

/** How a call that waited for the person's yes ended: it failed, or they said no. One that worked is counted already. */
export async function countToolAnswer(ctx: MutationCtx, tool: string, status: "pending" | "success" | "error", result: string): Promise<void> {
  if (status !== "error") return;
  let declined = false;
  try {
    declined = (JSON.parse(result) as { denied?: unknown } | null)?.denied === true;
  } catch {
    // Not JSON: a failure's own words.
  }
  await add(ctx, countedTool(tool), { called: 0, failed: declined ? 0 : 1, declined: declined ? 1 : 0 });
}

const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** A month of every tool, with room to spare. */
const ADMIN_READ = 3000;

/** Each tool's counts since an Eastern day, the most called first. For the admin only. */
export const forAdmin = query({
  args: { since: v.string() },
  returns: v.object({
    since: v.string(),
    rows: v.array(v.object({ tool: v.string(), called: v.number(), failed: v.number(), declined: v.number() })),
  }),
  handler: async (ctx, { since }) => {
    await requireAdmin(ctx);
    if (!ISO_DAY_RE.test(since)) throw new Error("since must be a day, YYYY-MM-DD");
    const sums = new Map<string, Counts>();
    for (const r of await ctx.db.query("chatToolDays").withIndex("by_day_and_tool", (q) => q.gte("day", since)).take(ADMIN_READ)) {
      const had = sums.get(r.tool) ?? { called: 0, failed: 0, declined: 0 };
      sums.set(r.tool, { called: had.called + r.called, failed: had.failed + r.failed, declined: had.declined + r.declined });
    }
    return {
      since,
      rows: [...sums].map(([tool, c]) => ({ tool, ...c })).sort((a, b) => b.called - a.called || a.tool.localeCompare(b.tool)),
    };
  },
});
