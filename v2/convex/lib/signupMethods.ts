/**
 * Sign-ups by method over the last week, for the morning report.
 *
 * Password sign-up failed from about Nov 8 to Nov 30 2026 (the site's Turnstile key and Convex's secret belonged to two
 * widgets, so every token was refused) while Google sign-ups went on: 21 with Google and none with a password in the
 * last week, and nothing in the report said so. Each method failing while the other works is the signature, so the
 * verdict warns when one method has none and the other has enough to tell (SIGNUP_QUIET_FLOOR).
 */
import type { QueryCtx } from "../_generated/server";

export const SIGNUP_WINDOW_DAYS = 7;
/** Sign-ups by the other method before a method with none counts as broken, not quiet. */
export const SIGNUP_QUIET_FLOOR = 5;
/** Enough to count a busy week's new sign-in accounts and stop: a bounded read. */
const READ_CAP = 2_000;
const MS_PER_DAY = 86_400_000;

export interface SignupMethods {
  days: number;
  password: number;
  google: number;
}

/** The week's new sign-in accounts by provider (Convex Auth's authAccounts, one per method a person signs up with). */
export async function readSignupMethods(ctx: QueryCtx, now = Date.now()): Promise<SignupMethods> {
  const since = now - SIGNUP_WINDOW_DAYS * MS_PER_DAY;
  const rows = await ctx.db
    .query("authAccounts")
    .withIndex("by_creation_time", (q) => q.gt("_creationTime", since))
    .take(READ_CAP);
  return {
    days: SIGNUP_WINDOW_DAYS,
    password: rows.filter((r) => r.provider === "password").length,
    google: rows.filter((r) => r.provider === "google").length,
  };
}

/** The report's line, and whether it's a warning. Pure. */
export function signupVerdict(m: SignupMethods): { warn: boolean; line: string } {
  const head = `Sign-ups, ${m.days} days`;
  if (m.password === 0 && m.google >= SIGNUP_QUIET_FLOOR) {
    return {
      warn: true,
      line: `${head}: ${m.google} with Google and none with a password. Try a password sign-up: its bot check or code may be failing.`,
    };
  }
  if (m.google === 0 && m.password >= SIGNUP_QUIET_FLOOR) {
    return {
      warn: true,
      line: `${head}: ${m.password} with a password and none with Google. Try signing up with Google: its sign-in may be failing.`,
    };
  }
  return { warn: false, line: `${head}: ${m.google} with Google, ${m.password} with a password` };
}
