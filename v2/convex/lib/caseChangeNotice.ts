/**
 * One saved case's change, told to its owner: an in-app notification, and the status-change email when their
 * preferences ask for it, at once or in the day's one email (convex/caseDayEmail.ts). Shared by the two things that see a saved case move: DOL's live status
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
import { onceADay } from "./caseDay";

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
  /** The day USCIS's notice gives for an answer, when the account reading held one. */
  answerBy?: string;
  /** Where on the case's page the in-app note points, when not its top. */
  opensAt?: "updates";
}

export async function raiseCaseNotice(ctx: MutationCtx, caseDoc: Doc<"cases">, n: CaseNotice): Promise<{ emailed: boolean }> {
  const now = Date.now();
  const notificationId = await ctx.db.insert("notifications", {
    userId: caseDoc.userId,
    caseId: caseDoc._id,
    type: "status_change",
    title: titleForCase(n.title, caseDoc),
    message: n.message,
    ...(n.opensAt ? { opensAt: n.opensAt } : {}),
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
  const caseNumber = n.caseNumber ?? caseDoc.caseNumber;
  if (onceADay(profile)) {
    await ctx.db.patch(notificationId, {
      dayEmailWaiting: true,
      dayEmail: {
        previousStatus: n.previousStatus,
        newStatus: n.newStatus,
        changeType: n.changeType,
        final: n.isFinal,
        ...(n.answerBy ? { answerBy: n.answerBy } : {}),
        ...(caseNumber ? { caseNumber } : {}),
      },
    });
    return { emailed: true };
  }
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
    caseNumber,
    ...(n.dolDecision ? { dolDecision: n.dolDecision } : {}),
  });
  return { emailed: true };
}
