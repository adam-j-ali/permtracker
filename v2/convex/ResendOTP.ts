import { Email } from "@convex-dev/auth/providers/Email";
import { ConvexError } from "convex/values";
import { generateSecureOTP } from "./lib/crypto";
import { isEmailBlocked } from "./lib/emailBlocklist";
import { AUTH_MAIL_NOT_SENT, chargeAuthMail, recordAuthSend, type ChargeCtx } from "./lib/authMailGate";
import { recordError } from "./lib/errorRecording";
import { AUTH_CODE_MAX_AGE_S } from "./lib/authCodeTtl";
import { codeTags } from "./lib/codeTag";
import { withoutEmails } from "./lib/redactEmails";

// At runtime @convex-dev/auth passes the Convex action ctx as a 2nd arg to the
// email provider's sendVerificationRequest (see node_modules/@convex-dev/auth/
// dist/server/implementation/signIn.js — it does so under its own
// `@ts-expect-error` because the @auth/core EmailConfig type only declares a
// single param). We mirror that here: the params object is typed by the library;
// `ctx` needs `scheduler.runAfter` for recordError and `runMutation` for the
// sending limit (convex/lib/authMailGate.ts), so we type the minimum.
type SendCtx = ChargeCtx & {
  scheduler: { runAfter: (delay: number, fn: unknown, args: unknown) => Promise<unknown> };
  /** The mark for the page waiting to hear about this code (oneAddress in convex/auth.ts). */
  codeTag?: string;
};

export const ResendOTP = Email({
  id: "resend-otp",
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
    // Blocklist guard — these emails must never receive anything from us.
    // Silently skip (silent-by-design) so the auth flow completes for recipients
    // we intentionally never email.
    if (isEmailBlocked(email)) {
      console.warn(`[ResendOTP] Skipping: blocklisted recipient`);
      return;
    }

    // Counted before anything leaves: 5 codes an hour per address and 80 a
    // day site-wide (convex/authMail.ts). Throws a "too many" ConvexError.
    await chargeAuthMail(ctx, email);

    // Loaded only when a code is sent. This file is part of every sign-in and session refresh, and the email renderer is
    // most of a megabyte, which each cold start waited nearly two seconds for.
    const [{ mailClient }, { htmlAndText }, { VerificationCode }] = await Promise.all([
      import("./lib/realMail"),
      import("./lib/emailRender"),
      import("../src/emails/VerificationCode"),
    ]);
    const resend = mailClient(process.env.AUTH_RESEND_KEY!);

    const { html, text } = await htmlAndText(VerificationCode({ code: token }));

    const sent = await resend.emails.send({
      from: "PERM Tracker <noreply@permtracker.app>",
      to: [email],
      subject: "PERM Tracker: Your verification code",
      html,
      text,
      tags: codeTags(ctx),
    });
    const { error } = sent;
    if (error) {
      // The verification token is already stored in the DB, but the email never
      // left. Swallowing here would strand the user on the code-entry screen
      // waiting for a code that will never arrive. Instead: record to the error
      // pipeline (DB + admin email + Sentry) AND throw a ConvexError so the auth
      // UI shows a real error instead of silently advancing. ConvexError's
      // message survives Convex's plain-Error redaction, so the client sees a
      // meaningful message rather than an opaque "Server Error".
      console.error(`[ResendOTP] Failed to send verification email:`, withoutEmails(error.message));
      if (ctx) await recordError(ctx, "action", "ResendOTP.send", error);
      throw new ConvexError(AUTH_MAIL_NOT_SENT);
    }
    await recordAuthSend(ctx, sent);
  },
});
