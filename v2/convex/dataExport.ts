/**
 * Full Account Data Export (DSAR — Data Subject Access Request)
 *
 * Exports all user data as structured JSON for SOC 2 Privacy compliance.
 * Includes: profile, cases, conversations, notifications, audit logs.
 *
 * SOC 2 P4 — Privacy: Right to access personal data.
 */

import { clientName } from "./lib/connectorClients";
import { loggedFilesWithoutAddresses, withFileAddresses } from "./lib/documents";
import { SITE_URL } from "./lib/links";
import { query } from "./_generated/server";
import { Doc } from "./_generated/dataModel";
import { getCurrentUserId } from "./lib/auth";
import { decryptToken, isEncryptedToken } from "./lib/crypto";

/**
 * Decrypt FEIN for export (handles legacy plaintext gracefully)
 */
async function decryptFeinForExport(fein: string | undefined): Promise<string | undefined> {
  if (!fein) return undefined;
  if (!isEncryptedToken(fein)) return fein;
  try {
    return await decryptToken(fein);
  } catch (e) {
    console.error("FEIN decryption failed during data export", e);
    return "[DECRYPTION_FAILED]";
  }
}

/**
 * Get all account data for the current user (DSAR export).
 *
 * Returns a structured JSON object containing all user data:
 * - User record and profile
 * - All cases (with decrypted FEINs)
 * - The visa status kept on each case
 * - All conversations and messages
 * - All notifications
 * - Audit log entries for this user
 */
export const getFullAccountData = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserId(ctx);

    // User record
    const user = await ctx.db.get(userId);

    // User profile
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    // All cases (non-deleted)
    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .collect();
    const activeCases = cases.filter((c) => c.deletedAt === undefined);

    // Decrypt FEINs for export
    const casesWithDecryptedFein = await Promise.all(
      activeCases.map(async (c) => ({
        ...withFileAddresses(c, SITE_URL),
        employerFein: await decryptFeinForExport(c.employerFein),
      }))
    );

    // All conversations
    const conversations = await ctx.db
      .query("conversations")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .collect();

    // All messages for all conversations
    const messages: Doc<"conversationMessages">[] = [];
    for (const conv of conversations) {
      const convMessages = await ctx.db
        .query("conversationMessages")
        .withIndex("by_conversation_id", (q) =>
          q.eq("conversationId", conv._id)
        )
        .collect();
      messages.push(...convMessages);
    }

    // All notifications
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .collect();

    // Audit logs for this user
    const auditLogs = await ctx.db
      .query("auditLogs")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .collect();

    // The visa status kept on each case, with every change (convex/visaStatus.ts)
    const visaStatuses = await ctx.db
      .query("visaStatuses")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    // Apps connected to the account (never a token or its hash).
    const connected = await ctx.db
      .query("connectorGrants")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    return {
      exportVersion: "1.0",
      exportDate: new Date().toISOString(),
      user: user
        ? {
            id: user._id,
            email: user.email,
            name: user.name,
            createdAt: user._creationTime,
          }
        : null,
      profile: profile
        ? {
            ...profile,
            // Redact sensitive tokens from export
            googleAccessToken: profile.googleAccessToken ? "[REDACTED]" : undefined,
            googleRefreshToken: profile.googleRefreshToken ? "[REDACTED]" : undefined,
            pushSubscription: profile.pushSubscription ? "[REDACTED]" : undefined,
          }
        : null,
      cases: casesWithDecryptedFein,
      visaStatuses,
      connectedApps: connected.map((g) => ({ app: clientName(g.clientId) ?? "An app", connectedAt: g.createdAt })),
      conversations: conversations.map((c) => ({
        ...c,
        messages: messages
          .filter((m) => m.conversationId === c._id)
          .sort((a, b) => a.createdAt - b.createdAt),
      })),
      notifications,
      // Entries from before storage addresses were kept out of the change log still hold them.
      auditLogs: auditLogs.map((l) => ({
        ...l,
        changes: l.changes?.map((c) =>
          c.field === "documents"
            ? { ...c, oldValue: loggedFilesWithoutAddresses(c.oldValue), newValue: loggedFilesWithoutAddresses(c.newValue) }
            : c,
        ),
      })),
    };
  },
});
