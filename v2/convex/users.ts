import { query, mutation, action, internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { endSessions, openIdentity, signedInNow } from "./lib/accountLock";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { getCurrentUserId, getCurrentUserIdOrNull, getUserIdForLastingAccess, extractUserIdFromAction } from "./lib/auth";
import { encryptToken } from "./lib/crypto";
import { logCreate, logUpdate } from "./lib/audit";
import { validateInputLengths, INPUT_LIMITS } from "./lib/validation";
import { loggers } from "./lib/logging";
import { recordError } from "./lib/errorRecording";
import { buildDefaultProfile } from "./lib/userDefaults";
import { asksFacts, countsFacts, earlierDatesCount, factsOpen } from "./lib/countedFacts";
import { PUBLIC_FIGURES_VERSION } from "./lib/policyConsent";
import { rateLimiter, SIGNUP_BURST_PER_HOUR } from "./rateLimitConfig";
import { isEmailPostHogExcluded } from "./lib/posthog";
import { isLegacyHash } from "./lib/passwordHash";
import { checkAndRecordRateLimit, RATE_LIMITS } from "./lib/rateLimit";
import { codeFlowV } from "./lib/turnstilePass";
import { RESET_CODE_PROVIDER } from "./lib/authCodeTtl";
import { formatDateForNotification } from "./lib/formatDate";
import { scheduleEveryCaseSync } from "./lib/calendarSyncHelpers";
import { CALENDAR_SYNC_PREFERENCES, calendarPreferencesOf, slotsForPreference } from "./lib/calendarTypes";
import { MS_PER_DAY } from "./lib/time";
import { ACCOUNT_DELETION_DAYS } from "../src/lib/auth/session";
import { stopPush } from "./lib/pushAddress";
import { isPushServiceUrl } from "./lib/pushHosts";
import { asylumReminderChoice } from "./lib/asylumInterview";
import { passwordForGoogleOnlyReset } from "./lib/accountLinks";
import { refuseUnproven, type Asking } from "./lib/provenNow";
import { joinsPractice, lookSoon } from "./lib/practiceNews";
import { accountFirstName } from "./lib/replyName";

/** The welcome email waits this long after the first sign-in, so setup has saved the account's side. */
const WELCOME_DELAY_MS = 2 * 60 * 1000;
/** How long the server waits for a browser to report an account's first sign-in before it sends the welcome itself. */
const WELCOME_FALLBACK_MS = 20 * 60 * 1000;
/** An account older than this gets no welcome from the server: one that late would only confuse. */
const WELCOME_FALLBACK_MAX_AGE_MS = MS_PER_DAY;

/** Claim the account's one welcome email and schedule it. False when it was claimed before or there's no address. */
async function claimWelcome(ctx: MutationCtx, profile: Doc<"userProfiles">): Promise<boolean> {
  if (profile.welcomeSentAt !== undefined) return false;
  const user = await ctx.db.get(profile.userId);
  if (!user?.email || user.deletedAt !== undefined) return false;
  await ctx.db.patch(profile._id, { welcomeSentAt: Date.now() });
  await ctx.scheduler.runAfter(WELCOME_DELAY_MS, internal.welcomeEmail.sendWelcomeEmail, {
    to: user.email,
    userName: accountFirstName(profile, user) ?? (user.email.split("@")[0] || "there"),
    userId: profile.userId,
  });
  return true;
}

const log = loggers.auth;

/**
 * Get the currently authenticated user
 * Returns null if not authenticated, otherwise returns the user document
 */
export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) {
      return null;
    }
    const user = await ctx.db.get(userId);
    return user;
  },
});

/**
 * Check if the current user is an admin.
 * Returns { isAdmin: boolean } — server-side check, no secrets exposed to client.
 */
export const isAdmin = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return { isAdmin: false };

    const adminEmail = process.env.ADMIN_EMAIL;
    if (!adminEmail) return { isAdmin: false };

    const user = await ctx.db.get(userId);
    return { isAdmin: user?.email === adminEmail };
  },
});

/**
 * Check if the current user should be excluded from PostHog analytics: a staff
 * address in POSTHOG_EXCLUDED_EMAILS (comma-separated; entries starting with
 * "@" match email domains, others are exact matches), or an account that
 * switched usage analytics off in Settings. Either way LoginTracker turns the
 * browser off (analytics.optOut) and it sends PostHog nothing.
 */
export const isPostHogExcluded = query({
  args: {},
  handler: async (ctx): Promise<boolean> => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return false;

    const user = await ctx.db.get(userId);
    if (isEmailPostHogExcluded(user?.email, process.env.POSTHOG_EXCLUDED_EMAILS)) return true;
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    return profile?.analyticsOff === true;
  },
});

/**
 * Switch usage analytics off (or back on) for the signed-in account. Stored on
 * the profile so it follows the account to every browser it signs in on.
 */
export const setAnalyticsOff = mutation({
  args: { off: v.boolean() },
  handler: async (ctx, { off }) => {
    const userId = await getCurrentUserId(ctx);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    if (profile) {
      await ctx.db.patch(profile._id, { analyticsOff: off });
      return null;
    }
    const user = await ctx.db.get(userId);
    await ctx.db.insert("userProfiles", {
      ...buildDefaultProfile(userId, { fullName: user?.name, profilePhotoUrl: user?.image, accountMadeAt: user?._creationTime }),
      analyticsOff: off,
    });
    return null;
  },
});

/** The version a person says yes to, or nothing: only words that name every counted fact may record a yes to them. */
const factsYes = (version: string | undefined) => (factsOpen() && version === PUBLIC_FIGURES_VERSION ? { countCaseFactsVersion: version } : {});

/**
 * Count this account's cases in the public figures, or stop: Settings' switch (CountCasesToggle). The hourly merge reads it
 * through caseFigures.exportForMerge, so a change reaches the figures within the hour. `version` is the policy version the
 * switch's own words describe: a page opened before they changed sends none, and its yes is to the older words alone.
 */
