/**
 * Whether an account email waiting for a retry is still wanted. A send that failed can wait up to two weeks, and the
 * person may have turned that email off in Settings since: the retry worker asks here before it sends
 * (claimRetries, convex/emailLedger.ts). It reads the same switches the first send read.
 */
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { getUserByEmail } from "./auth";
import { buildUserNotificationPrefs, shouldSendEmail, type UserNotificationPrefs } from "./notificationHelpers";

type Rule = (prefs: UserNotificationPrefs, profile: Doc<"userProfiles">) => boolean;
const anyEmail: Rule = (prefs) => prefs.emailNotificationsEnabled;

/** A client's suggested dates, to the firm: on until the firm turns its own switch off (emailClientDates). */
export const suggestedDatesWanted = (prefs: UserNotificationPrefs, profile: Pick<Doc<"userProfiles">, "emailClientDates"> | null): boolean =>
  prefs.emailNotificationsEnabled && profile?.emailClientDates !== false;

/** A law firm's asks, to its client: on until they turn their own switch off (emailClientAsks). */
export const clientAsksWanted = (prefs: UserNotificationPrefs, profile: Pick<Doc<"userProfiles">, "emailClientAsks"> | null): boolean =>
  prefs.emailNotificationsEnabled && profile?.emailClientAsks !== false;

/** By the kind each send names. A kind not here is mail no Settings switch turns off (a deletion's confirmation). */
export const ACCOUNT_MAIL_RULES: Readonly<Record<string, Rule>> = {
  "notification:status change": (prefs) => shouldSendEmail("status_change", "normal", prefs),
  "notification:case day": (prefs) => shouldSendEmail("status_change", "normal", prefs),
  "notification:suggested dates": suggestedDatesWanted,
  "notification:client ask": clientAsksWanted,
  "notification:auto-closure": (prefs) => shouldSendEmail("auto_closure", "urgent", prefs),
  "notification:sendDeadlineDigestEmail": (prefs) => shouldSendEmail("deadline_reminder", "normal", prefs),
  "notification:sendWeeklyDigestEmail": (prefs, profile) => anyEmail(prefs, profile) && profile.emailWeeklyDigest !== false,
  "notification:sendReengagementNudge": anyEmail,
  "day-seven": anyEmail,
  "check-in": anyEmail,
};

export async function accountRetryStillWanted(
  ctx: QueryCtx | MutationCtx,
  retry: Pick<Doc<"emailRetries">, "kind" | "to">,
): Promise<boolean> {
  const rule = ACCOUNT_MAIL_RULES[retry.kind];
  if (!rule) return true;
  const user = await getUserByEmail(ctx, retry.to);
  const profile =
    user &&
    (await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", user._id))
      .unique());
  // No account to ask: deleting one already clears its waiting mail, so this is a send whose first try was allowed.
  return profile ? rule(buildUserNotificationPrefs(profile), profile) : true;
}
