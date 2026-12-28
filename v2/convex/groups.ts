/**
 * A case list's groups (lib/groups.ts): the names in an account, and putting cases into one or taking them out. A
 * colleague on a firm's team does both, on the cases they can see.
 *
 * @module
 */
import { ConvexError, v } from "convex/values";

import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { logUpdate } from "./lib/audit";
import { accessToCase, casesAccountOrNull, readAccountCases, shows, verifyCaseAccess } from "./lib/caseAccount";
import { accountGroups, groupCounts, groupKey, groupsOf, groupsToStore, type AccountGroups } from "./lib/groups";
import { readUserCases } from "./lib/userCases";

/** Cases changed at once: the case list's "Select all" sends every case it shows. */
const CHANGE_MAX = 1_000;

/**
 * The groups of the account the reader's lists show, each with its count. With a case, the groups of that case's
 * account, whichever the reader is working in.
 */
export const names = query({
  args: { caseId: v.optional(v.id("cases")) },
  returns: v.array(v.object({ name: v.string(), count: v.number() })),
  handler: async (ctx, { caseId }) => {
    const account = caseId ? await accessToCase(ctx, await ctx.db.get("cases", caseId)) : await casesAccountOrNull(ctx);
    return account ? groupCounts((await readAccountCases(ctx, account)).cases) : [];
  },
});

/** Put cases into a group, or take them out of one. No date moves, and neither does a case's "updated" time. */
export const change = mutation({
  args: { ids: v.array(v.id("cases")), add: v.optional(v.string()), remove: v.optional(v.string()) },
  returns: v.object({ changed: v.number(), full: v.number() }),
  handler: async (ctx, { ids, add, remove }) => {
    if (ids.length > CHANGE_MAX) throw new ConvexError(`Change at most ${CHANGE_MAX.toLocaleString("en-US")} cases at once.`);
    const read = new Map<Id<"users">, AccountGroups>();
    let changed = 0;
    let full = 0;
    for (const id of new Set(ids)) {
      const c = await ctx.db.get("cases", id);
      const account = await verifyCaseAccess(ctx, c);
      if (!c || c.deletedAt !== undefined || c.isSample === true) continue;
      const held = groupsOf(c);
      const without = remove === undefined ? held : held.filter((g) => groupKey(g) !== groupKey(remove));
      const names = read.get(account.accountId) ?? accountGroups((await readUserCases(ctx, account.accountId)).cases, (other) => shows(account, other));
      read.set(account.accountId, names);
      const next = groupsToStore(add === undefined ? without : [...without, add], held, names);
      if (!next.ok) {
        // Of several, one already full is skipped and counted; a name nobody can use stops the lot.
        if (!next.caseFull || ids.length === 1) throw new ConvexError(next.message);
        full += 1;
        continue;
      }
      if (next.groups.length === held.length && next.groups.every((g, i) => g === held[i])) continue;
      await ctx.db.patch("cases", c._id, { tags: next.groups });
      await logUpdate(ctx, "cases", c._id, c, { ...c, tags: next.groups });
      changed += 1;
    }
    return { changed, full };
  },
});