export const setCountCaseDates = mutation({
  args: { on: v.boolean(), version: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { on, version }) => {
    const userId = await getCurrentUserId(ctx);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    const patch = { countCaseDates: on, countCaseDatesAt: Date.now(), ...(on ? factsYes(version) : {}) };
    if (profile) {
      await ctx.db.patch(profile._id, patch);
      return null;
    }
    const user = await ctx.db.get(userId);
    await ctx.db.insert("userProfiles", {
      ...buildDefaultProfile(userId, { fullName: user?.name, profilePhotoUrl: user?.image, accountMadeAt: user?._creationTime }),
      ...patch,
    });
    return null;
  },
});

/**
 * What Settings' switch shows: whether this account's cases count (`on`), whether the policy names every counted fact yet
 * (`facts`), and whether every fact of this account's counts (`all`) or only the dates it agreed to before that.
 */
export const caseCounting = query({
  args: {},
  returns: v.union(v.null(), v.object({ on: v.boolean(), facts: v.boolean(), all: v.boolean() })),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return null;
    const [user, profile] = await Promise.all([
      ctx.db.get(userId),
      ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique(),
    ]);
    if (!profile) return null;
    const facts = factsOpen();
    const all = countsFacts({ user, profile });
    // While an older account's earlier dates don't count, its switch reads off until it answers (lib/countedFacts.ts).
    const on = facts && !earlierDatesCount() ? all : profile.countCaseDates === true;
    return { on, facts, all };
  },
});

/**
 * Get the current user's profile
 * Returns null if not authenticated or if profile doesn't exist
 */
/** The most cases an account can hold and still be asked to count them (convex/users.ts, countCasesAsk). */
const ASK_MAX_CASES = 3;

/**
 * Whether the dashboard asks this account, once, to count its cases in the public figures: signed in, at least one
 * saved case, and no choice yet (not switched either way in Settings, not answered Not now). The switch stays off until
 * the person says yes: the Privacy Policy promises it, and USCIS's attestation wants active consent for any disclosure.
 *
 * Once every fact counts (lib/countedFacts.ts), the question is that one, and it goes to every account from before the
 * policy named them, one already counting its dates and one keeping clients' cases included. A no given to either
 * question is never asked over.
 */
export const countCasesAsk = query({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return false;
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    if (!profile || profile.countCaseDatesAskedAt !== undefined) return false;
    if (factsOpen()) {
      if (!asksFacts({ user: await ctx.db.get(userId), profile })) return false;
      const some = await ctx.db
        .query("cases")
        .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
        .take(ASK_MAX_CASES + 1);
      return some.some((c) => !c.isSample);
    }
    if (profile.countCaseDates !== undefined) return false;
    // One to three cases: a person's own, or a household's. More is most likely a firm keeping its clients' cases,
    // which aren't the account holder's to count; Settings still has the switch, with the same warning.
    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
      .take(ASK_MAX_CASES + 1);
    const own = cases.filter((c) => !c.isSample).length;
    return own >= 1 && cases.length <= ASK_MAX_CASES;
  },
});

/** The answer to that one question: Yes switches counting on; Not now leaves it off and is never asked again. */
export const answerCountCasesAsk = mutation({
  args: { yes: v.boolean(), version: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { yes, version }) => {
    const userId = await getCurrentUserId(ctx);
    const now = Date.now();
    // "Not now" is a no, recorded as one: the switch is off and the ask doesn't come back.
    const patch = yes ? { countCaseDates: true, countCaseDatesAt: now, ...factsYes(version) } : { countCaseDates: false, countCaseDatesAt: now, countCaseDatesAskedAt: now };
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    if (profile) {
      await ctx.db.patch(profile._id, patch);
      return null;
    }
    const user = await ctx.db.get(userId);
    await ctx.db.insert("userProfiles", {
      ...buildDefaultProfile(userId, { fullName: user?.name, profilePhotoUrl: user?.image, accountMadeAt: user?._creationTime }),
      ...patch,
    });
    return null;
  },
});

export const currentUserProfile = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) {
      return null;
    }

    // Query userProfiles by userId index
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    return profile;
  },
});

/**
 * Ensure a user profile exists for the current user
 * Called after successful login/signup
 * Idempotent: does nothing if profile already exists
 *
 * On first creation, copies name and image from the users table
 * (populated from Google OAuth or manual signup)
 */
export const ensureUserProfile = mutation({
  args: {},
  handler: async (ctx) => {
    // A session can end while its page still believes it's signed in: there's nobody to make a profile for.
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return null;

    // Check if profile already exists
    const existingProfile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    if (existingProfile) {
      return existingProfile._id;
    }

    // Get the user record to copy name and image from auth
    const user = await ctx.db.get(userId);

    // A session outlives its account by a second or two: "Delete now" purges
    // the user while the browser is still signed in, and the client's safety
    // net then asks for a profile. Creating one there left an orphan profile
    // behind each deletion and opened the onboarding
    // wizard behind the sign-out overlay. No user record, or one scheduled for
    // deletion, gets no new profile.
    if (!user || user.deletedAt !== undefined) {
      return null;
    }

    // Create new profile with default values
    const profileId = await ctx.db.insert("userProfiles", buildDefaultProfile(
      userId,
      { fullName: user?.name, profilePhotoUrl: user?.image, accountMadeAt: user?._creationTime }
    ));

    // NOTE: no welcome email here. It is sent only from recordMyLogin, which is
    // gated on first *verified* login (postSignupEmailsSent). This public mutation
    // can run before verification is guaranteed and would also risk a double-send.
    return profileId;
  },
});

/**
 * Internal mutation to ensure user profile exists
 * Called from auth callback after signup/signin
 * Takes userId as arg since auth callback doesn't have auth context
 */
