/**
 * The one browser an account's notifications go to (`pushSubscription` on the profile), taken off when someone signs out
 * of it (pushSubscriptions.leaveBrowser), signs out their other devices, finishes a password reset or undoes a change of
 * email address, and when Google says their account was taken over. An idle sign-out takes nothing off. The follows a browser made with no account are its own rows, and none of this touches them.
 */
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** The address inside a saved subscription, or null when it can't be read. Never returned to a page or logged. */
function addressOf(subscription: string): string | null {
  try {
    const { endpoint } = JSON.parse(subscription) as { endpoint?: unknown };
    return typeof endpoint === "string" ? endpoint : null;
  } catch {
    return null;
  }
}

/** Stops the account's notifications if they go to a browser `these` names; every one, unless it's given. True when they were stopped. */
export async function stopPush(
  ctx: MutationCtx,
  userId: Id<"users">,
  these: (address: string | null) => boolean = () => true,
): Promise<boolean> {
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .first();
  if (!profile?.pushSubscription || !these(addressOf(profile.pushSubscription))) return false;
  await ctx.db.patch(profile._id, { pushSubscription: undefined, pushNotificationsEnabled: false, updatedAt: Date.now() });
  return true;
}
