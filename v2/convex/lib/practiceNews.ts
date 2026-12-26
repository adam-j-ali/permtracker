/**
 * What the site's owner is told when someone who files or manages cases joins: one email when the account is made (or
 * first says it's on that side), one more when it adds its first case of its own. Never which employer, worker or case.
 * The push to the phone goes through a public service, so it carries no name at all.
 */
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { audienceOf, MANAGING_ROLE } from "./audience";
import { recordError } from "./errorRecording";
import { MS_PER_DAY } from "./time";

/** Long enough for setup to have asked the job (attorney, paralegal, HR, employer) and the company. */
export const LOOK_DELAY_MS = 10 * 60 * 1000;
/** News is news for a day: an account or a first case older than this is never announced late. */
export const NEWS_MAX_AGE_MS = MS_PER_DAY;

const ROLE_WORDS: Record<string, string> = {
  [MANAGING_ROLE]: "someone who manages cases",
  "Immigration Attorney": "an immigration attorney",
  Paralegal: "a paralegal",
  "HR Professional": "an HR professional",
  "Employer/Petitioner": "an employer",
};

/** The role in a sentence: one of setup's own, or the words the person typed. */
export function roleWords(role: string): string {
  return ROLE_WORDS[role] ?? `"${role}"`;
}

/** What there is to say about an account now, or null. Pure, so each rule is tested without a database. */
export function practiceNews(
  profile: Pick<Doc<"userProfiles">, "jobTitle" | "practiceToldAt" | "practiceCaseToldAt">,
  facts: { accountMadeAt: number; firstCaseAt: number | null; rolePicked: boolean; now: number },
): { account: boolean; firstCase: boolean } {
  if (audienceOf(profile.jobTitle) !== "practice") return { account: false, firstCase: false };
  const { accountMadeAt, firstCaseAt, rolePicked, now } = facts;
  return {
    account: profile.practiceToldAt === undefined && (rolePicked || now - accountMadeAt <= NEWS_MAX_AGE_MS),
    firstCase: profile.practiceCaseToldAt === undefined && firstCaseAt !== null && now - firstCaseAt <= NEWS_MAX_AGE_MS,
  };
}

/** True when a change of role is someone saying for the first time that they file or manage cases. */
export function joinsPractice(before: string | null | undefined, after: string | null | undefined): boolean {
  return audienceOf(before) !== "practice" && audienceOf(after) === "practice";
}

/** A case was just added: worth a look only on an attorney-side account whose first case hasn't been told. */
export async function lookAfterCase(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .unique();
  if (profile && profile.practiceCaseToldAt === undefined && audienceOf(profile.jobTitle) === "practice") await lookSoon(ctx, userId);
}

/** Look at an account in ten minutes. Never lets news about an account break what the person was doing. */
export async function lookSoon(ctx: MutationCtx, userId: Id<"users">, rolePicked = false): Promise<void> {
  try {
    await ctx.scheduler.runAfter(LOOK_DELAY_MS, internal.practiceNews.look, { userId, rolePicked });
  } catch (error) {
    await recordError(ctx, "mutation", "practiceNews.lookSoon", error, { userId });
  }
}