export const ensureUserProfileInternal = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    // Check if profile already exists (idempotent)
    const existingProfile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .unique();

    if (existingProfile) {
      // A sign-in to an account whose first one no browser has reported yet: look again later.
      if (existingProfile.welcomeSentAt === undefined && !existingProfile.postSignupEmailsSent) {
        await ctx.scheduler.runAfter(WELCOME_FALLBACK_MS, internal.users.welcomeIfUnreported, { userId: args.userId });
      }
      return existingProfile._id;
    }

    // Get the user record to copy name and image from auth
    const user = await ctx.db.get(args.userId);

    // Create new profile with default values
    const defaultProfile = buildDefaultProfile(
      args.userId,
      { fullName: user?.name, profilePhotoUrl: user?.image, accountMadeAt: user?._creationTime }
    );
    const profileId = await ctx.db.insert("userProfiles", defaultProfile);

    // Audit: profile creation (explicit userId since internalMutation has no auth context)
    await logCreate(ctx, "userProfiles", profileId, defaultProfile as Record<string, unknown>, undefined, args.userId);

    // NOTE: Welcome email + admin notification are intentionally NOT sent here.
    // They fire from recordMyLogin on the first successful authenticated login,
    // which requires OTP verification — defeats signup-spam attacks that never
    // verify. See postSignupEmailsSent flag on userProfiles schema. A browser that
    // never reports that login (a Google sign-in landing on a public page, a tab
    // closed at once) is covered by the look below, which asks for the same proof.
    await ctx.scheduler.runAfter(WELCOME_FALLBACK_MS, internal.users.welcomeIfUnreported, { userId: args.userId });

    return profileId;
  },
});

/**
 * The welcome email for a new account whose first sign-in no browser reported. Only for an address that's proven (a
 * Google sign-in, or a password account whose code was entered), a day old at most, once.
 */
export const welcomeIfUnreported = internalMutation({
  args: { userId: v.id("users") },
  returns: v.boolean(),
  handler: async (ctx, { userId }) => {
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    if (!profile || profile.postSignupEmailsSent || profile.deletedAt !== undefined || profile.suspendedAt !== undefined) return false;
    // The account's age, from its user: a profile can be made long after it.
    const user = await ctx.db.get(userId);
    if (!user || Date.now() - user._creationTime > WELCOME_FALLBACK_MAX_AGE_MS) return false;
    const accounts = await ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
      .take(5);
    if (!accounts.some((a) => a.provider === "google" || a.emailVerified)) return false;
    await lookSoon(ctx, userId);
    return claimWelcome(ctx, profile);
  },
});

/**
 * A code asked for with no password: a reset's, or a new sign-up's again. Run by the password provider once the security
 * check's pass is used up (convex/auth.ts). The code leaves in its own function, so the answer is the same, and takes
 * the same time, whether or not the address has an account, and whether or not the code could be sent.
 *
 * An account that signs in only with Google first gets a password account with no password yet, so a reset's code goes
 * out and finishing the reset sets its first one (convex/lib/accountLinks.ts).
 */
export const codeAsked = internalMutation({
  args: { email: v.string(), flow: codeFlowV },
  /** Whether it was taken: five an hour for an address, with an account or not. */
  returns: v.boolean(),
  handler: async (ctx, { email, flow }) => {
    if (!(await checkAndRecordRateLimit(ctx, email, "code_asked", RATE_LIMITS.PASSWORD_RESET)).allowed) return false;
    if (flow === "reset") await passwordForGoogleOnlyReset(ctx, email);
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) => q.eq("provider", "password").eq("providerAccountId", email))
      .unique();
    if (account && (flow === "reset" || !account.emailVerified)) await ctx.scheduler.runAfter(0, internal.auth.sendCode, { email, flow });
    return true;
  },
});

/**
 * A reset's code is about to be checked. The library counts wrong codes against the address, and past ten an hour refuses
 * every one unread, so anybody could shut a person out of their own reset by typing nonsense for them. The right code
 * clears that count first and always works; wrong ones go on being counted. Guessing isn't made easier by it: a code is
 * one of 30^12 and lives ten minutes.
 */
export const resetCodeComing = internalMutation({
  args: { email: v.string(), codeHash: v.string() },
  returns: v.null(),
  handler: async (ctx, { email, codeHash }) => {
    const code = await ctx.db
      .query("authVerificationCodes")
      .withIndex("code", (q) => q.eq("code", codeHash))
      .unique();
    if (!code || code.provider !== RESET_CODE_PROVIDER || code.expirationTime < Date.now()) return null;
    if ((await ctx.db.get(code.accountId))?.providerAccountId !== email) return null;
    const wrongOnes = await ctx.db
      .query("authRateLimits")
      .withIndex("identifier", (q) => q.eq("identifier", email))
      .unique();
    if (wrongOnes) await ctx.db.delete(wrongOnes._id);
    return null;
  },
});

/**
 * Public mutation: record login for the current authenticated user.
 * Called from the LoginTracker client component on every sign-in.
 *
 * The Convex Auth library's createOrUpdateUser callback only fires for
 * OAuth and new accounts — it does NOT fire for password sign-ins of
 * existing users (retrieveAccountWithCredentials bypasses it). This
 * public mutation is called client-side to cover ALL auth flows.
 */
