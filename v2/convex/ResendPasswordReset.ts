import { Email } from "@convex-dev/auth/providers/Email";
import { ConvexError } from "convex/values";
import { generateSecureOTP } from "./lib/crypto";
import { isEmailBlocked } from "./lib/emailBlocklist";
import { chargeAuthMail, recordAuthSend, type ChargeCtx } from "./lib/authMailGate";
import { noteResetOutcome } from "./lib/authOutcomes";
import { recordError } from "./lib/errorRecording";
import { AUTH_CODE_MAX_AGE_S } from "./lib/authCodeTtl";
import { withoutEmails } from "./lib/redactEmails";

// See ResendOTP.ts: @convex-dev/auth passes the Convex action ctx as a 2nd arg
// at runtime under its own @ts-expect-error (the @auth/core EmailConfig type
// only declares one param). We type the minimum ctx surface recordError and the
// sending limit (convex/lib/authMailGate.ts) need.
type SendCtx = ChargeCtx & {
  scheduler: { runAfter: (delay: number, fn: unknown, args: unknown) => Promise<unknown> };
};

export const ResendPasswordReset = Email({
  id: "resend-password-reset",
  // The 10 minutes the email states; the library's default is an hour (convex/lib/authCodeTtl.ts).
  maxAge: AUTH_CODE_MAX_AGE_S,
  async generateVerificationToken() {
    // 12-char alphanumeric: 30^12 = 5.3 * 10^17 combinations (vs 10^8 for 8-digit)
    return generateSecureOTP();
  },
  async sendVerificationRequest(
    { identifier: email, token }: { identifier: string; token: string },
    ctx?: SendCtx,
  ) {
    // Blocklist guard — silent-by-design, same as ResendOTP.
    if (isEmailBlocked(email)) {
      console.warn(`[ResendPasswordReset] Skipping: blocklisted recipient`);
      return;
    }

    // Counted before anything leaves: 5 codes an hour per address and 80 a
    // day site-wide (convex/authMail.ts). Throws a "too many" ConvexError.
    await chargeAuthMail(ctx, email);

    // Loaded only when a code is sent. This file is part of every sign-in and session refresh, and the email renderer is
    // most of a megabyte, which each cold start waited nearly two seconds for.
    const [{ mailClient }, { htmlAndText }, { PasswordResetCode }] = await Promise.all([
      import("./lib/realMail"),
      import("./lib/emailRender"),
      import("../src/emails/PasswordResetCode"),
    ]);
    const resend = mailClient(process.env.AUTH_RESEND_KEY!);

    const { html, text } = await htmlAndText(PasswordResetCode({ code: token }));

    const sent = await resend.emails.send({
      from: "PERM Tracker <noreply@permtracker.app>",
      to: [email],
      subject: "PERM Tracker: Password reset code",
      html,
      text,
    });
    const { error } = sent;
    if (error) {
      // Same rationale as ResendOTP: record to the error pipeline AND throw a
      // ConvexError so the reset UI surfaces a real failure instead of silently
      // advancing to the code-entry form for a code that never sent.
      console.error(`[ResendPasswordReset] Failed to send reset email:`, withoutEmails(error.message));
      if (ctx) await recordError(ctx, "action", "ResendPasswordReset.send", error);
      throw new ConvexError(
        "We couldn't send your password reset code right now. Please try again in a moment.",
      );
    }
    await recordAuthSend(ctx, sent);
    // For the morning report: codes sent against resets completed (convex/lib/authOutcomes.ts).
    await noteResetOutcome(ctx, "resetSent");
  },
});
