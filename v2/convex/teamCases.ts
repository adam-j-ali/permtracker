/**
 * Who on a firm's team has each case, and whose cases a person's lists show. The rules are in lib/teamCases.ts, the
 * team itself in convex/team.ts, and all of it is closed with it.
 *
 * @module
 */
import { ConvexError, v, type Infer } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { inviterFor } from "./reminderRecipients";
import { logUpdate } from "./lib/audit";
import { getCurrentUserId } from "./lib/auth";
import { accessToCase, casesAccountOrNull, readAccountCases, verifyCaseAccess } from "./lib/caseAccount";
import { noticeOwnChange } from "./lib/caseActivityNotice";
import { isOwnCaseMarked } from "./lib/caseWhose";
import { clientInviterLabel, inviterAtStart } from "./lib/clientCaseLinks";
import { extractDeadlines, groupDeadlinesByUrgency } from "./lib/dashboardHelpers";
import { isCaseOpen } from "./lib/perm/statusTypes";
import { NOBODY } from "./lib/team";
import { caseHolder, peopleOn, teamShowOf } from "./lib/teamCases";
import { daysBetween, easternDay } from "./lib/time";
import { openTodosOf } from "./lib/todos";

/** Cases given at once: the case list's "Select all" sends every case it shows. */
const GIVE_MAX = 1_000;

const showV = v.union(v.null(), v.literal(NOBODY), v.id("users"));

const personV = v.object({ id: v.id("users"), name: v.string() });

/** A person's name on the team: their account's, or the address when it has none. */
async function nameOf(ctx: QueryCtx | MutationCtx, person: { id: Id<"users">; email?: string }): Promise<string> {
  const email = person.email ?? (await ctx.db.get("users", person.id))?.email;
  return clientInviterLabel(await inviterFor(ctx, person.id), email);
}

const named = async (ctx: QueryCtx, people: readonly { id: Id<"users">; email?: string }[]): Promise<Infer<typeof personV>[]> =>
  await Promise.all(people.map(async (p) => ({ id: p.id, name: await nameOf(ctx, p) })));

/**
 * The people the open cases can be given to, whose cases the lists show now, and which of them the reader is. With a
 * case, that case's team, whichever account the reader is working in. Null while there's no team.
 */
export const people = query({
  args: { caseId: v.optional(v.id("cases")) },
  returns: v.union(v.null(), v.object({ me: v.id("users"), show: showV, people: v.array(personV) })),
  handler: async (ctx, { caseId }) => {
    const account = caseId ? await accessToCase(ctx, await ctx.db.get("cases", caseId)) : await casesAccountOrNull(ctx);
    if (!account) return null;
    const team = await peopleOn(ctx, account.accountId);
    if (team.length === 0) return null;
    return { me: account.actorId, show: await teamShowOf(ctx, account.actorId, team), people: await named(ctx, team) };
  },
});

/** Whose cases the reader's lists show from now on: one person's, nobody's, or everyone's (null). */
export const show = mutation({
  args: { who: showV },
  returns: v.null(),
  handler: async (ctx, { who }) => {
    const userId = await getCurrentUserId(ctx);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    // Patching a field to undefined deletes it.
    if (profile) await ctx.db.patch("userProfiles", profile._id, { teamShow: who ?? undefined });
    return null;
  },
});

async function give(ctx: MutationCtx, c: Doc<"cases">, to: Id<"users"> | null): Promise<void> {
  const assignedTo = to ?? undefined;
  await ctx.db.patch("cases", c._id, { assignedTo });
  await logUpdate(ctx, "cases", c._id, c, { ...c, assignedTo });
}

/**
 * Give cases to one person on the team, or to nobody (null). A view of who does what: no date moves, and neither does a
 * case's "updated" time. The person given them is told in the app, with no name in the notice: it stays in their account
 * after they leave the team, when the case no longer opens.
 */
export const assign = mutation({
  args: { ids: v.array(v.id("cases")), to: v.union(v.null(), v.id("users")) },
  returns: v.object({ given: v.number() }),
  handler: async (ctx, { ids, to }) => {
    if (ids.length > GIVE_MAX) throw new ConvexError(`Give at most ${GIVE_MAX.toLocaleString("en-US")} cases at once.`);
    const given: Id<"cases">[] = [];
    let actorId: Id<"users"> | null = null;
    const teams = new Map<Id<"users">, Awaited<ReturnType<typeof peopleOn>>>();
    for (const id of new Set(ids)) {
      const c = await ctx.db.get("cases", id);
      const account = await verifyCaseAccess(ctx, c);
      actorId = account.actorId;
      const team = teams.get(account.accountId) ?? (await peopleOn(ctx, account.accountId));
      teams.set(account.accountId, team);
      if (to !== null && !team.some((p) => p.id === to)) throw new ConvexError("That person isn't on the team anymore.");
      // One the holder marked as their own is theirs alone, and a deleted one is nobody's.
      if (!c || c.deletedAt !== undefined || isOwnCaseMarked(c) || caseHolder(c, team) === to) continue;
      await give(ctx, c, to);
      given.push(id);
    }
    if (to !== null && actorId !== null && actorId !== to && given.length > 0) {
      const from = inviterAtStart(await nameOf(ctx, { id: actorId }));
      const one = given.length === 1;
      await noticeOwnChange(ctx, {
        userId: to,
        self: false,
        ...(one ? { caseId: given[0] } : {}),
        type: "system",
        title: one ? "A case was given to you" : `${given.length} cases were given to you`,
        message: one ? `${from} gave you a case to look after.` : `${from} gave you ${given.length} cases to look after.`,
        priority: "normal",
      });
    }
    return { given: given.length };
  },
});

