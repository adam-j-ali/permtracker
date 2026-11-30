"use node";

/**
 * Cloudflare Turnstile server-side verification.
 *
 * Called by the sign-up, sign-in and reset forms BEFORE @convex-dev/auth's
 * signIn. If the token doesn't verify, the client refuses to proceed.
 *
 * A passing check also returns a one-time pass, and two requests must carry
 * it: a sign-up (the createOrUpdateUser hook in convex/auth.ts refuses a new
 * password account without one) and a password reset, whose code the guarded
 * Password provider won't send without one (convex/lib/turnstilePass.ts).
 * Without that, a script could skip this action and call signIn directly. The
 * check itself can't run inside signIn because Convex Auth's profile() is
 * synchronous and siteverify is a fetch.
 *
 * Also in place:
 *   - convex/lib/nameValidation.ts (blocks the spam name pattern)
 *   - convex/users.ts (welcome + admin emails deferred to post-verify)
 *
 * @module convex/turnstile
 */

import { action } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { recordError } from "./lib/errorRecording";
import { hashPass, newPass } from "./lib/turnstilePass";
import { siteverify } from "./lib/turnstileVerify";

export const verifyTurnstileToken = action({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args): Promise<{ success: boolean; error?: string; pass?: string }> => {
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) {
      // Fail open for local dev with no key; fail closed in production.
      if (process.env.NODE_ENV === "production") {
        // A dropped key in prod hard-blocks ALL signups/resets — a total
        // conversion killer. recordError so it pages instead of hiding in logs.
        console.error("[turnstile] TURNSTILE_SECRET_KEY missing in production");
        await recordError(
          ctx,
          "action",
          "turnstile.missingSecretKeyInProd",
          new Error("TURNSTILE_SECRET_KEY missing in production — all signups/resets blocked"),
        );
        return { success: false, error: "Anti-bot verification unavailable" };
      }
      console.warn("[turnstile] TURNSTILE_SECRET_KEY not set — using test key (dev only)");
    }

    if (!args.token || args.token.trim().length === 0) {
      return { success: false, error: "Missing verification token" };
    }

    const answer = await siteverify(args.token);
    if (answer.wrongSecret) {
      // The site key and the secret aren't one widget's pair: every sign-up and reset is refused until it's fixed, so
      // it pages (Nov 30 2026: three weeks of "verify failed: invalid-input-secret" only in the logs).
      await recordError(
        ctx,
        "action",
        "turnstile.secretRefused",
        new Error("Turnstile refused every secret as the wrong one: the site key and TURNSTILE_SECRET_KEY are two widgets'"),
      );
      return { success: false, error: "Anti-bot verification unavailable" };
    }
    if (answer.result === "unreachable") {
      // Sustained Cloudflare outage: every signup/reset blocked. Make it observable.
      await recordError(ctx, "action", "turnstile.siteverifyUnreachable", new Error("Turnstile siteverify unreachable"));
      return { success: false, error: "Verification service unavailable" };
    }
    if (answer.result !== "pass") {
      return { success: false, error: "Verification failed. Please refresh the page and try again." };
    }

    // Passed. The sign-up has to carry this pass; only its hash is stored.
    const pass = newPass();
    await ctx.runMutation(internal.turnstilePasses.issue, { hash: await hashPass(pass) });
    return { success: true, pass };
  },
});
