/**
 * The new uses of facts an account already saved, each allowed or refused by itself.
 *
 * The Privacy Policy (section 19) promises that a new use of information already given doesn't apply until the person
 * agrees to it. An account that signed up under the text naming these uses agreed to them there, so they're on for it.
 * An account from before is asked once, in one short question inside the feature the use serves, and a no is kept for
 * good. Either kind changes its answer in Settings. Accepting some other policy change never counts as a yes here:
 * its text doesn't name these uses.
 */
import { v, type Infer } from "convex/values";

import { ROAD_DAYS_VERSION, SAVED_FACTS_VERSION } from "./policyConsent";

/** An OPT case's days and the first day to file the N-400, in reminders and on outside calendars; a pending step's
 * receipt date, for the inquiry reminder; on shared cases, the firm's name and the visa number's answer; and a DACA, TPS
 * or asylum case's days, in reminders and the Monday email. */
export const SAVED_FACT_USES = ["opt", "n400", "inquiry", "firmName", "sharedVisa", "roadDays"] as const;
export type SavedFactUse = (typeof SAVED_FACT_USES)[number];

export const savedFactUseValidator = v.union(
  v.literal("opt"),
  v.literal("n400"),
  v.literal("inquiry"),
  v.literal("firmName"),
  v.literal("sharedVisa"),
  v.literal("roadDays"),
);

/** One answer: what it was, when, and the policy version that named the use. */
const answerValidator = v.object({ yes: v.boolean(), at: v.number(), version: v.string() });

export const savedFactAnswersValidator = v.object({
  opt: v.optional(answerValidator),
  n400: v.optional(answerValidator),
  inquiry: v.optional(answerValidator),
  firmName: v.optional(answerValidator),
  sharedVisa: v.optional(answerValidator),
  roadDays: v.optional(answerValidator),
});

export interface SavedFactAccount {
  signupPolicyVersion?: string;
  savedFactUses?: Infer<typeof savedFactAnswersValidator>;
}

/** Each use's switch, off until the Privacy Policy names it on the live site. */
const SWITCH: Readonly<Record<SavedFactUse, string>> = {
  opt: "OPT_REMINDERS_OPEN",
  n400: "N400_REMINDERS_OPEN",
  inquiry: "INQUIRY_REMINDER_EMAIL",
  firmName: "CLIENT_FIRM_NAME_OPEN",
  sharedVisa: "SHARED_VISA_STEP_OPEN",
  roadDays: "ROAD_DAYS_REMINDERS_OPEN",
};

/** The policy version whose text first names each use: an account that signed up under it, or a later one, agreed there. */
export function namedIn(use: SavedFactUse): string {
  return use === "roadDays" ? ROAD_DAYS_VERSION : SAVED_FACTS_VERSION;
}

export function savedFactUseOpen(use: SavedFactUse): boolean {
  return process.env[SWITCH[use]] === "on";
}

/** Whether this account allows the use: its own answer, else whether it signed up under the policy naming it. */
export function allowsUse(user: SavedFactAccount | null | undefined, use: SavedFactUse): boolean {
  if (!user) return false;
  const answer = user.savedFactUses?.[use];
  return answer ? answer.yes : (user.signupPolicyVersion ?? "") >= namedIn(use);
}

/** Whether the question may still be put to this account: no answer yet, and not agreed to at sign-up. */
export function asksUse(user: SavedFactAccount, use: SavedFactUse): boolean {
  return user.savedFactUses?.[use] === undefined && !allowsUse(user, use);
}
