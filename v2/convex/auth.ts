import Google from "@auth/core/providers/google";
import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth, retrieveAccount, type ConvexAuthConfig } from "@convex-dev/auth/server";
import { ConvexError, GenericId, v } from "convex/values";
import { ResendOTP } from "./ResendOTP";
import { ResendPasswordReset } from "./ResendPasswordReset";
import { DataModel } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { internalAction, query, type ActionCtx, type MutationCtx } from "./_generated/server";
import { refuseLockedAccount } from "./lib/accountLock";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { recordError } from "./lib/errorRecording";
import { validateUserName } from "./lib/nameValidation";
import { codeFlowV, guardCodeFlows, hashPass, needsCodePass, requireSignupPass } from "./lib/turnstilePass";
import { CODES_ASKED_OFTEN, countedFirst } from "./lib/authMailGate";
import { CODE_PASSWORD_WRONG } from "./lib/codeLink";
import { codeTagOf } from "./lib/codeTag";
import { noteResetOutcome } from "./lib/authOutcomes";
import { countResetOutcomes } from "./lib/resetOutcomes";
import { POLICY_CONSENT_VERSION, signupPolicyVersion } from "./lib/policyConsent";
import { isPlausibleEmail } from "./lib/emailShape";
import { accountAddress, dropUnprovenPasswords } from "./lib/accountLinks";
import { heldForUndo } from "./lib/movedFrom";
import { hashPassword, verifyPassword } from "./lib/passwordHash";
import { codeAsSent } from "./lib/crypto";

/**
 * Post-auth hook: ensure user profile exists and record login.
 *
 * IMPORTANT: This logic lives here (not in afterUserCreatedOrUpdated) because
 * the Convex Auth library skips afterUserCreatedOrUpdated when a custom
 * createOrUpdateUser callback is defined. Since we define createOrUpdateUser
 * for email-based account linking, we must call these directly.
 *
 * @see https://labs.convex.dev/auth/api_reference/server — createOrUpdateUser
 * @see node_modules/@convex-dev/auth/src/server/implementation/users.ts
 */
async function onAuthEvent(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  userId: GenericId<"users">,
) {
  // Ensure user profile exists (idempotent — no-op if profile already exists)
  try {
    await ctx.runMutation(internal.users.ensureUserProfileInternal, {
      userId,
    });
  } catch (error) {
    // Log but don't block auth — PendingTermsHandler has a client-side safety net
    console.error(
      `[auth] Failed to ensure user profile for ${userId}:`,
      error instanceof Error ? error.message : error
    );
    await recordError(ctx, "mutation", "auth.createOrUpdateUser.ensureProfile", error, { userId });
  }

  // NOTE: Login tracking is handled client-side via LoginTracker component.
  // The createOrUpdateUser callback only fires for OAuth and new accounts,
  // NOT for password sign-ins of existing users (retrieveAccountWithCredentials
  // bypasses it). Client-side tracking covers all auth flows reliably.
}

/**
 * The auth callbacks. Exported so tests can drive the real hook
 * (convex/__tests__/turnstilePass.test.ts); convexAuth() below uses this object.
 */