/**
 * Give a to-do on a case to one person on the team, or to nobody (null). No date moves, and the person is told in the
 * app, never by email, with no case name in the notice. Reminders stay the account holder's.
 */
export const giveTodo = mutation({
  args: { caseId: v.id("cases"), noteId: v.string(), to: v.union(v.null(), v.id("users")) },
  returns: v.null(),
  handler: async (ctx, { caseId, noteId, to }) => {
    const c = await ctx.db.get("cases", caseId);
    const { accountId, actorId } = await verifyCaseAccess(ctx, c);
    const notes = c!.notes ?? [];
    const note = notes.find((n) => n.id === noteId && n.status !== "deleted");
    if (!note || c!.deletedAt !== undefined) throw new ConvexError("That to-do isn't on the case anymore.");
    if (to !== null) {
      if (!(await peopleOn(ctx, accountId)).some((p) => p.id === to)) throw new ConvexError("That person isn't on the team anymore.");
      if (isOwnCaseMarked(c!) && to !== c!.userId) throw new ConvexError("A case marked as your own has to-dos for you alone.");
    }
    if ((note.assignedTo ?? null) === to) return null;
    const given = { notes: notes.map((n) => (n.id === noteId ? { ...n, assignedTo: to ?? undefined } : n)) };
    await ctx.db.patch("cases", caseId, given);
    await logUpdate(ctx, "cases", caseId, c!, { ...c!, ...given });
    if (to !== null && to !== actorId) {
      const from = inviterAtStart(await nameOf(ctx, { id: actorId }));
      await noticeOwnChange(ctx, { userId: to, self: false, caseId, type: "system", title: "A to-do was given to you", message: `${from} gave you a to-do.`, priority: "normal" });
    }
    return null;
  },
});

const loadV = v.object({
  /** The person, or null for the cases nobody has. */
  id: v.union(v.null(), v.id("users")),
  name: v.union(v.null(), v.string()),
  open: v.number(),
  /** Deadlines and to-dos past their day, and due within the week, grouped as the dashboard's own deadlines are. */
  late: v.number(),
  thisWeek: v.number(),
});

/** The dashboard's "Who has what": each person's open cases, what's due this week and what's late. Null with no team. */
export const load = query({
  args: {},
  returns: v.union(v.null(), v.object({ show: showV, rows: v.array(loadV) })),
  handler: async (ctx) => {
    const account = await casesAccountOrNull(ctx);
    if (!account) return null;
    const team = await peopleOn(ctx, account.accountId);
    if (team.length === 0) return null;
    const rows = new Map<Id<"users"> | null, Infer<typeof loadV>>();
    for (const p of await named(ctx, team)) rows.set(p.id, { id: p.id, name: p.name, open: 0, late: 0, thisWeek: 0 });
    rows.set(null, { id: null, name: null, open: 0, late: 0, thisWeek: 0 });
    const today = easternDay();
    const count = (who: Id<"users"> | null, days: { daysUntil: number }[]) => {
      const row = rows.get(who)!;
      const due = groupDeadlinesByUrgency(days);
      row.late += due.overdue.length;
      row.thisWeek += due.thisWeek.length;
    };
    for (const c of (await readAccountCases(ctx, account)).cases) {
      if (!isCaseOpen(c)) continue;
      const holder = caseHolder(c, team);
      rows.get(holder)!.open += 1;
      count(holder, extractDeadlines(c, today));
      // A to-do counts for the person it's given to, and one given to nobody here for whoever has the case.
      for (const t of openTodosOf(c)) count(team.find((p) => p.id === t.assignedTo)?.id ?? holder, [{ daysUntil: daysBetween(today, t.day) }]);
    }
    const unheld = rows.get(null)!;
    if (unheld.open === 0 && unheld.late === 0 && unheld.thisWeek === 0) rows.delete(null);
    return { show: await teamShowOf(ctx, account.actorId, team), rows: [...rows.values()] };
  },
});
