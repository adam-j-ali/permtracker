/**
 * Turning a visa bulletin alert on for an address that's already proved: by its signed-in owner from a saved case
 * (convex/caseBulletinAlert.ts), or by the one-tap link in a certified PERM's email (convex/bulletinStart.ts). Both are
 * a fresh act by the inbox's owner, which a replayed confirm link never is, so a line left before may come back. It
 * starts over then: its first alert is the next movement, not everything since the opt-out.
 */
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { recordConsentAtConfirm } from "./policyConsentStore";

export async function turnOnLine(
  ctx: MutationCtx,
  email: string,
  line: { category: string; country: string; chart?: Doc<"bulletinAlerts">["chart"] },
  source: string,
  now: number,
  /** The reader's own date; left out, a date the alert already holds stays. */
  priorityDate?: string,
): Promise<void> {
  const existing = await ctx.db
    .query("bulletinAlerts")
    .withIndex("by_email_series", (q) => q.eq("email", email).eq("category", line.category).eq("country", line.country).eq("chart", line.chart))
    .first();
  const own = priorityDate !== undefined ? { priorityDate } : {};
  if (existing) {
    const rearmed = existing.unsubscribedAt !== undefined;
    await ctx.db.patch(existing._id, {
      confirmedAt: existing.confirmedAt ?? now,
      pendingSeries: undefined,
      unsubscribedAt: undefined,
      ...(rearmed ? { lastSeenCutoff: undefined, lastSeenBulletin: undefined, source } : {}),
      ...own,
    });
  } else {
    await ctx.db.insert("bulletinAlerts", { email, category: line.category, country: line.country, chart: line.chart, createdAt: now, source, confirmedAt: now, ...own });
  }
  await recordConsentAtConfirm(ctx, email);
}