export const recordMyLogin = mutation({
  args: {
    /**
     * Whether analytics is off in the browser signing in: the person's own switch there, or
     * its Global Privacy Control signal. The server can see neither, and it files one event
     * by itself below, so the sign-in says.
     */
    analyticsOff: v.optional(v.boolean()),
  },
  /** Whether this was the account's first sign-in with its email verified, so the browser can count a new account. */
  returns: v.union(v.null(), v.object({ newAccount: v.boolean() })),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;

    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    if (!profile) return null;

    await ctx.db.patch(profile._id, {
      loginCount: (profile.loginCount ?? 0) + 1,
      lastLoginAt: Date.now(),
      lastActiveAt: Date.now(),
      // Returning = active: reset the re-engagement nudge so the cycle can start
      // fresh if they go quiet again. The weekly-digest auto-pause is NOT undone
      // here — that stays until the user opts back in via the in-app banner.
      ...(profile.reengagementNudgeSentAt !== undefined
        ? { reengagementNudgeSentAt: undefined }
        : {}),
    });

    // First successful authenticated login = email is verified.
    // Fire the welcome email, signup-burst tripwire, and signup analytics event
    // ONCE per account here. This defeats signup-spam: unverified attackers never
    // reach this mutation, so only real, verified accounts are counted/emailed.
    const newAccount = !profile.postSignupEmailsSent;
    if (newAccount) {
      // Mark immediately (idempotency — concurrent logins won't double-send)
      await ctx.db.patch(profile._id, { postSignupEmailsSent: true });

      // No age limit here, on purpose: someone who enters their code days after signing up still gets their welcome.
      // Welcome email, two minutes on, so the side picked at sign-up has been saved as the role by the time it's read.
      try {
        await claimWelcome(ctx, profile);
      } catch (welcomeError) {
        log.error("Failed to schedule welcome email on first login", {
          error: welcomeError instanceof Error ? welcomeError.message : String(welcomeError),
        });
        await recordError(ctx, "mutation", "users.recordMyLogin.welcome", welcomeError, { userId });
      }

      await lookSoon(ctx, userId);

      // Signup-burst tripwire — restores the abuse signal the removed per-signup
      // admin emails used to provide, without the Resend volume. Counts verified
      // completions GLOBALLY; the alarm email is itself capped at <=1/hour. Wrapped
      // so a monitoring failure can never block the login.
      try {
        const burst = await rateLimiter.limit(ctx, "signupBurst");
        if (!burst.ok) {
          const canAlert = await rateLimiter.limit(ctx, "signupAlarmEmail");
          if (canAlert.ok) {
            await ctx.scheduler.runAfter(0, internal.notificationActions.sendAdminNotificationEmail, {
              subject: "Signup spike on PERM Tracker",
              body: `More than ${SIGNUP_BURST_PER_HOUR} new accounts were verified within an hour, far above the usual pace. It may be sign-up abuse: look at /admin/security.\n\nThis alert comes at most once an hour.`,
              route: "notice.signup-spike",
            });
          }
        }
      } catch (burstError) {
        await recordError(ctx, "mutation", "users.recordMyLogin.signupBurst", burstError, { userId });
      }

      // Server-side "signup completed" event → PostHog. Deliberately distinct from
      // the client `user_signed_up` (which fires at form-submit, i.e. signup
      // *initiated*, before OTP verification): this fires once at the first *verified*
      // login, so it's the reliable "real completed signup" signal and gives an
      // attempt→verified funnel. distinctId matches LoginTracker's identify id so it
      // attaches to the same person. Best-effort; never blocks the login.
      //
      // Never for an account that switched usage analytics off, or from a browser that has
      // it off (its own switch, or its privacy signal): the browser's events obey both, and
      // the Privacy Policy says the choice follows the account.
      try {
        if (profile.analyticsOff !== true && args.analyticsOff !== true) {
          await ctx.scheduler.runAfter(0, internal.analytics.captureServerEvent, {
            event: "signup_verified",
            distinctId: profile._id,
            email: (await ctx.db.get(userId))?.email,
          });
        }
      } catch (analyticsError) {
        await recordError(ctx, "mutation", "users.recordMyLogin.analytics", analyticsError, { userId });
      }
    }
    return { newAccount };
  },
});

/**
 * Record user activity for server-side inactivity enforcement.
 * Called by the client heartbeat every 5 minutes while the user is active.
 * Same pattern as recordMyLogin — only updates the caller's own profile.
 */
export const recordActivity = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return;

    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    if (!profile) return;

    await ctx.db.patch(profile._id, { lastActiveAt: Date.now() });
  },
});

/**
 * Update the current user's profile
 * Allows partial updates to profile fields
 */