export const authCallbacks = {
  /**
   * Custom user creation/update to prevent duplicate accounts.
   *
   * This callback links accounts by verified email address:
   * - If a user with the same email already exists, link to that user
   * - Otherwise create a new user
   *
   * This prevents the issue where signing up with email/password and then
   * signing in with Google OAuth (same email) creates two separate accounts.
   *
   * Both Google OAuth and our Password provider (with OTP verification) are
   * "trusted" providers - they verify email ownership before allowing sign-in.
   *
   * NOTE: afterUserCreatedOrUpdated is NOT called when createOrUpdateUser
   * is defined (library short-circuits). All post-auth logic (profile creation,
   * login tracking) is handled via onAuthEvent() at each return point.
   */
  async createOrUpdateUser(ctx, args) {
    // If there's already an existing user (e.g., returning user), use that
    if (args.existingUserId) {
      // Optionally update user fields from the latest profile data
      const updates: Record<string, unknown> = {};

      if (args.profile.name) {
        updates.name = args.profile.name;
      }
      if (args.profile.image) {
        updates.image = args.profile.image;
      }

      // Only patch if there are updates
      if (Object.keys(updates).length > 0) {
        await ctx.db.patch(args.existingUserId, updates);
      }
      // A Google sign-in proves the address, so a password on the account that no code ever proved goes.
      if (args.type === "oauth") {
        await dropUnprovenPasswords(ctx as unknown as MutationCtx, args.existingUserId);
      }

      await onAuthEvent(ctx, args.existingUserId);
      return args.existingUserId;
    }

    // A new password account needs the pass from a passed Turnstile check,
    // before it can create a user or link to one. Throws when it's missing,
    // used or expired. The library types ctx over any data model; at run
    // time it is this deployment's.
    await requireSignupPass(ctx as unknown as MutationCtx, args);

    // Check if a user with this email already exists.
    // Normalize before BOTH the lookup and the insert so Google (any casing)
    // matches the normalized stored value and we never create a duplicate.
    const email = accountAddress(args.profile.email) || undefined;
    // Google's own answer on whether this address is the Google account's. An unverified one never makes a user or
    // links to one: linking would hand an existing account over (the admin's included: requireAdmin is email
    // equality), and a new user would hold the address unproven, so a later password sign-up for it would link to a
    // user whoever holds the Google account can sign in to. Only an explicit false refuses; a profile without the
    // flag signs in as before.
    if (args.type === "oauth" && args.profile.emailVerified === false) {
      throw new ConvexError(UNVERIFIED_GOOGLE_EMAIL);
    }
    if (email) {
      // Use the "email" index (schema.ts line 62) for O(1) lookup instead of full table scan.
      /* eslint-disable @typescript-eslint/no-explicit-any -- Convex FilterApi can't resolve "email" index */
      const existingUser = await (ctx.db.query("users") as any)
        .withIndex("email", (q: any) => q.eq("email", email))
      /* eslint-enable @typescript-eslint/no-explicit-any */
        .first();

      if (existingUser) {
        // Link to the existing user account. A password sign-up links here before its code is entered, so only a
        // Google sign-in, which proved the address, fills in a missing name or picture, and takes off any password
        // nobody proved: a password links to someone else's account only by its code (Password's `verify`).
        if (args.type === "oauth") {
          const updates: Record<string, unknown> = {};
          if (args.profile.name && !existingUser.name) {
            updates.name = args.profile.name;
          }
          if (args.profile.image && !existingUser.image) {
            updates.image = args.profile.image;
          }
          if (Object.keys(updates).length > 0) {
            await ctx.db.patch(existingUser._id, updates);
          }
          await dropUnprovenPasswords(ctx as unknown as MutationCtx, existingUser._id);
        }

        await onAuthEvent(ctx, existingUser._id);
        return existingUser._id;
      }
    }

    // An account that left this address in the last week may need it back (convex/emailMove.ts).
    // A password sign-up hasn't proved the address is theirs, so it's refused in the library's own words for an address
    // that has an account, which say nothing about this one.
    if (email && (await heldForUndo(ctx as unknown as MutationCtx, email))) {
      throw args.type === "oauth" ? new ConvexError(ADDRESS_HELD) : new Error(`Account ${email} already exists`);
    }

    // No existing user found, create a new one.
    // Insert the normalized email so the stored value matches the lookup key.
    // A new account agrees to the policy as it reads today (the sign-in page says so), so it's never asked to
    // accept a change it signed up under (convex/lib/policyConsent.ts).
    const newUserId = await ctx.db.insert("users", {
      name: args.profile.name,
      image: args.profile.image,
      email,
      policyAcceptedVersion: POLICY_CONSENT_VERSION,
      policyAcceptedAt: Date.now(),
      signupPolicyVersion: signupPolicyVersion(),
    });

    await onAuthEvent(ctx, newUserId);
    return newUserId;
  },

  /** Every way of signing in, Google, a password, an emailed code or a reset, makes its session through here. */
  async beforeSessionCreation(ctx, { userId }) {
    await refuseLockedAccount(ctx as unknown as MutationCtx, userId);
  },

  // NOTE: afterUserCreatedOrUpdated is intentionally removed.
  // The Convex Auth library skips this callback entirely when createOrUpdateUser
  // is defined (see node_modules/@convex-dev/auth/src/server/implementation/users.ts
  // lines 58-63). All post-auth logic is now in onAuthEvent() called from
  // createOrUpdateUser above.
} satisfies NonNullable<ConvexAuthConfig["callbacks"]>;

const BAD_ADDRESS = "Enter a valid email address";

/** What a Google sign-in is refused with when an account moved off its address this week. */
export const ADDRESS_HELD =
  "An account that used this address just changed its email, so the address can't open a new account for a few days. Try again next week, or use another address.";

