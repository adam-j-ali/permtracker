/**
 * A change to a case told in the app and never by email: making, changing or deleting it (perm_flow.md, Notifications:
 * "notifies whenever make a case, update a case, delete a case"), or something a colleague gave the person. The
 * person's own act arrives read, so it's kept in the bell's list without ringing it; anyone else's still rings.
 * The sample case is demo data and never notifies. A change DOL or USCIS makes is caseChangeNotice.ts's, which may
 * still email.
 */
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { DELETED_CASE_DAYS } from "./deletedCases";

/** What a deletion notice adds: where a deleted case can be brought back, and for how long (convex/caseRestore.ts). */
export const DELETED_KEPT_LINE = `Settings keeps deleted cases for ${DELETED_CASE_DAYS} days under Recently deleted, where they can be restored.`;

export interface OwnChangeNotice {
  userId: Id<"users">;
  /** Left out for a deleted case: the notice outlives it, and the case's own notices go with it. */
  caseId?: Id<"cases">;
  /** The colleague who made it (convex/team.ts), named to the account holder; null when they made it themselves. */
  by?: { email: string } | null;
  /** The recipient did this themselves, so there's nothing to tell them about: the notice arrives read. */
  self: boolean;
  type: "status_change" | "system";
  title: string;
  message: string;
  priority: "low" | "normal";
}

/** How long a burst of saves to one case folds into one notice: setup's answers raised one each (Dec 20 2026). */
export const OWN_CHANGE_FOLD_MS = 10 * 60_000;

/**
 * Raise the notice, in the app only. A save to a case that already has a notice of the same kind and the same read
 * state from the last few minutes updates that notice instead of adding another, so a run of answers reads as one change.
 */
export async function noticeOwnChange(ctx: MutationCtx, n: OwnChangeNotice): Promise<Id<"notifications">> {
  const now = Date.now();
  const message = n.by ? `${n.message} By ${n.by.email}.` : n.message;
  if (n.caseId) {
    const recent = await ctx.db
      .query("notifications")
      .withIndex("by_case_id", (q) => q.eq("caseId", n.caseId))
      .order("desc")
      .take(5);
    const same = recent.find((r) => r.userId === n.userId && r.isRead === n.self && r.title === n.title && now - r.createdAt < OWN_CHANGE_FOLD_MS);
    if (same) {
      await ctx.db.patch(same._id, { message, priority: n.priority, updatedAt: now });
      return same._id;
    }
  }
  return ctx.db.insert("notifications", {
    userId: n.userId,
    ...(n.caseId ? { caseId: n.caseId } : {}),
    type: n.type,
    title: n.title,
    message,
    priority: n.priority,
    isRead: n.self,
    ...(n.self ? { readAt: now } : {}),
    own: true,
    emailSent: false,
    createdAt: now,
    updatedAt: now,
  });
}

/** A save's own stamps, never a change the person made. */
const NOT_A_CHANGE = new Set(["_id", "_creationTime", "updatedAt"]);

/** The fields a save changed: every key on either side whose value differs, a removed field included. */
export function changedCaseFields(before: object, after: object): string[] {
  const a = before as Record<string, unknown>;
  const b = after as Record<string, unknown>;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => !NOT_A_CHANGE.has(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();
}

/** "Notice Co, Second Co and 2 more": the cases a bulk notice names, at most three. */
export function namedCases(labels: string[]): string {
  const shown = labels.slice(0, 3);
  const more = labels.length - shown.length;
  if (more > 0) return `${shown.join(", ")} and ${more} more`;
  if (shown.length < 2) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}
