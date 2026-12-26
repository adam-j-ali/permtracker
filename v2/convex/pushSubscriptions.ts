/**
 * Push Subscription Queries and Mutations
 *
 * Internal queries and mutations for managing push notification subscriptions.
 * These support the pushNotifications.ts action which uses Node.js runtime.
 *
 * QUERIES:
 * - getUserProfileById: Get user profile for push subscription lookup
 *
 * MUTATIONS:
 * - leaveBrowser: Stop the account's notifications in the browser being signed out of
 * - clearPushSubscription: Clear expired/invalid push subscription
 *
 * @module
 */

import { internalQuery, internalMutation, mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { signedInNow } from "./lib/accountLock";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { stopPush } from "./lib/pushAddress";

// ============================================================================
// PUBLIC QUERIES
// ============================================================================

/**
 * Get current user's push subscription profile info.
 *
 * Used by sendTestPush action to get current user's subscription.
 * Returns userId and profile for authenticated users.
 */
export const getCurrentUserPushProfile = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) {
      return null;
    }

    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .filter((q) => q.eq(q.field("deletedAt"), undefined))
      .unique();

    if (!profile) {
      return null;
    }

    return {
      userId: userId,
      pushSubscription: profile.pushSubscription,
      pushNotificationsEnabled: profile.pushNotificationsEnabled,
    };
  },
});

// ============================================================================
// PUBLIC MUTATIONS
// ============================================================================

/**
 * "Sign out" was pressed in this browser: if the account's notifications come here, they stop, and the page says so.
 * Ones that go to another browser are left alone. Pressed is the only time: the idle sign-out never asks (useLeave).
 */
export const leaveBrowser = mutation({
  args: { endpoint: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { endpoint }) => {
    const userId = await signedInNow(ctx);
    return userId !== null && (await stopPush(ctx, userId, (address) => address === endpoint));
  },
});

// ============================================================================
// INTERNAL QUERIES
// ============================================================================

/**
 * Get user profile by user ID (internal use only).
 *
 * Used by sendPushNotification action to get push subscription.
 * Not exposed to the client API.
 */
export const getUserProfileById = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .filter((q) => q.eq(q.field("deletedAt"), undefined))
      .unique();
  },
});

// ============================================================================
// INTERNAL MUTATIONS
// ============================================================================

/**
 * Clear push subscription for a user (internal use only).
 *
 * Called when a push subscription expires or becomes invalid.
 * Removes the subscription and disables push notifications.
 */
export const clearPushSubscription = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    await stopPush(ctx, userId);
  },
});