/** What a Google sign-in with an address Google hasn't verified is told. */
export const UNVERIFIED_GOOGLE_EMAIL =
  "Google hasn't verified this email address, so it can't be used to sign in here. Verify it with Google, or use your email and a password.";

/**
 * Convex Auth's default OIDC profile, plus Google's email_verified claim, which the default drops. Same id (the
 * account's `sub`), so every existing Google sign-in keeps its account.
 */
export function googleProfile(p: Record<string, unknown>) {
  const out: Record<string, string | boolean> = { id: String(p.sub ?? p.id) };
  if (typeof p.name === "string") out.name = p.name;
  if (typeof p.email === "string") out.email = p.email;
  if (typeof p.picture === "string") out.image = p.picture;
  if (typeof p.email_verified === "boolean") out.emailVerified = p.email_verified;
  return out as { id: string; name?: string; email?: string; image?: string; emailVerified?: boolean };
}

const password = Password<DataModel>({
  verify: ResendOTP,
  reset: ResendPasswordReset,
  // Native PBKDF2 instead of the library's Scrypt, which ran past the 1-second mutation limit (convex/lib/passwordHash.ts).
  crypto: { hashSecret: hashPassword, verifySecret: verifyPassword },
  profile(params) {
    // Server-side name validation — rejects URLs, emojis, excessive length, etc.
    // Throws on violation → Convex Auth surfaces the error to the client
    // WITHOUT creating a user record or firing any emails.
    // See convex/lib/nameValidation.ts for the full rule set.
    //
    // The Turnstile check runs in convex/turnstile.ts (profile() is sync,
    // so it can't call Cloudflare). A passing check returns a one-time
    // pass; the form sends it as `turnstilePass`, it rides the profile to
    // createOrUpdateUser below, which uses it up and refuses a new
    // password account without one. It is never written to the user.
    // Its refusal as a ConvexError, like the password rule below: a plain Error is masked as
    // "Server Error" in production, which the sign-up page reads as "this email already has an
    // account" (isExistingAccountError), so a name the server refused said the wrong thing.
    // The address first, and as a ConvexError for the same reason: this hook runs on every password flow, and a
    // blank or missing address had become an account id ("") or a masked TypeError. isPlausibleEmail caps the
    // length before its pattern runs.
    const email = accountAddress(params.email);
    if (!isPlausibleEmail(email)) throw new ConvexError(BAD_ADDRESS);
    let validatedName: string;
    try {
      validatedName = validateUserName(params.name as string | undefined);
    } catch (e) {
      throw new ConvexError(e instanceof Error ? e.message : "Invalid name");
    }
    // Normalize email at the source: the Password provider uses the returned
    // email as the account id, and createOrUpdateUser links accounts by an
    // exact email-index match. Without normalization, "Name@X.com" (password)
    // and "name@x.com" (Google) become two accounts, and mixed-case emails
    // dodge the suspension lookup (which lowercases). Lowercase + trim here
    // and in createOrUpdateUser so stored value, account id, and lookup agree.
    return {
      email,
      name: validatedName || undefined,
      ...(typeof params.turnstilePass === "string" ? { turnstilePass: params.turnstilePass } : {}),
    };
  },
  validatePasswordRequirements(password: string | undefined) {
    // Skip validation if password is undefined (happens during reset flow initial step)
    // eslint-disable-next-line security/detect-possible-timing-attacks -- not a secret comparison: this is an existence check (=== undefined) for the reset-flow initial step, no constant-time guarantee needed
    if (password === undefined) return;
    if (password.length < 8) {
      // A ConvexError, so production shows this message instead of masking it as "Server Error".
      throw new ConvexError("Password must be at least 8 characters");
    }
    // Spaces inside a passphrase stay; nothing but spaces made an account until Nov 26 2026.
    if (!password.trim()) {
      throw new ConvexError("A password can't be only spaces");
    }
  },
});

/**
 * The Password provider, its authorize guarded: "reset" and a code-less "email-verification" send a code
 * without checking a password, so each first uses up a pass from a passed Turnstile check
 * (needsCodePass and guardCodeFlows in convex/lib/turnstilePass.ts). The reset form sends the pass as
 * `turnstilePass`. Exported so tests drive the live provider.
 */
/** The provider as convexAuth() reads it: its real settings, guarded authorize included, under `options`. */
type GuardedPassword = typeof password & {
  options: { authorize: NonNullable<typeof password.authorize> };
};

const settingsOf = (provider: typeof password) => (provider as unknown as GuardedPassword).options;

