/**
 * Validators shared between the digest module and the admin signals query.
 * Kept out of `convex/newsletter.ts` on purpose: a value import from a
 * function module into another function module closes a type cycle through
 * `_generated/api`, and TypeScript resolves the cycle by widening the query's
 * return type to `any`, which then shows up as implicit-any errors in every
 * test that maps over it.
 */
import { v } from "convex/values";

export const issueStatusValidator = v.union(
  v.literal("preview"),
  v.literal("sending"),
  v.literal("sent"),
  v.literal("skipped"),
);

export const adminSummaryValidator = v.object({
  enabled: v.boolean(),
  dailyCap: v.number(),
  staged: v.number(),
  confirmed: v.number(),
  /** One line for the panel: off (with the preview count), ok, or a warning that the Monday build has stopped. */
  health: v.object({
    level: v.union(v.literal("off"), v.literal("ok"), v.literal("warn")),
    message: v.string(),
  }),
  latest: v.union(
    v.null(),
    v.object({
      weekOf: v.string(),
      subject: v.string(),
      status: issueStatusValidator,
      sentCount: v.number(),
      builtAt: v.number(),
      text: v.string(),
    }),
  ),
});

/** The reader's own watched case (newsletterCompose.ts WatchedCase), as the Monday summary's folded week carries it. */
export const watchedCaseValidator = v.object({
  caseNumber: v.string(),
  status: v.union(v.string(), v.null()),
  url: v.string(),
});

/**
 * The week's issue folded into an account holder's Monday summary (convex/newsletter.ts `foldFor`): which issue, and
 * the case the reader watches when it isn't one of their saved cases.
 */
export const foldValidator = v.object({
  weekOf: v.string(),
  watchedCase: v.union(v.null(), watchedCaseValidator),
});