export const updateUserProfile = mutation({
  args: {
    // Profile section
    fullName: v.optional(v.string()),
    jobTitle: v.optional(v.string()),
    company: v.optional(v.string()),
    profilePhotoUrl: v.optional(v.string()),
    // Notification settings
    emailNotificationsEnabled: v.optional(v.boolean()),
    smsNotificationsEnabled: v.optional(v.boolean()),
    pushNotificationsEnabled: v.optional(v.boolean()),
    urgentDeadlineDays: v.optional(v.number()),
    reminderDaysBefore: v.optional(v.array(v.number())),
    // Email preferences
    emailDeadlineReminders: v.optional(v.boolean()),
    emailDeadlineReminderPwd: v.optional(v.boolean()),
    emailDeadlineReminderRecruitment: v.optional(v.boolean()),
    emailDeadlineReminderEta9089: v.optional(v.boolean()),
    emailDeadlineReminderI140: v.optional(v.boolean()),
    emailDeadlineReminderRfi: v.optional(v.boolean()),
    emailDeadlineReminderRfe: v.optional(v.boolean()),
    emailDeadlineReminderWorkVisa: v.optional(v.boolean()),
    emailDeadlineReminderEadAp: v.optional(v.boolean()),
    emailDeadlineReminderI751: v.optional(v.boolean()),
    emailDeadlineReminderN400: v.optional(v.boolean()),
    emailDeadlineReminderOpt: v.optional(v.boolean()),
    emailDeadlineReminderCourt: v.optional(v.boolean()),
    emailDeadlineReminderAsylum: v.optional(v.boolean()),
    emailDeadlineReminderVisaStatus: v.optional(v.boolean()),
    emailDeadlineReminderNvc: v.optional(v.boolean()),
    emailStatusUpdates: v.optional(v.boolean()),
    emailClientDates: v.optional(v.boolean()),
    emailClientAsks: v.optional(v.boolean()),
    emailRfeAlerts: v.optional(v.boolean()),
    emailWeeklyDigest: v.optional(v.boolean()),
    // Global switch for the DOL live-status watch on saved cases (appCaseWatch.ts)
    watchSavedCases: v.optional(v.boolean()),
    // Quiet hours
    quietHoursEnabled: v.optional(v.boolean()),
    quietHoursStart: v.optional(v.string()), // HH:MM format
    quietHoursEnd: v.optional(v.string()),
    timezone: v.optional(v.string()),
    // Calendar sync
    calendarSyncEnabled: v.optional(v.boolean()),
    calendarSyncPwd: v.optional(v.boolean()),
    calendarSyncEta9089: v.optional(v.boolean()),
    calendarSyncI140: v.optional(v.boolean()),
    calendarSyncRfe: v.optional(v.boolean()),
    calendarSyncRfi: v.optional(v.boolean()),
    calendarSyncRecruitment: v.optional(v.boolean()),
    calendarSyncFilingWindow: v.optional(v.boolean()),
    calendarSyncBiometrics: v.optional(v.boolean()),
    calendarSyncInterviews: v.optional(v.boolean()),
    calendarSyncHearings: v.optional(v.boolean()),
    calendarSyncWorkVisa: v.optional(v.boolean()),
    calendarSyncEadAp: v.optional(v.boolean()),
    calendarSyncN400: v.optional(v.boolean()),
    calendarSyncOpt: v.optional(v.boolean()),
    calendarSyncTodos: v.optional(v.boolean()),
    // Google OAuth
    googleEmail: v.optional(v.string()),
    googleRefreshToken: v.optional(v.string()),
    googleAccessToken: v.optional(v.string()),
    googleTokenExpiry: v.optional(v.number()),
    googleScopes: v.optional(v.array(v.string())),
    googleCalendarConnected: v.optional(v.boolean()),
    gmailConnected: v.optional(v.boolean()),
    // UI preferences
    casesSortBy: v.optional(v.string()), // "updatedAt", "createdAt", "nextDeadline", etc.
    casesSortOrder: v.optional(v.union(v.literal("asc"), v.literal("desc"))),
    casesPerPage: v.optional(v.number()),
    dismissedDeadlines: v.optional(v.array(
      v.object({
        caseId: v.id("cases"),
        deadlineType: v.string(),
        dismissedAt: v.number(),
      })
    )),
    darkModeEnabled: v.optional(v.boolean()),
    // The privacy mask for screen sharing (src/lib/privacyMask.ts): client details blurred in every browser signed in.
    privacyModeEnabled: v.optional(v.boolean()),
    // Deadline Enforcement
    autoDeadlineEnforcementEnabled: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);

    // Input length validation (PI1 — Processing Integrity)
    validateInputLengths([
      { value: args.fullName, name: "Full Name", limit: INPUT_LIMITS.SHORT },
      { value: args.company, name: "Company", limit: INPUT_LIMITS.SHORT },
      { value: args.jobTitle, name: "Job Title", limit: INPUT_LIMITS.SHORT },
    ]);

    // Get current profile or create one if it doesn't exist (upsert pattern)
    let profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    if (!profile) {
      // Auto-create profile with defaults (same as ensureUserProfile)
      const user = await ctx.db.get(userId);
      const profileId = await ctx.db.insert("userProfiles", buildDefaultProfile(
        userId,
        { fullName: user?.name, profilePhotoUrl: user?.image, accountMadeAt: user?._creationTime }
      ));
      profile = await ctx.db.get(profileId);
      if (!profile) {
        throw new Error("Failed to create user profile");
      }

    }

    // Filter out undefined values from args and add updatedAt
    // Type is inferred from the mutation's args definition
    const definedArgs = Object.fromEntries(
      Object.entries(args).filter(([, value]) => value !== undefined)
    ) as Partial<typeof args>;

    // Encrypt OAuth tokens before storing
    // This protects sensitive credentials at rest
    const updateData: Record<string, unknown> = { ...definedArgs };

    if (args.googleAccessToken !== undefined) {
      updateData.googleAccessToken = args.googleAccessToken
        ? await encryptToken(args.googleAccessToken)
        : undefined;
    }

    if (args.googleRefreshToken !== undefined) {
      updateData.googleRefreshToken = args.googleRefreshToken
        ? await encryptToken(args.googleRefreshToken)
        : undefined;
    }

    // If the user manually re-enables the weekly digest from settings, clear BOTH
    // re-engagement markers — same as the banner's reactivate path — so the cron
    // can't re-pause a digest the user just turned on and the banner doesn't linger.
    if (args.emailWeeklyDigest === true) {
      updateData.weeklyDigestSuppressedAt = undefined;
      updateData.reengagementNudgeSentAt = undefined;
    }

    // The asylum interview's switch reads the court's until it's set (asylumReminderChoice): the first change to the
    // court's keeps the interview's where it stood, so one switch never moves the other.
    if (
      args.emailDeadlineReminderCourt !== undefined &&
      args.emailDeadlineReminderAsylum === undefined &&
      profile.emailDeadlineReminderAsylum === undefined
    ) {
      updateData.emailDeadlineReminderAsylum = asylumReminderChoice(profile) ?? true;
    }

    // Capture old doc for audit
    const oldDoc = { ...profile } as Record<string, unknown>;

    // Apply the update with proper typing
    await ctx.db.patch(profile._id, {
      ...updateData,
      updatedAt: Date.now(),
    });

    if (args.jobTitle !== undefined && joinsPractice(profile.jobTitle, args.jobTitle)) await lookSoon(ctx, userId, true);

    // Audit: profile update
    const updatedProfile = await ctx.db.get(profile._id);
    if (updatedProfile) {
      await logUpdate(ctx, "userProfiles", profile._id, oldDoc, updatedProfile as Record<string, unknown>);
    }

    // A calendar type switched off takes its events off Google Calendar. Whether it was on reads an unset switch the
    // way the sync does (calendarPreferencesOf): an unset deadline type is on, an unset appointment type off.
    const wasOn = calendarPreferencesOf(profile);
    const switchedOff = CALENDAR_SYNC_PREFERENCES.filter((pref) => args[pref] === false && wasOn[pref]);
    if (switchedOff.length > 0) {
      await ctx.scheduler.runAfter(0, internal.googleCalendarActions.bulkDeleteEventsByType, {
        userId,
        eventSchemaFields: [...new Set(switchedOff.flatMap(slotsForPreference))],
      });
    }
    // One switched on puts the dates already saved on it, a few seconds later, so a row of switches is one sync.
    const isOn = updatedProfile ? calendarPreferencesOf(updatedProfile) : wasOn;
    if ((args.calendarSyncEnabled === true && !profile.calendarSyncEnabled) || CALENDAR_SYNC_PREFERENCES.some((pref) => isOn[pref] && !wasOn[pref])) {
      await scheduleEveryCaseSync(ctx, userId, 5_000);
    }

    return profile._id;
  },
});