// Annotated, so this module's types don't depend on `internal`, whose types are built from this module.
export const passwordProvider: GuardedPassword = guardPasswordProvider(password);

/**
 * ConvexCredentials keeps the provider's real settings under `options` (its top-level authorize is a stub
 * returning null), and convexAuth() merges `options` over the provider (provider_utils.js). So the guard
 * wraps `options.authorize`, the one that runs.
 */
function guardPasswordProvider(provider: typeof password): GuardedPassword {
  const options = settingsOf(provider);
  return {
    ...provider,
    options: {
      ...options,
      // Outermost, the count of how each reset ends (convex/lib/authOutcomes.ts); inside it, the pass check; inside
      // that, the one address every flow reads.
      authorize: countResetOutcomes(
        guardCodeFlows(
          oneAddress(upgradeLegacyPassword(options.authorize)),
          (ctx, pass): Promise<boolean> => ctx.runMutation(internal.turnstilePasses.consume, { pass }),
        ),
        (ctx, kind): Promise<void> => noteResetOutcome(ctx, kind),
      ),
    },
  };
}

/**
 * Every flow reads the address the way the account is filed (accountAddress). Convex Auth compares the address a code
 * is checked with to the account's own, so without this "Pat@Example.com" could never pass the code its own sign-up,
 * sign-in or reset sent. An emailed code is read as it was sent (codeAsSent): the sign-up, sign-in and reset boxes send
 * it as typed. A code asked for with no password is answered here, the same for every address (users.codeAsked). A page's
 * key goes on with the code its sign-up or sign-in sends (convex/lib/codeTag.ts).
 */
function oneAddress(authorize: GuardedPassword["options"]["authorize"]): GuardedPassword["options"]["authorize"] {
  return async (params, ctx) => {
    const addressed = typeof params.email === "string" ? { ...params, email: accountAddress(params.email) } : params;
    // A code of only spaces stays as sent, so it's refused as the wrong code and never read as a request for one.
    const p =
      typeof addressed.code === "string" && addressed.code.trim()
        ? { ...addressed, code: codeAsSent(addressed.code) }
        : addressed;
    if (needsCodePass(p)) {
      if (typeof p.email !== "string" || !isPlausibleEmail(p.email)) throw new ConvexError(BAD_ADDRESS);
      const taken: boolean = await ctx.runMutation(internal.users.codeAsked, { email: p.email, flow: p.flow === "reset" ? "reset" : "email-verification" });
      if (!taken) throw new ConvexError(CODES_ASKED_OFTEN);
      return null;
    }
    if (p.flow === "reset-verification") {
      // The library reads this step without a code as a request for one, and would email it with no security check.
      if (typeof p.code !== "string" || p.code === "") throw new Error("Could not verify code");
      if (typeof p.email !== "string") throw new ConvexError(BAD_ADDRESS);
      await ctx.runMutation(internal.users.resetCodeComing, { email: p.email, codeHash: await hashPass(p.code) });
    }
    // The button in a code's email opens on a page that can't tell who asked for the code. Whoever signs up with someone
    // else's address chose the password, and the mailbox's owner would prove it for them, so that page sends the
    // password too, and a wrong one is refused with the code unused.
    if (p.flow === "email-verification" && typeof p.password === "string") {
      if (typeof p.email !== "string") throw new ConvexError(BAD_ADDRESS);
      // One answer for a wrong password, no account and too many tries, so it never says an address has an account. A
      // fault of ours goes on as one.
      if ((await passwordAnswer(ctx, p.email, p.password)) !== "right") throw new ConvexError(CODE_PASSWORD_WRONG);
    }
    const codeTag = await codeTagOf(p.codeKey);
    const sending: typeof ctx & { codeTag?: string } = countedFirst(codeTag ? { ...ctx, codeTag } : ctx);
    const result = await authorize(p, sending);
    // Only after the library accepted the code and set the password: it throws otherwise.
    if (p.flow === "reset-verification" && result?.sessionId && typeof p.email === "string") {
      try {
        await ctx.runMutation(internal.users.afterPasswordReset, { email: p.email, keep: result.sessionId });
      } catch (error) {
        // The password is changed, so the person isn't told it failed. We are: the extension may still be signed in.
        await recordError(ctx, "action", "auth.afterPasswordReset", error, { userId: result.userId });
      }
    }
    return result;
  };
}

/**
 * A sign-in to an account whose hash is still Lucia's Scrypt checks the password here, in the action, and swaps the hash
 * for the new one before the library checks it inside its 1-second mutation (convex/lib/passwordHash.ts). Each check
 * uses up one of the account's sign-in attempts first, under the library's own limit; a wrong password keeps the hash
 * and is refused here.
 */
