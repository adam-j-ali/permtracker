/**
 * Cloudflare's check that a person is sending, on the review form and the consulate report form (the contact form has
 * had it since Oct 2026). A token that fails is refused. One that's missing, or that Cloudflare couldn't judge, never
 * loses what was sent: the review or the report is kept and marked, so whoever reads it knows.
 *
 * Closed until the Privacy Policy's section 9 names these two forms. The switch is the Convex env var FORM_CHECK_OPEN;
 * anything but "on" is off: the forms ask GET /form-check before drawing the widget, so nothing reaches Cloudflare
 * while it's off, and the routes neither read a token nor mark anything.
 *
 * A rating box tapped in an email (/review/tap) has no check: its sealed link is the proof.
 *
 * @module
 */
import { checkTurnstile } from "./turnstileVerify";

/** The action each form's widget runs under, so one form's token can't stand in for another's. */
export const FORM_CHECK_ACTIONS = { review: "review", consularReport: "consular-report" } as const;
export type FormCheckAction = (typeof FORM_CHECK_ACTIONS)[keyof typeof FORM_CHECK_ACTIONS];

export const FORM_CHECK_FAILED = "The check that you're a person didn't pass. Reload the page and send again.";

export function formCheckOpen(): boolean {
  return process.env.FORM_CHECK_OPEN === "on";
}

/** "ok" (passed, or the switch is off), "refused" (a bad token), or "unchecked" (no token, or Cloudflare didn't answer). */
export async function checkForm(token: unknown, action: FormCheckAction, remoteIp: string): Promise<"ok" | "refused" | "unchecked"> {
  if (!formCheckOpen()) return "ok";
  const result = await checkTurnstile(token, { action, remoteIp });
  return result === "pass" ? "ok" : result === "fail" ? "refused" : "unchecked";
}