// ============================================================================
// PUSH SUBSCRIPTION MUTATIONS
// ============================================================================

/**
 * Save push subscription for current user.
 *
 * Called from browser when user enables push notifications.
 * Stores the subscription JSON string and enables push notifications.
 *
 * @param subscription - JSON stringified PushSubscription object from browser
 * @returns Success indicator
 */
export const savePushSubscription = mutation({
  args: {
    subscription: v.string(),
  },
  handler: async (ctx, { subscription }) => {
    const userId = await getUserIdForLastingAccess(ctx);
    await rateLimiter.limit(ctx, "pushSubscriptionSave", { key: userId, throws: true });

    // Get current profile
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    if (!profile) {
      throw new Error("User profile not found");
    }

    // Validate that subscription is valid JSON with required fields
    try {
      const parsed = JSON.parse(subscription);
      if (!parsed.endpoint || !parsed.keys?.p256dh || !parsed.keys?.auth) {
        throw new Error("Invalid push subscription: missing required fields (endpoint, keys.p256dh, keys.auth)");
      }
      // Only a browser's own push service (convex/lib/pushHosts.ts): the
      // deadline sender POSTs to this address.
      if (typeof parsed.endpoint !== "string" || !isPushServiceUrl(parsed.endpoint)) {
        throw new Error("Invalid push subscription: the endpoint isn't a browser push service");
      }
    } catch (e) {
      if (e instanceof SyntaxError) {
        throw new Error("Invalid push subscription format: not valid JSON");
      }
      throw e;
    }

    // Capture old doc for audit
    const oldDoc = { ...profile } as Record<string, unknown>;

    // Update profile with subscription
    await ctx.db.patch(profile._id, {
      pushSubscription: subscription,
      pushNotificationsEnabled: true,
      updatedAt: Date.now(),
    });

    // Audit: push subscription saved
    const updatedProfile = await ctx.db.get(profile._id);
    if (updatedProfile) {
      await logUpdate(ctx, "userProfiles", profile._id, oldDoc, updatedProfile as Record<string, unknown>);
    }

    return { success: true };
  },
});

/**
 * Remove push subscription for current user.
 *
 * Called when user disables push notifications.
 * Clears the subscription and disables push notifications.
 *
 * @returns Success indicator
 */
export const removePushSubscription = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserId(ctx);

    // Get current profile
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    if (!profile) {
      throw new Error("User profile not found");
    }

    // Capture old doc for audit
    const oldDoc = { ...profile } as Record<string, unknown>;

    // Clear subscription and disable push
    await ctx.db.patch(profile._id, {
      pushSubscription: undefined,
      pushNotificationsEnabled: false,
      updatedAt: Date.now(),
    });

    // Audit: push subscription removed
    const updatedProfile = await ctx.db.get(profile._id);
    if (updatedProfile) {
      await logUpdate(ctx, "userProfiles", profile._id, oldDoc, updatedProfile as Record<string, unknown>);
    }

    return { success: true };
  },
});

// ============================================================================
// ACTION MODE (CHATBOT BEHAVIOR)
// ============================================================================

/**
 * Action mode type for chatbot behavior control.
 * - "off": Chatbot cannot execute actions, only provides information
 * - "confirm": Chatbot proposes actions and waits for user confirmation (safest, default)
 * - "auto": Chatbot executes actions automatically without confirmation
 */
export type ActionMode = "off" | "confirm" | "auto";

/**
 * Get the current user's action mode preference.
 *
 * Returns the action mode for the authenticated user, or "confirm" as the
 * default for unauthenticated users or users without a profile.
 *
 * @returns The action mode ("off" | "confirm" | "auto")
 */
export const getActionMode = query({
  args: {},
  handler: async (ctx): Promise<ActionMode> => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) {
      return "confirm"; // Default for unauthenticated users
    }

    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    return profile?.actionMode ?? "confirm"; // Default to "confirm" (safest)
  },
});

/**
 * Whether the signed-in person has agreed to the chat's terms for its AI providers (Privacy Policy section 6): the
 * chat shows its "I agree" card until they have, and /api/chat sends nothing to a model before it.
 */
export const getAiChatConsent = query({
  args: {},
  returns: v.union(v.null(), v.object({ accepted: v.boolean() })),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return null;
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    return { accepted: profile?.aiChatConsentAt !== undefined };
  },
});

/** The person tapped "I agree" on the chat's card: kept with when, once (a repeat keeps the first time). */
export const acceptAiChat = mutation({
  args: {},
  returns: v.object({ acceptedAt: v.number() }),
  handler: async (ctx) => {
    const userId = await getCurrentUserId(ctx);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    if (!profile) throw new Error("User profile not found. Please ensure your profile exists.");
    if (profile.aiChatConsentAt !== undefined) return { acceptedAt: profile.aiChatConsentAt };
    const now = Date.now();
    await ctx.db.patch(profile._id, { aiChatConsentAt: now, updatedAt: now });
    return { acceptedAt: now };
  },
});

/**
 * Update the current user's action mode preference.
 *
 * Controls how the chatbot handles actions that modify case data:
 * - "off": Chatbot cannot execute actions, only provides information
 * - "confirm": Chatbot proposes actions and waits for user confirmation (safest)
 * - "auto": Chatbot executes actions automatically without confirmation
 *
 * @param actionMode - The new action mode to set
 * @returns Object with success status and the new action mode
 */
export const updateActionMode = mutation({
  args: {
    actionMode: v.union(v.literal("off"), v.literal("confirm"), v.literal("auto")),
  },
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);

    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    if (!profile) {
      throw new Error("User profile not found. Please ensure your profile exists.");
    }

    // Capture old doc for audit
    const oldDoc = { ...profile } as Record<string, unknown>;

    await ctx.db.patch(profile._id, {
      actionMode: args.actionMode,
      updatedAt: Date.now(),
    });

    // Audit: action mode change
    const updatedProfile = await ctx.db.get(profile._id);
    if (updatedProfile) {
      await logUpdate(ctx, "userProfiles", profile._id, oldDoc, updatedProfile as Record<string, unknown>);
    }

    return { success: true, actionMode: args.actionMode };
  },
});