function upgradeLegacyPassword(
  authorize: GuardedPassword["options"]["authorize"],
): GuardedPassword["options"]["authorize"] {
  return async (params, ctx) => {
    if (params.flow === "signIn" && typeof params.email === "string" && typeof params.password === "string") {
      // The attempt is counted against the account's sign-in limit before the check (legacyPasswordAttempt).
      const attempt = await ctx.runMutation(internal.users.legacyPasswordAttempt, { email: params.email });
      if (attempt) {
        // The library's own words for a wrong password. Its check of an older hash can only run out of time.
        if (!(await matchesOlderHash(ctx, params.password, attempt.secret))) throw new Error("InvalidSecret");
        await ctx.runMutation(internal.users.upgradePasswordHash, {
          email: params.email,
          previous: attempt.secret,
          secret: await hashPassword(params.password),
        });
      }
    }
    return authorize(params, ctx);
  };
}

/** Sends the code users.codeAsked found an account for. Nobody waits for it, so a failure is told to us alone. */
export const sendCode = internalAction({
  args: { email: v.string(), flow: codeFlowV },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    // The library's own action adds its settings to ctx; sending a code reads only the email's theme from them.
    const withSettings = { ...ctx, auth: { ...ctx.auth, config: { theme: {} } } };
    try {
      await settingsOf(password).authorize(args, countedFirst(withSettings) as unknown as Parameters<GuardedPassword["options"]["authorize"]>[1]);
    } catch (error) {
      // A ConvexError is a limit reached or an email that didn't leave, each already counted or recorded where it's thrown.
      if (error instanceof ConvexError) console.warn("[auth] a code wasn't sent:", error.data);
      else await recordError(ctx, "action", "auth.sendCode", error);
    }
    return null;
  },
});

/** Whether a password is the account's: the sign-in's own check, older hashes and the account's limit on wrong tries included. */
async function passwordAnswer(
  ctx: Parameters<GuardedPassword["options"]["authorize"]>[1],
  email: string,
  password: string,
): Promise<"right" | "wrong" | "often"> {
  const check = upgradeLegacyPassword(async (_params, c) => {
    await retrieveAccount(c, { provider: "password", account: { id: email, secret: password } });
    return null;
  });
  try {
    await check({ flow: "signIn", email, password }, ctx);
    return "right";
  } catch (error) {
    const said = error instanceof Error ? error.message : "";
    if (said.includes("TooManyFailedAttempts")) return "often";
    if (said.includes("InvalidSecret") || said.includes("InvalidAccountId")) return "wrong";
    throw error;
  }
}

/** A signed-in person's password, asked again (convex/emailMove.ts). Here, so only this file loads the sign-in library. */
export const checkPassword = internalAction({
  args: { email: v.string(), password: v.string() },
  returns: v.union(v.literal("right"), v.literal("wrong"), v.literal("often")),
  handler: (ctx, { email, password }): Promise<"right" | "wrong" | "often"> =>
    passwordAnswer(ctx as unknown as Parameters<typeof passwordAnswer>[0], email, password),
});

/** The older hash's check: native in Node, or the slow one in this runtime if Node couldn't answer. */
async function matchesOlderHash(ctx: Pick<ActionCtx, "runAction">, password: string, stored: string): Promise<boolean> {
  try {
    return await ctx.runAction(internal.legacyPassword.matches, { password, stored });
  } catch (error) {
    // The error's name only: a validation error's text repeats its arguments, and one of them is the password.
    console.warn("[auth] the native password check failed", error instanceof Error ? error.name : "unknown");
    return verifyPassword(password, stored);
  }
}

export const { auth, signIn, signOut, store } = convexAuth({
  providers: [
    // PKCE ties Google's answer to the browser that asked for it. State does it again on the way back, before the code is
    // traded, and is what Google's own console asks of every client.
    Google({ profile: googleProfile, checks: ["pkce", "state"] }),
    passwordProvider,
  ],
  callbacks: authCallbacks,
});

/**
 * The library's own question, asked by the site's proxy and by an open page (SessionKeeper), with one more no: a token
 * whose session has ended, so the person meets the sign-in page and never an app page that can't load.
 */
export const isAuthenticated = query({
  args: {},
  handler: async (ctx): Promise<boolean> => (await getCurrentUserIdOrNull(ctx)) !== null,
});
