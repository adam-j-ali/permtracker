/**
 * Which of a firm's team has each case (`cases.assignedTo`), and whose cases a person's lists show
 * (`userProfiles.teamShow`): one choice the case list, the dashboard, the calendar and the timeline all follow.
 *
 * - A case is the account holder's or one colleague's. A new one goes to whoever adds it, and one the holder marked as
 *   their own is always theirs.
 * - Who has a case is read against the team as it is now (`caseHolder`), so a colleague who left has none and their
 *   cases show as nobody's, without a write to each.
 * - All of it is nothing until a colleague has joined, and while TEAM_OPEN is off (./team.ts).
 *
 * @module
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { readAccountCases, type CaseAccount } from "./caseAccount";
import { isOwnCaseMarked } from "./caseWhose";
import { NOBODY, teamOpen, type TeamShow } from "./team";
import { teamOf } from "./teamStore";
import { openTodosOf, type Todo } from "./todos";
import type { UserCasesRead } from "./userCases";

/** The people a firm's cases can be given to: the account holder, then each colleague in. Empty until one has joined. */
export async function peopleOn(ctx: QueryCtx | MutationCtx, firmId: Id<"users">): Promise<{ id: Id<"users">; email?: string }[]> {
  if (!teamOpen()) return [];
  const joined = (await teamOf(ctx, firmId)).flatMap((r) => (r.state === "member" && r.memberId ? [{ id: r.memberId, email: r.email }] : []));
  return joined.length > 0 ? [{ id: firmId }, ...joined] : [];
}

/** Who has the case, of the people on the team now; null when nobody does. */
export function caseHolder(c: Doc<"cases">, people: readonly { id: Id<"users"> }[]): Id<"users"> | null {
  if (isOwnCaseMarked(c)) return c.userId;
  return people.find((p) => p.id === c.assignedTo)?.id ?? null;
}

/** The person's choice of whose cases to see, while it still names somebody on the team. */
export async function teamShowOf(ctx: QueryCtx | MutationCtx, actorId: Id<"users">, people: readonly { id: Id<"users"> }[]): Promise<TeamShow> {
  if (people.length === 0) return null;
  const show = (
    await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", actorId))
      .first()
  )?.teamShow;
  return show !== undefined && (show === NOBODY || people.some((p) => p.id === show)) ? show : null;
}

type Person = Awaited<ReturnType<typeof peopleOn>>[number];

/** Whether a list shows a case, by whose cases the person chose to see, and the team it was read against. */
export async function shownBy(ctx: QueryCtx, account: CaseAccount): Promise<{ people: Person[]; show: TeamShow; keeps: (c: Doc<"cases">) => boolean }> {
  const people = await peopleOn(ctx, account.accountId);
  const show = await teamShowOf(ctx, account.actorId, people);
  return { people, show, keeps: (c) => show === null || (caseHolder(c, people) ?? NOBODY) === show };
}

export interface ShownCases extends UserCasesRead {
  /** Every case of the account the person may see, the ones their choice leaves out included: what a row is named by. */
  held: Doc<"cases">[];
  people: Person[];
  /** To-dos given to the person whose cases are shown, on cases that aren't theirs: lists count them too. */
  others: { c: Doc<"cases">; todos: Todo[] }[];
}

/** The cases a list shows: the account's, less any the person's choice of whose to see leaves out. */
export async function readShownCases(ctx: QueryCtx, account: CaseAccount): Promise<ShownCases> {
  const read = await readAccountCases(ctx, account);
  const { people, show, keeps } = await shownBy(ctx, account);
  const others = read.cases.filter((c) => !keeps(c)).flatMap((c) => {
    const todos = openTodosOf(c).filter((t) => t.assignedTo === show);
    return todos.length > 0 ? [{ c, todos }] : [];
  });
  return { ...read, cases: read.cases.filter(keeps), held: read.cases, people, others };
}

/** What a case added by this person starts with: on a team, it's theirs. */
export async function givenToWhoeverAdds(ctx: MutationCtx, account: Pick<CaseAccount, "accountId" | "actorId">): Promise<Pick<Doc<"cases">, "assignedTo">> {
  return (await peopleOn(ctx, account.accountId)).length > 0 ? { assignedTo: account.actorId } : {};
}
