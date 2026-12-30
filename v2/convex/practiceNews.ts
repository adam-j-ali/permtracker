/**
 * The owner's word that an attorney, a paralegal, HR or an employer has joined, and that they've added their first case
 * (convex/lib/practiceNews.ts has the rules). Each is said once per account, ever.
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalAction, internalMutation } from "./_generated/server";
import { getAdminEmail, getSecurityAlertEmail } from "./lib/admin";
import { recordError } from "./lib/errorRecording";
import { foundUsLine, NOT_KNOWN } from "./lib/foundUs";
import { loggers } from "./lib/logging";
import { pushPhone, stamp } from "./lib/phonePush";
import { practiceNews, roleWords } from "./lib/practiceNews";
import { easternHour } from "./lib/time";

const log = loggers.auth;

/** The hours the phone may be pushed, Eastern: the email goes at any hour. */
const PUSH_FROM = 8;
const PUSH_UNTIL = 22;

/** Our own inboxes: an account of ours is never news. */
function isOurs(email: string): boolean {
  const ours = [getAdminEmail(), getSecurityAlertEmail(), ...(process.env.OWNER_INBOXES ?? "").split(",")];
  return ours.some((o) => o?.trim().toLowerCase() === email.toLowerCase());
}

export const look = internalMutation({
  args: { userId: v.id("users"), rolePicked: v.boolean() },
  returns: v.object({ account: v.boolean(), firstCase: v.boolean() }),
  handler: async (ctx, { userId, rolePicked }) => {
    const nothing = { account: false, firstCase: false };
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    if (!profile || profile.deletedAt !== undefined || profile.suspendedAt !== undefined) return nothing;
    const user = await ctx.db.get(userId);
    if (!user?.email || isOurs(user.email)) return nothing;
    // Only an address that's proven: a Google sign-in, or a password account whose code was entered.
    const logins = await ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
      .take(5);
    if (!logins.some((a) => a.provider === "google" || a.emailVerified)) return nothing;

    // The oldest real case, deleted ones included, so deleting a first case and adding another isn't a first again.
    const cases = ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", userId));
    let first: number | null = null;
    for await (const c of cases) {
      if (c.isSample === true) continue;
      // A restored case is a new row that keeps the day it was first added.
      first = Math.min(c._creationTime, c.createdAt);
      break;
    }
    const now = Date.now();
    const news = practiceNews(profile, { accountMadeAt: user._creationTime, firstCaseAt: first, rolePicked, now });
    if (!news.account && !news.firstCase) return nothing;

    // Claimed before anything is sent, so two looks at once say it once.
    await ctx.db.patch(profile._id, {
      ...(news.account ? { practiceToldAt: now } : {}),
      ...(news.firstCase ? { practiceCaseToldAt: now } : {}),
    });
    const facts = {
      name: profile.fullName ?? user.name ?? "",
      email: user.email,
      role: profile.jobTitle ?? "",
      company: profile.company ?? "",
      madeAt: user._creationTime,
      google: logins.some((a) => a.provider === "google"),
      found: foundUsLine(profile.foundUs),
    };
    if (news.account) await ctx.scheduler.runAfter(0, internal.practiceNews.tell, { kind: "account", ...facts });
    if (news.firstCase) await ctx.scheduler.runAfter(0, internal.practiceNews.tell, { kind: "first-case", ...facts });
    return news;
  },
});

export const tell = internalAction({
  args: {
    kind: v.union(v.literal("account"), v.literal("first-case")),
    name: v.string(),
    email: v.string(),
    role: v.string(),
    company: v.string(),
    madeAt: v.number(),
    google: v.boolean(),
    // Optional: a look scheduled before the field existed still runs.
    found: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, a) => {
    const who = roleWords(a.role);
    const joined = `${a.google ? "Signed up with Google" : "Signed up with an email and password"}, ${stamp(a.madeAt)}.`;
    const firm = a.company ? `Company: ${a.company}\n` : "";
    const person = a.name ? `${a.name} (${a.email})` : a.email;
    const isNew = a.kind === "account";
    await ctx.runAction(internal.notificationActions.sendAdminNotificationEmail, {
      route: isNew ? "notice.attorney-signup" : "notice.attorney-first-case",
      subject: isNew ? `New attorney-side account: ${who}` : `First case added by ${who}`,
      body: `${person}${isNew ? ` joined as ${who}` : `, ${who}, added their first case`}.\n\n${firm}${joined}\n${a.found ?? NOT_KNOWN}`,
    });

    const hour = easternHour(Date.now());
    if (hour < PUSH_FROM || hour >= PUSH_UNTIL) return null;
    // A role the person typed could name them or their firm, so only setup's own roles go to the phone.
    const role = who.startsWith('"') ? "" : isNew ? `They joined as ${who}. ` : `Added by ${who}. `;
    const title = isNew ? "New attorney-side account" : "First case on an attorney-side account";
    const sent = await pushPhone(title, `${role}The email has the details.`, "news", process.env.NTFY_TOPIC);
    if (!sent.ok) {
      log.warn("The phone push for an attorney-side account didn't go; the email did", { why: sent.why });
      await recordError(ctx, "action", "practiceNews.push", new Error(sent.why), {});
    }
    return null;
  },
});
