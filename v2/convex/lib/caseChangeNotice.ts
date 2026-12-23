/**
 * One saved case's change, told to its owner: an in-app notification, and the status-change email when their
 * preferences ask for it. Shared by the two things that see a saved case move: DOL's live status
 * (convex/appCaseWatch.ts) and the person's own USCIS account read by the extension (convex/uscisAccountReads.ts), so
 * both raise the same alert the same way.
 */
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { buildUserNotificationPrefs, shouldSendEmail } from "./notificationHelpers";
import { emailStamp } from "./time";
import { givenNameOf } from "./caseLabel";
import { titleForCase } from "./caseNameInTitles";

export interface CaseNotice {
  title: string;
  message: string;
  previousStatus: string;
  newStatus: string;
  /** A final word (a decision) is raised as high priority. */
  isFinal: boolean;
  changeType: "stage" | "progress";
  /** False when the caller knows the owner already hears about this another way. */
  email: boolean;
  dolDecision?: { decidedOn: string };
  /** The number the change is on, when it isn't the case's own DOL number (an H-1B's LCA). */
  caseNumber?: string;
}

export async function raiseCaseNotice(ctx: MutationCtx, caseDoc: Doc<"cases">, n: CaseNotice): Promise<{ emailed: boolean }> {
  const now = Date.now();
  const notificationId = await ctx.db.insert("notifications", {
    userId: caseDoc.userId,
    caseId: caseDoc._id,
    type: "status_change",
    title: titleForCase(n.title, caseDoc),
    message: n.message,
    priority: n.isFinal ? "high" : "normal",
    isRead: false,
    emailSent: false,
    createdAt: now,
    updatedAt: now,
  });
  if (!n.email) return { emailed: false };
  const user = await ctx.db.get(caseDoc.userId);
  const ownerEmail = user?.email;
  if (!ownerEmail) return { emailed: false };
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", caseDoc.userId))
    .unique();
  if (!shouldSendEmail("status_change", "normal", buildUserNotificationPrefs(profile))) return { emailed: false };
  await ctx.scheduler.runAfter(0, internal.notificationActions.sendStatusChangeEmail, {
    notificationId,
    to: ownerEmail,
    beneficiaryName: caseDoc.beneficiaryIdentifier ?? "",
    companyName: caseDoc.employerName,
    ...givenNameOf(caseDoc),
    previousStatus: n.previousStatus,
    newStatus: n.newStatus,
    changeType: n.changeType,
    changedAt: emailStamp(),
    caseId: caseDoc._id.toString(),
    caseNumber: n.caseNumber ?? caseDoc.caseNumber,
    ...(n.dolDecision ? { dolDecision: n.dolDecision } : {}),
  });
  return { emailed: true };
}