// ============================================================================
// ACCOUNT DELETION MUTATIONS
// ============================================================================

/**
 * Request account deletion with 30-day grace period.
 *
 * This initiates a soft delete by setting deletedAt to 30 days in the future.
 * The user can cancel the deletion within the grace period.
 * After the grace period, a scheduled job will permanently delete the data.
 *
 * @returns Object with success status and scheduled deletion date
 */
export const requestAccountDeletion = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserId(ctx);

    // Get the user profile
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    if (!profile) {
      throw new Error("User profile not found");
    }

    // Capture old doc for audit
    const oldDoc = { ...profile } as Record<string, unknown>;

    const gracePeriodMs = ACCOUNT_DELETION_DAYS * MS_PER_DAY;
    const deletionDate = Date.now() + gracePeriodMs;

    // Asked again while one is waiting: the earlier job goes, so an account never holds two.
    if (profile.scheduledDeletionJobId) await ctx.scheduler.cancel(profile.scheduledDeletionJobId);

    // Schedule the permanent deletion job to run after the grace period
    const scheduledJobId = await ctx.scheduler.runAt(
      deletionDate,
      internal.accountDeletion.cleanupAndPurge,
      { userId: userId }
    );

    // Set deletedAt and save the scheduled job ID on the user profile
    await ctx.db.patch(profile._id, {
      deletedAt: deletionDate,
      updatedAt: Date.now(),
      scheduledDeletionJobId: scheduledJobId,
    });

    // Also set deletedAt on the users table
    await ctx.db.patch(userId, {
      deletedAt: deletionDate,
    });

    // Audit: account deletion requested (CRITICAL — legal record)
    const updatedProfile = await ctx.db.get(profile._id);
    if (updatedProfile) {
      await logUpdate(ctx, "userProfiles", profile._id, oldDoc, updatedProfile as Record<string, unknown>);
    }

    // Get user email to send confirmation
    const user = await ctx.db.get(userId);
    // The deletion is never refused; only its email has a limit, since asking and cancelling can be repeated at will.
    if (user?.email && (await rateLimiter.limit(ctx, "deletionEmailDaily", { key: userId })).ok) {
      // Format deletion date for human readability
      const deletionDateFormatted = formatDateForNotification(deletionDate, true);

      // Schedule deletion confirmation email (runs immediately via runAfter(0))
      await ctx.scheduler.runAfter(
        0,
        internal.notificationActions.sendAccountDeletionEmail,
        {
          to: user.email,
          userName: accountFirstName(profile, user) ?? user.email,
          deletionDate: deletionDateFormatted,
        }
      );
    }

    return {
      success: true,
      deletionDate,
      message: `Account will be permanently deleted after ${new Date(deletionDate).toISOString()}`,
    };
  },
});

/**
 * Cancel a scheduled account deletion.
 *
 * This removes the deletedAt timestamp, effectively canceling the scheduled deletion.
 * Can only be called during the grace period before permanent deletion.
 *
 * @returns Object with success status
 */
export const cancelAccountDeletion = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserId(ctx);

    // Get the user profile
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    if (!profile) {
      throw new Error("User profile not found");
    }

    // Capture old doc for audit
    const oldDoc = { ...profile } as Record<string, unknown>;

    // Verify deletion was actually scheduled
    if (!profile.deletedAt) {
      throw new Error("No deletion scheduled for this account");
    }

    // Verify we're still within the grace period
    if (profile.deletedAt < Date.now()) {
      throw new Error("Grace period has expired. Account deletion cannot be cancelled.");
    }

    // Cancel the scheduled deletion job if it exists
    if (profile.scheduledDeletionJobId) {
      await ctx.scheduler.cancel(profile.scheduledDeletionJobId);
    }

    // Clear deletedAt and scheduledDeletionJobId on the user profile
    await ctx.db.patch(profile._id, {
      deletedAt: undefined,
      scheduledDeletionJobId: undefined,
      updatedAt: Date.now(),
    });

    // Also clear deletedAt on the users table
    await ctx.db.patch(userId, {
      deletedAt: undefined,
    });

    // Audit: account deletion cancelled (CRITICAL — legal record)
    const updatedProfile = await ctx.db.get(profile._id);
    if (updatedProfile) {
      await logUpdate(ctx, "userProfiles", profile._id, oldDoc, updatedProfile as Record<string, unknown>);
    }

    return { success: true };
  },
});

/**
 * Internal helper to prepare an account for immediate deletion.
 *
 * Cancels the scheduled job, sets deletedAt to the past so the
 * permanentlyDeleteAccount guard passes, and returns user info for email.
 */
export const prepareImmediateDeletion = internalMutation({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, { userId }) => {
    // Asked at the write: a password reset can end the session after the action looked.
    if ((await signedInNow(ctx)) !== userId) throw new Error("Not authenticated");
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    if (!profile) {
      throw new Error("User profile not found");
    }

    if (!profile.deletedAt) {
      throw new Error("No deletion scheduled for this account");
    }

    if (profile.deletedAt < Date.now()) {
      throw new Error("Grace period has expired. Account is being deleted automatically.");
    }

    // Cancel the existing scheduled deletion job
    if (profile.scheduledDeletionJobId) {
      await ctx.scheduler.cancel(profile.scheduledDeletionJobId);
    }

    // Get user info for email before deletion
    const user = await ctx.db.get(userId);
    const email = user?.email;
    const userName = accountFirstName(profile, user) ?? user?.email ?? "User";

    // Set deletedAt to past so permanentlyDeleteAccount guard passes
    await ctx.db.patch(userId, {
      deletedAt: Date.now() - 1000,
    });
    await ctx.db.patch(profile._id, {
      deletedAt: Date.now() - 1000,
      scheduledDeletionJobId: undefined,
      updatedAt: Date.now(),
    });

    return { email, userName };
  },
});

/**
 * Immediately delete a user's account.
 *
 * This bypasses the 30-day grace period for users who have already
 * scheduled deletion. Sends a confirmation email, then permanently
 * deletes all user data.
 *
 * Precondition: User must have an active scheduled deletion (deletedAt set and in future), and prove it's them
 * (convex/lib/provenNow.ts). A page from before the password was asked for sends none, and shows what's thrown.
 *
 * @returns Object with success status
 */
export const immediateAccountDeletion = action({
  args: { password: v.optional(v.string()) },
  handler: async (ctx, { password }): Promise<{ success: boolean; message: string }> => {
    const identity = await openIdentity(ctx);
    const me: Asking | null = identity && (await ctx.runQuery(internal.deleteNow.who, {}));
    if (!identity || !me) {
      throw new Error("Not authenticated");
    }
    const unproven = await refuseUnproven(ctx, me, password);
    if (unproven) {
      const noBox = me.hasPassword && password === undefined;
      throw new ConvexError(noBox ? "Reload this page, then enter your password to delete your account now." : unproven.message);
    }
    const userId = extractUserIdFromAction(identity.subject);

    // Prepare: cancel scheduled job, set deletedAt to past, get user info
    const { email, userName } = await ctx.runMutation(
      internal.users.prepareImmediateDeletion,
      { userId }
    );

    // Send confirmation email before deletion
    if (email) {
      try {
        await ctx.runAction(
          internal.notificationActions.sendAccountDeletionEmail,
          { to: email, userName, immediate: true }
        );
      } catch (emailError) {
        // Log but don't block deletion on email failure
        log.error("Failed to send immediate deletion email", {
          error: emailError instanceof Error ? emailError.message : "Unknown error",
        });
        await recordError(ctx, "action", "users.immediateAccountDeletion.email", emailError, { userId });
      }
    }

    // Permanently delete all user data + external cleanup (calendar + Resend).
    await ctx.runAction(internal.accountDeletion.cleanupAndPurge, { userId });

    return { success: true, message: "Account permanently deleted" };
  },
});

/**
 * Delete profiles whose user record no longer exists.
 *
 * "Delete now" could leave one behind: the account was purged while the
 * browser was still signed in, and `ensureUserProfile` built a fresh profile
 * for it. That path is closed; this removes any that remain. Dry run by
 * default: `npx convex run users:purgeOrphanProfiles '{"apply": true}' --prod`.
 */
export const purgeOrphanProfiles = internalMutation({
  args: { apply: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const orphans: string[] = [];
    for await (const profile of ctx.db.query("userProfiles")) {
      if ((await ctx.db.get(profile.userId)) === null) {
        orphans.push(profile._id);
        if (args.apply) await ctx.db.delete(profile._id);
      }
    }
    return { applied: args.apply === true, orphans };
  },
});

/** Convex Auth's own sign-in limit (its default: 10 failed attempts an hour per account, refilling steadily). */
const SIGN_IN_ATTEMPTS_PER_HOUR = 10;

/**
 * One attempt at an older Scrypt hash, for the sign-in action's upgrade (convex/auth.ts upgradeLegacyPassword), under
 * the same per-account limit the library applies: an account over it gets null (the library then refuses it), and
 * otherwise one attempt is used up now, in this transaction, before the action checks the password, so parallel
 * guesses can't pass the limit. A right password gives the attempt back (upgradePasswordHash). Internal: a hash never
 * leaves the server.
 */
export const legacyPasswordAttempt = internalMutation({
  args: { email: v.string() },
  returns: v.union(v.object({ secret: v.string() }), v.null()),
  handler: async (ctx, { email }) => {
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) => q.eq("provider", "password").eq("providerAccountId", email))
      .unique();
    if (!account?.secret || !isLegacyHash(account.secret)) return null;
    const now = Date.now();
    const limit = await ctx.db
      .query("authRateLimits")
      .withIndex("identifier", (q) => q.eq("identifier", account._id))
      .unique();
    const refill = SIGN_IN_ATTEMPTS_PER_HOUR / (60 * 60 * 1000);
    const left = limit
      ? Math.min(SIGN_IN_ATTEMPTS_PER_HOUR, limit.attemptsLeft + (now - limit.lastAttemptTime) * refill)
      : SIGN_IN_ATTEMPTS_PER_HOUR;
    if (left < 1) return null;
    if (limit) await ctx.db.patch(limit._id, { attemptsLeft: left - 1, lastAttemptTime: now });
    else await ctx.db.insert("authRateLimits", { identifier: account._id, attemptsLeft: left - 1, lastAttemptTime: now });
    return { secret: account.secret };
  },
});

/**
 * What a finished password reset does beyond the library's own part. The library ends the site's other sessions; this
 * ends the Chrome extension's too, and the account's notifications, whichever browser they went to. And it gives the
 * account back its sign-in attempts: without that, someone who reset after ten wrong tries was still refused with the new
 * password on their other devices.
 */
export const afterPasswordReset = internalMutation({
  args: { email: v.string(), keep: v.id("authSessions") },
  returns: v.null(),
  handler: async (ctx, { email, keep }) => {
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) => q.eq("provider", "password").eq("providerAccountId", email))
      .unique();
    if (!account) return null;
    await endSessions(ctx, account.userId, keep);
    await stopPush(ctx, account.userId);
    const limit = await ctx.db
      .query("authRateLimits")
      .withIndex("identifier", (q) => q.eq("identifier", account._id))
      .unique();
    if (limit) await ctx.db.delete(limit._id);
    return null;
  },
});

/**
 * Swaps an older Scrypt hash for the new one after the action checked the password, only while the stored hash is still
 * the one it checked, and clears the attempt it used (as the library does after a right password).
 */
export const upgradePasswordHash = internalMutation({
  args: { email: v.string(), previous: v.string(), secret: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { email, previous, secret }) => {
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) => q.eq("provider", "password").eq("providerAccountId", email))
      .unique();
    if (!account || account.secret !== previous) return false;
    await ctx.db.patch(account._id, { secret });
    const limit = await ctx.db
      .query("authRateLimits")
      .withIndex("identifier", (q) => q.eq("identifier", account._id))
      .unique();
    if (limit) await ctx.db.delete(limit._id);
    return true;
  },
});
