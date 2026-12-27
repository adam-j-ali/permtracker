/**
 * Google Calendar Actions
 *
 * Convex actions for Google Calendar API operations.
 * Actions can make external API calls (unlike mutations/queries).
 *
 * This module handles:
 * - Token refresh when access token expires
 * - Getting valid access tokens for calendar operations
 * - Calendar event CRUD (create, update, delete)
 *
 * Uses Google Calendar REST API v3 directly with fetch.
 * All events are created as all-day events on the user's primary calendar.
 *
 * @see https://developers.google.com/calendar/api/v3/reference/events
 */
"use node";

import { REQUEST_NOTICES } from "./lib/perm/rfeForms";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { openIdentity } from "./lib/accountLock";
import { v, ConvexError } from "convex/values";
import { internal } from "./_generated/api";
import { OAuth2Client } from "google-auth-library";
import {
  calculateTokenExpiry,
} from "./lib/googleHelpers";
import type { Id } from "./_generated/dataModel";
import { extractUserIdFromAction } from "./lib/auth";
import { loggers } from "./lib/logging";
import { recordError } from "./lib/errorRecording";

/** Google's answer when the person withdrew access or the grant expired: expected, not a fault. */
export function isRevokedGrant(error: unknown): boolean {
  const m = error instanceof Error ? error.message : String(error ?? "");
  return /invalid_grant|Google Calendar has been disconnected/i.test(m);
}

const log = loggers.calendar;

/**
 * Create an OAuth2 client with the refresh token set
 *
 * Used internally to refresh access tokens.
 */
function createOAuth2Client(refreshToken: string): OAuth2Client {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Google Calendar OAuth credentials not configured. " +
        "Set GOOGLE_CALENDAR_CLIENT_ID and GOOGLE_CALENDAR_CLIENT_SECRET."
    );
  }

  const oauth2Client = new OAuth2Client({
    clientId,
    clientSecret,
  });

  oauth2Client.setCredentials({ refresh_token: refreshToken });

  return oauth2Client;
}

/**
 * Refresh the access token for a user
 *
 * Called internally when the access token is expired or about to expire.
 * Updates the stored tokens and returns the new access token.
 *
 * If refresh fails due to token revocation, auto-disconnects the user
 * and throws an error.
 *
 * @param userId - The user ID to refresh tokens for
 * @returns The new access token
 * @throws Error if no refresh token or refresh fails
 */
export const refreshAccessToken = internalAction({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<string> => {
    // 1. Get current tokens via internal query
    const tokens = await ctx.runQuery(internal.googleAuth.getGoogleTokens, {
      userId: args.userId,
    });

    if (!tokens || !tokens.refreshToken) {
      throw new Error(
        "No refresh token available. User needs to reconnect Google Calendar."
      );
    }

    // 2. Check if token is still valid (with 5 min buffer)
    if (!tokens.isExpired && tokens.accessToken) {
      // Token is still valid, no refresh needed
      return tokens.accessToken;
    }

    // 3. Refresh the token using Google OAuth
    log.info('Refreshing access token', { resourceId: args.userId });

    try {
      const oauth2Client = createOAuth2Client(tokens.refreshToken);
      const { credentials } = await oauth2Client.refreshAccessToken();

      if (!credentials.access_token) {
        throw new Error("No access token received from refresh");
      }

      // 4. Store new tokens
      // Note: refresh_token is usually not included in refresh response,
      // but if it is, we should store the new one
      const newRefreshToken = credentials.refresh_token || tokens.refreshToken;
      const newExpiryTime = credentials.expiry_date
        ? credentials.expiry_date
        : calculateTokenExpiry(3600); // Default 1 hour

      await ctx.runMutation(internal.googleAuth.storeGoogleTokensInternal, {
        userId: args.userId,
        accessToken: credentials.access_token,
        refreshToken: newRefreshToken,
        expiryTime: newExpiryTime,
        email: tokens.email || "unknown",
        scopes: tokens.scopes || [],
      });

      log.info('Token refreshed successfully', { resourceId: args.userId });
      return credentials.access_token;
    } catch (error) {
      // Token revoked or invalid - auto-disconnect
      log.error('Token refresh failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      // A person withdrawing the site's Google access (or Google expiring an
      // unused grant) answers `invalid_grant`. That's their choice, not a
      // fault: disconnect quietly, with no admin email and no Sentry issue.
      if (!isRevokedGrant(error)) {
        await recordError(ctx, "action", "googleCalendarActions.refreshAccessToken.tokenRefresh", error, {
          userId: args.userId,
        });
      }

      // Clear tokens to auto-disconnect
      await ctx.runMutation(internal.googleAuth.clearGoogleTokensInternal, {
        userId: args.userId,
      });

      throw new Error(
        "Token refresh failed - Google Calendar has been disconnected. " +
          "Please reconnect in Settings."
      );
    }
  },
});

/**
 * Get a valid access token for making Google Calendar API calls
 *
 * This action:
 * 1. Gets the current stored tokens
 * 2. If token is expired, refreshes it
 * 3. Returns the valid access token
 *
 * Use this before making any Google Calendar API calls.
 *
 * @param userId - The user ID to get token for
 * @returns Valid access token or null if not connected
 * @throws Error if token refresh fails
 */
export const getValidAccessToken = internalAction({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<string | null> => {
    // Get current tokens
    const tokens = await ctx.runQuery(internal.googleAuth.getGoogleTokens, {
      userId: args.userId,
    });

    if (!tokens) {
      // Not connected
      return null;
    }

    // Check if token is valid
    if (tokens.accessToken && !tokens.isExpired) {
      return tokens.accessToken;
    }

    // Token is expired or missing, need to refresh
    if (!tokens.refreshToken) {
      log.error('No refresh token, cannot refresh', { resourceId: args.userId });
      return null;
    }

    // Refresh the token
    const newAccessToken = await ctx.runAction(
      internal.googleCalendarActions.refreshAccessToken,
      { userId: args.userId }
    );

    return newAccessToken;
  },
});

/**
 * Check if Google Calendar is properly connected for a user
 *
 * Verifies:
 * 1. User has tokens stored
 * 2. Tokens are valid (or can be refreshed)
 *
 * Used by case mutations before attempting sync operations.
 *
 * @param userId - The user ID to check
 * @returns true if connected and tokens are valid
 */
export const isCalendarConnectedAndValid = internalAction({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<boolean> => {
    try {
      const token = await ctx.runAction(
        internal.googleCalendarActions.getValidAccessToken,
        { userId: args.userId }
      );
      return token !== null;
    } catch (error) {
      // Token refresh failed, not valid
      await recordError(ctx, "action", "googleCalendarActions.isCalendarConnectedAndValid.tokenCheck", error, {
        userId: args.userId,
      });
      return false;
    }
  },
});

// ============================================================================
// CALENDAR EVENT CRUD OPERATIONS
// ============================================================================

import {
  formatCalendarEvent,
  isFutureDate,
  withExponentialBackoff,
} from "./lib/calendarHelpers";
import type {
  CalendarEventType,
  WholeCalendarEventInput,
} from "./lib/calendarTypes";
import { CALENDAR_EVENT_SLOTS, slotsForEvents } from "./lib/calendarTypes";

/** Google Calendar API base URL */
const GOOGLE_CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3";

/**
 * Result of a calendar event operation
 */
interface CalendarEventOperationResult {
  /** The Google Calendar event ID (empty string if failed) */
  eventId: string;
  /** The event type that was processed */
  type: CalendarEventType;
  /** Whether the operation succeeded */
  success: boolean;
  /** Error message if operation failed */
  error?: string;
}

/**
 * Create a single calendar event in Google Calendar
 *
 * Creates an all-day event on the user's primary calendar.
 * Skips past dates (only syncs future deadlines).
 *
 * @param userId - The user ID to create event for
 * @param event - The event data to create
 * @returns Result with event ID or error
 */
export const createCalendarEvent = internalAction({
  args: {
    userId: v.id("users"),
    event: v.object({
      eventType: v.string(),
      date: v.string(),
      caseId: v.id("cases"),
      employerName: v.string(),
      beneficiaryIdentifier: v.string(),
      roadName: v.optional(v.string()),
      caseNumber: v.optional(v.string()),
      internalCaseNumber: v.optional(v.string()),
      entryId: v.optional(v.string()),
      journalAd: v.optional(v.boolean()),
      requestNotice: v.optional(v.union(...REQUEST_NOTICES.map((n) => v.literal(n)))),
      petitionForm: v.optional(v.string()),
      ownCase: v.optional(v.boolean()),
    }),
  },
  handler: async (ctx, args): Promise<CalendarEventOperationResult> => {
    const { userId, event } = args;
    const eventType = event.eventType as CalendarEventType;

    // Skip past dates - only sync future deadlines
    if (!isFutureDate(event.date)) {
      log.debug('Skipping past date', { date: event.date, eventType });
      return {
        eventId: "",
        type: eventType,
        success: false,
        error: "Past date skipped - only future deadlines are synced",
      };
    }

    try {
      // Get valid access token (refreshes if needed)
      const accessToken = await ctx.runAction(
        internal.googleCalendarActions.getValidAccessToken,
        { userId }
      );

      if (!accessToken) {
        return {
          eventId: "",
          type: eventType,
          success: false,
          error: "Not connected to Google Calendar",
        };
      }

      // Format the event for Google Calendar
      const eventInput: WholeCalendarEventInput = {
        eventType,
        date: event.date,
        caseId: event.caseId,
        employerName: event.employerName,
        beneficiaryIdentifier: event.beneficiaryIdentifier,
        roadName: event.roadName,
        caseNumber: event.caseNumber,
        internalCaseNumber: event.internalCaseNumber,
        entryId: event.entryId,
        journalAd: event.journalAd,
        requestNotice: event.requestNotice,
        petitionForm: event.petitionForm,
        ownCase: event.ownCase,
      };
      const formattedEvent = formatCalendarEvent(eventInput);

      // Create event via Google Calendar REST API with exponential backoff
      const createdEvent = await withExponentialBackoff(async () => {
        const response = await fetch(
          `${GOOGLE_CALENDAR_API_BASE}/calendars/primary/events`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              summary: formattedEvent.summary,
              description: formattedEvent.description,
              start: formattedEvent.start,
              end: formattedEvent.end,
              // Disable default reminders for calendar sync events
              reminders: { useDefault: false },
            }),
          }
        );

        if (!response.ok) {
          const errorBody = await response.text();
          log.error('Failed to create event', {
            status: response.status,
            error: errorBody,
          });

          // Create error with status code for retry logic
          const error = new Error(`Google Calendar API error: ${response.status}`) as Error & { status?: number };
          error.status = response.status;

          // Handle specific non-retryable error codes
          if (response.status === 401) {
            // Token invalid - this shouldn't happen as we just refreshed
            throw new ConvexError("Google Calendar needs you to sign in to Google again. Reconnect it here in Settings.");
          }

          throw error;
        }

        return await response.json();
      });
      log.info('Created event', {
        eventId: createdEvent.id,
        eventType,
        date: event.date,
      });

      return {
        eventId: createdEvent.id,
        type: eventType,
        success: true,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      log.error('Failed to create event', { error: message });
      await recordError(ctx, "action", "googleCalendarActions.createCalendarEvent.create", error, {
        userId,
        resourceId: event.caseId,
      });
      return {
        eventId: "",
        type: eventType,
        success: false,
        error: message,
      };
    }
  },
});

/**
 * Delete a calendar event from Google Calendar
 *
 * Handles 404 errors gracefully (event already deleted).
 * This is a best-effort operation - errors are logged but don't block sync.
 *
 * @param userId - The user ID to delete event for
 * @param eventId - The Google Calendar event ID to delete
 * @returns Result indicating success or failure
 */
export const deleteCalendarEvent = internalAction({
  args: {
    userId: v.id("users"),
    eventId: v.string(),
  },
  handler: async (
    ctx,
    args
  ): Promise<{ success: boolean; error?: string }> => {
    const { userId, eventId } = args;

    if (!eventId) {
      return { success: true }; // Nothing to delete
    }

    try {
      // Get valid access token (refreshes if needed)
      const accessToken = await ctx.runAction(
        internal.googleCalendarActions.getValidAccessToken,
        { userId }
      );

      if (!accessToken) {
        return {
          success: false,
          error: "Not connected to Google Calendar",
        };
      }

      // Delete event via Google Calendar REST API with exponential backoff
      // Note: 404 is handled as success (stale event ID, already deleted)
      try {
        await withExponentialBackoff(async () => {
          const response = await fetch(
            `${GOOGLE_CALENDAR_API_BASE}/calendars/primary/events/${encodeURIComponent(eventId)}`,
            {
              method: "DELETE",
              headers: {
                Authorization: `Bearer ${accessToken}`,
              },
            }
          );

          // 204 No Content = successful delete
          if (response.status === 204) {
            log.info('Deleted event', { eventId });
            return { deleted: true };
          }

          // 404 Not Found or 410 Gone = event already deleted (stale event ID)
          // Treat as success, don't throw - this is expected when syncing
          if (response.status === 404 || response.status === 410) {
            log.debug('Stale event ID, already deleted from Google Calendar', { eventId, status: response.status });
            return { deleted: true, stale: true };
          }

          // Handle other error codes
          const errorBody = await response.text();
          log.error('Failed to delete event', {
            eventId,
            status: response.status,
            error: errorBody,
          });

          // Create error with status code for retry logic
          const error = new Error(`Google Calendar API error: ${response.status}`) as Error & { status?: number };
          error.status = response.status;

          // Handle specific non-retryable error codes
          if (response.status === 401) {
            throw new ConvexError("Google Calendar needs you to sign in to Google again. Reconnect it here in Settings.");
          }

          throw error;
        });

        return { success: true };
      } catch (error) {
        // Re-throw auth errors with proper message
        if (error instanceof Error && error.message.includes("Authentication failed")) {
          await recordError(ctx, "action", "googleCalendarActions.deleteCalendarEvent.auth", error, {
            userId,
            resourceId: eventId,
          });
          return {
            success: false,
            error: error.message,
          };
        }
        throw error;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      log.error('Failed to delete event', { eventId, error: message });
      if (!isRevokedGrant(error)) {
        await recordError(ctx, "action", "googleCalendarActions.deleteCalendarEvent.delete", error, {
          userId,
          resourceId: eventId,
        });
      }
      return {
        success: false,
        error: message,
      };
    }
  },
});

// ============================================================================
// BULK SYNC ACTION
// ============================================================================

// Note: Internal queries and mutations for calendar sync are in googleCalendarSync.ts
// This separation is required because this file uses "use node" runtime,
// and Convex only allows actions in Node.js files.

import { extractCalendarEvents } from "./lib/calendarEventExtractor";

// ============================================================================
// BULK SYNC ACTION
// ============================================================================


/**
 * Sync result for a single case
 */
interface SyncCaseResult {
  caseId: Id<"cases">;
  success: boolean;
  eventsCreated: number;
  eventsDeleted: number;
  error?: string;
}

/**
 * Delete all calendar events for a case
 *
 * This action is called when:
 * - A case is soft-deleted (remove mutation)
 * - Calendar sync is disabled for a case
 *
 * It deletes all existing calendar events from Google Calendar
 * and clears the calendarEventIds on the case.
 *
 * @param userId - The user ID for calendar API access
 * @param caseId - The case to delete events for
 * @returns Result with count of deleted events
 */
export const deleteCaseCalendarEvents = internalAction({
  args: {
    userId: v.id("users"),
    caseId: v.id("cases"),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: boolean;
    eventsDeleted: number;
    error?: string;
  }> => {
    const { userId, caseId } = args;

    try {
      // 1. Get existing event IDs for this case
      const existingEventIds = await ctx.runQuery(
        internal.googleCalendarSync.getCaseCalendarEventIds,
        { caseId }
      );

      if (!existingEventIds) {
        // No events to delete
        return {
          success: true,
          eventsDeleted: 0,
        };
      }

      // 2. Delete each event from Google Calendar
      let eventsDeleted = 0;
      const eventIdEntries = Object.entries(existingEventIds).filter(
        ([_, eventId]) => eventId
      );

      for (const [_, eventId] of eventIdEntries) {
        if (eventId) {
          const deleteResult = await ctx.runAction(
            internal.googleCalendarActions.deleteCalendarEvent,
            { userId, eventId }
          );
          if (deleteResult.success) {
            eventsDeleted++;
          }
        }
      }

      // 3. Clear event IDs on the case
      await ctx.runMutation(
        internal.googleCalendarSync.clearCaseCalendarEventIds,
        { caseId }
      );

      log.info('Deleted events for case', { resourceId: caseId, eventsDeleted });

      return {
        success: true,
        eventsDeleted,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      log.error('Failed to delete events for case', { resourceId: caseId, error: message });
      await recordError(ctx, "action", "googleCalendarActions.deleteCaseCalendarEvents.delete", error, {
        userId,
        resourceId: caseId,
      });
      return {
        success: false,
        eventsDeleted: 0,
        error: message,
      };
    }
  },
});

/**
 * Bulk delete calendar events by type across all user's cases.
 *
 * Scheduled by users.updateUserProfile when a calendar sync preference is
 * switched off.
 * It deletes all events of the specified type(s) from Google Calendar
 * and clears the corresponding event IDs from all user's cases.
 *
 * @param userId - The user ID for calendar API access
 * @param eventSchemaFields - Array of schema field names (e.g., ["pwd_expiration", "rfi_due"])
 * @returns Result with count of events deleted
 */
export const bulkDeleteEventsByType = internalAction({
  args: {
    userId: v.id("users"),
    eventSchemaFields: v.array(v.string()),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: boolean;
    eventsDeleted: number;
    casesProcessed: number;
    error?: string;
  }> => {
    const { userId, eventSchemaFields } = args;

    if (eventSchemaFields.length === 0) {
      return {
        success: true,
        eventsDeleted: 0,
        casesProcessed: 0,
      };
    }

    try {
      // 1. Get all cases for this user that have calendar events
      const cases = await ctx.runQuery(
        internal.googleCalendarSync.getCasesWithCalendarEvents,
        { userId }
      );

      if (!cases || cases.length === 0) {
        return {
          success: true,
          eventsDeleted: 0,
          casesProcessed: 0,
        };
      }

      let eventsDeleted = 0;
      let casesProcessed = 0;

      // 2. Process each case
      for (const caseDoc of cases) {
        const eventIds = caseDoc.calendarEventIds;
        if (!eventIds) continue;

        const eventsToDelete: Array<{ field: string; eventId: string }> = [];
        const updatedEventIds: Record<string, string | undefined> = { ...eventIds };

        // Find events that match the schema fields to delete
        for (const field of eventSchemaFields) {
          const eventId = eventIds[field as keyof typeof eventIds];
          if (eventId) {
            eventsToDelete.push({ field, eventId });
            updatedEventIds[field] = undefined;
          }
        }

        if (eventsToDelete.length === 0) continue;

        // 3. Delete each event from Google Calendar
        for (const { eventId } of eventsToDelete) {
          const deleteResult = await ctx.runAction(
            internal.googleCalendarActions.deleteCalendarEvent,
            { userId, eventId }
          );
          if (deleteResult.success) {
            eventsDeleted++;
          }
        }

        // 4. Update the case to clear the deleted event IDs
        await ctx.runMutation(
          internal.googleCalendarSync.updateCaseCalendarEventIds,
          {
            caseId: caseDoc._id,
            calendarEventIds: Object.fromEntries(CALENDAR_EVENT_SLOTS.map((slot) => [slot, updatedEventIds[slot]])),
          }
        );

        casesProcessed++;

        // Rate limit protection: Small delay between cases
        await new Promise((resolve) => setTimeout(resolve, 50));
      }

      log.info('Bulk deleted events by type', {
        userId,
        eventSchemaFields,
        eventsDeleted,
        casesProcessed,
      });

      return {
        success: true,
        eventsDeleted,
        casesProcessed,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      log.error('Failed to bulk delete events by type', {
        userId,
        eventSchemaFields,
        error: message,
      });
      await recordError(ctx, "action", "googleCalendarActions.bulkDeleteEventsByType.bulkDelete", error, {
        userId,
      });
      return {
        success: false,
        eventsDeleted: 0,
        casesProcessed: 0,
        error: message,
      };
    }
  },
});

/**
 * Sync all calendar events for a case
 *
 * This action:
 * 1. Gets case data via internal query
 * 2. Gets user calendar preferences from userProfiles
 * 3. Deletes existing calendar events for this case
 * 4. Extracts new events based on preferences
 * 5. Creates new events and collects IDs
 * 6. Updates case with new calendarEventIds via internal mutation
 *
 * @param userId - The user ID for calendar API access
 * @param caseId - The case to sync
 * @returns Sync result with counts
 */
export const syncCaseCalendarEvents = internalAction({
  args: {
    userId: v.id("users"),
    caseId: v.id("cases"),
  },
  handler: async (ctx, args): Promise<SyncCaseResult> => {
    const { userId, caseId } = args;

    try {
      // 1. Get case data (from googleCalendarSync module)
      const caseData = await ctx.runQuery(
        internal.googleCalendarSync.getCaseForCalendarSync,
        { caseId }
      );

      if (!caseData) {
        return {
          caseId,
          success: false,
          eventsCreated: 0,
          eventsDeleted: 0,
          error: "Case not found or deleted",
        };
      }

      // 2. Get user preferences (from googleCalendarSync module)
      const preferences = await ctx.runQuery(
        internal.googleCalendarSync.getUserCalendarPreferences,
        { userId }
      );

      // 3. Get existing event IDs for deletion (from googleCalendarSync module)
      const existingEventIds = await ctx.runQuery(
        internal.googleCalendarSync.getCaseCalendarEventIds,
        { caseId }
      );

      // 4. Delete existing events
      let eventsDeleted = 0;
      if (existingEventIds) {
        const eventIdEntries = Object.entries(existingEventIds).filter(
          ([_, eventId]) => eventId
        );

        for (const [_, eventId] of eventIdEntries) {
          if (eventId) {
            const deleteResult = await ctx.runAction(
              internal.googleCalendarActions.deleteCalendarEvent,
              { userId, eventId }
            );
            if (deleteResult.success) {
              eventsDeleted++;
            }
          }
        }
      }

      // 5. Extract events based on preferences
      const extractionResult = extractCalendarEvents(caseData, preferences);

      // 6. Create new events and collect IDs. Each event's id goes in its own slot (slotsForEvents); one with no slot
      // left is never created, so every event made has a stored id to delete it by.
      const newEventIds: Record<string, string | undefined> = {};
      let eventsCreated = 0;
      const slots = slotsForEvents(extractionResult.events);

      for (const [i, event] of extractionResult.events.entries()) {
        const schemaField = slots[i];
        if (!schemaField) continue;
        const createResult = await ctx.runAction(
          internal.googleCalendarActions.createCalendarEvent,
          {
            userId,
            event: {
              eventType: event.eventType,
              date: event.date,
              caseId: event.caseId,
              employerName: event.employerName,
              beneficiaryIdentifier: event.beneficiaryIdentifier,
              roadName: event.roadName,
              caseNumber: event.caseNumber,
              internalCaseNumber: event.internalCaseNumber,
              entryId: event.entryId,
              journalAd: event.journalAd,
              requestNotice: event.requestNotice,
              petitionForm: event.petitionForm,
              ownCase: event.ownCase,
            } satisfies WholeCalendarEventInput,
          }
        );

        if (createResult.success && createResult.eventId) {
          newEventIds[schemaField] = createResult.eventId;
          eventsCreated++;
        }
      }

      // 7. Update case with new event IDs. When something else wrote the case's ids meanwhile (a second sync, a clearing,
      // the case deleted), these events have no place to be kept by, so they come off again.
      const kept = await ctx.runMutation(
        internal.googleCalendarSync.updateCaseCalendarEventIds,
        {
          caseId,
          calendarEventIds: Object.fromEntries(CALENDAR_EVENT_SLOTS.map((slot) => [slot, newEventIds[slot]])),
          was: Object.fromEntries(Object.entries(existingEventIds ?? {}).filter((e): e is [string, string] => typeof e[1] === "string")),
        }
      );
      if (!kept) {
        for (const eventId of Object.values(newEventIds)) {
          if (eventId) await ctx.runAction(internal.googleCalendarActions.deleteCalendarEvent, { userId, eventId });
        }
        eventsCreated = 0;
      }

      log.info('Synced case', { resourceId: caseId, eventsDeleted, eventsCreated });

      return {
        caseId,
        success: true,
        eventsCreated,
        eventsDeleted,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      log.error('Failed to sync case', { resourceId: caseId, error: message });
      await recordError(ctx, "action", "googleCalendarActions.syncCaseCalendarEvents.sync", error, {
        userId,
        resourceId: caseId,
      });
      return {
        caseId,
        success: false,
        eventsCreated: 0,
        eventsDeleted: 0,
        error: message,
      };
    }
  },
});

// ============================================================================
// PUBLIC BULK SYNC ACTION
// ============================================================================

/**
 * Result from syncAllCases action
 */
interface SyncAllCasesResult {
  /** Whether the overall operation succeeded */
  success: boolean;
  /** Total number of cases processed */
  total: number;
  /** Number of cases successfully synced */
  synced: number;
  /** Number of cases that failed to sync */
  failed: number;
  /** Dates put on the calendar: a case with none ahead syncs and adds none. */
  events?: number;
  /** Error message if operation completely failed */
  error?: string;
}

/**
 * Sync all cases to Google Calendar
 *
 * This is a public action (callable from frontend) that:
 * 1. Gets the authenticated user from context
 * 2. Checks if Google Calendar is connected
 * 3. Gets all user's cases with sync enabled
 * 4. Syncs each case sequentially
 * 5. Returns progress stats
 *
 * Used by the "Sync All" button in Calendar Settings.
 */
/**
 * Clear all calendar events for a user
 *
 * This internal action is called during Google Calendar disconnect flow.
 * It removes ALL calendar events for the user from Google Calendar
 * and clears the calendarEventIds from all their cases.
 *
 * Handles:
 * - Token expiration (attempts refresh first)
 * - Already-deleted events (404 from Google → success)
 * - Rate limiting (100ms delay between delete calls)
 *
 * @param userId - The user ID to clear events for
 * @returns Stats on events deleted, cases cleaned, and errors encountered
 */
export const clearAllCalendarEvents = internalAction({
  args: {
    userId: v.id("users"),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: boolean;
    eventsDeleted: number;
    casesCleaned: number;
    errors: number;
    error?: string;
  }> => {
    const { userId } = args;

    try {
      // A sync of every case still running stops here, or it would put dates back behind the clearing.
      await ctx.runMutation(internal.googleCalendarSync.markCalendarJob, { userId });

      // 1. Get valid access token (will refresh if expired)
      const accessToken = await ctx.runAction(
        internal.googleCalendarActions.getValidAccessToken,
        { userId }
      );

      if (!accessToken) {
        log.warn("clearAllCalendarEvents: No valid access token", { resourceId: userId });
        // Still proceed to clear calendarEventIds from cases even if we can't delete from Google
        // This handles the case where token is revoked but we still want to clean up local state
      }

      // 2. Get all cases with calendar events for this user
      const cases = await ctx.runQuery(
        internal.googleCalendarSync.getCasesWithCalendarEvents,
        { userId }
      );

      if (!cases || cases.length === 0) {
        log.info("clearAllCalendarEvents: No cases with calendar events", { resourceId: userId });
        return {
          success: true,
          eventsDeleted: 0,
          casesCleaned: 0,
          errors: 0,
        };
      }

      // No token but there ARE events: we clear local state below, but cannot
      // delete the events from the user's Google Calendar — they orphan. Record
      // it so it's visible (on the account-deletion path this is unrecoverable
      // once the cases are purged, so a silent log.warn would hide a real leak).
      if (!accessToken) {
        await recordError(
          ctx,
          "action",
          "googleCalendarActions.clearAllCalendarEvents.noToken",
          new Error(
            `No Google token; ${cases.length} case(s)' calendar events cannot be deleted from Google (local state cleared)`
          ),
          { resourceId: userId }
        );
      }

      let eventsDeleted = 0;
      let casesCleaned = 0;
      let errors = 0;

      // 3. Process each case
      for (const caseDoc of cases) {
        const eventIds = caseDoc.calendarEventIds;
        if (!eventIds) continue;

        // Get all non-empty event IDs from the case
        const eventIdEntries = Object.entries(eventIds).filter(
          ([_, eventId]) => eventId
        );

        // 4. Delete each event from Google Calendar
        for (const [field, eventId] of eventIdEntries) {
          if (!eventId) continue;

          // Only attempt delete if we have a valid access token
          if (accessToken) {
            try {
              const deleteResult = await ctx.runAction(
                internal.googleCalendarActions.deleteCalendarEvent,
                { userId, eventId }
              );

              if (deleteResult.success) {
                eventsDeleted++;
              } else {
                // Log but continue - don't fail the whole operation
                log.warn("clearAllCalendarEvents: Failed to delete event", {
                  resourceId: caseDoc._id,
                  field,
                  eventId,
                  error: deleteResult.error,
                });
                errors++;
              }
            } catch (error) {
              log.error("clearAllCalendarEvents: Error deleting event", {
                resourceId: caseDoc._id,
                field,
                eventId,
                error: error instanceof Error ? error.message : String(error),
              });
              await recordError(ctx, "action", "googleCalendarActions.clearAllCalendarEvents.deleteEvent", error, {
                userId,
                resourceId: eventId,
              });
              errors++;
            }

            // Rate limiting: 100ms delay between delete calls
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
        }

        // 5. Clear calendarEventIds on the case (always do this, even if Google deletes failed)
        await ctx.runMutation(
          internal.googleCalendarSync.clearCaseCalendarEventIds,
          { caseId: caseDoc._id }
        );
        casesCleaned++;

        // Additional rate limit protection between cases
        await new Promise((resolve) => setTimeout(resolve, 50));
      }

      log.info("clearAllCalendarEvents: Completed", {
        resourceId: userId,
        eventsDeleted,
        casesCleaned,
        errors,
      });

      return {
        success: true,
        eventsDeleted,
        casesCleaned,
        errors,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      log.error("clearAllCalendarEvents: Failed", {
        resourceId: userId,
        error: message,
      });
      await recordError(ctx, "action", "googleCalendarActions.clearAllCalendarEvents.cleanup", error, {
        userId,
      });
      return {
        success: false,
        eventsDeleted: 0,
        casesCleaned: 0,
        errors: 1,
        error: message,
      };
    }
  },
});

/**
 * Clear all calendar events (public action)
 *
 * This is a public action callable from the frontend that:
 * 1. Gets the authenticated user
 * 2. Deletes ALL calendar events from Google Calendar
 * 3. Clears calendarEventIds from all user's cases
 *
 * Used by:
 * - "Clear All Calendar Events" button in Calendar Settings
 * - Called before disconnect to clean up calendar events
 */
export const clearAllEvents = action({
  args: {},
  handler: async (
    ctx
  ): Promise<{
    success: boolean;
    eventsDeleted: number;
    casesCleaned: number;
    errors: number;
    error?: string;
  }> => {
    // Get authenticated user
    const identity = await openIdentity(ctx);
    if (!identity) {
      return {
        success: false,
        eventsDeleted: 0,
        casesCleaned: 0,
        errors: 0,
        error: "Not authenticated",
      };
    }

    const userId = extractUserIdFromAction(identity.subject);

    // Check if Google Calendar is connected
    const tokens = await ctx.runQuery(internal.googleAuth.getGoogleTokens, {
      userId,
    });

    if (!tokens) {
      return {
        success: false,
        eventsDeleted: 0,
        casesCleaned: 0,
        errors: 0,
        error: "Google Calendar not connected",
      };
    }

    // Call the internal action to do the actual work
    const result = await ctx.runAction(
      internal.googleCalendarActions.clearAllCalendarEvents,
      { userId }
    );

    return result;
  },
});

/** Whether the job marked `at` is still the newest over this person's calendar, which is still connected and on. */
async function stillNewest(ctx: ActionCtx, userId: Id<"users">, at: number | null): Promise<boolean> {
  const now = await ctx.runQuery(internal.googleAuth.shouldSyncCalendar, { userId });
  return now.shouldSync && at !== null && now.resyncAt === at;
}

/**
 * Sync these cases one after another, about ten a second at most, well under Google's limit. It stops before the next
 * case once the calendar is cleared or disconnected, or a newer sync starts, so nothing is put back after either.
 */
async function syncEach(ctx: ActionCtx, userId: Id<"users">, caseIds: Id<"cases">[], at: number | null): Promise<{ synced: number; failed: number; events: number }> {
  const sum = { synced: 0, failed: 0, events: 0 };
  for (const caseId of caseIds) {
    if (!(await stillNewest(ctx, userId, at))) break;
    try {
      const result = await ctx.runAction(internal.googleCalendarActions.syncCaseCalendarEvents, { userId, caseId });
      sum.events += result.eventsCreated;
      if (result.success) {
        sum.synced++;
      } else {
        sum.failed++;
        log.warn('Failed to sync case', { resourceId: caseId, error: result.error });
      }
    } catch (error) {
      sum.failed++;
      log.error('Error syncing case', { resourceId: caseId, error: error instanceof Error ? error.message : String(error) });
      await recordError(ctx, "action", "googleCalendarActions.syncAllCases.syncCase", error, { userId, resourceId: caseId });
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return sum;
}

/** Cases one run of syncEveryCase takes: an action stops at 10 minutes, and a case can take a few seconds. */
const EVERY_CASE_PART = 60;

/**
 * Put every saved case's dates on the calendar without being asked in the browser (lib/calendarSyncHelpers.ts
 * scheduleEveryCaseSync): on connecting, and when a switch goes on. A newer one takes over from an older one.
 */
export const syncEveryCase = internalAction({
  args: { userId: v.id("users"), at: v.number(), left: v.optional(v.array(v.id("cases"))) },
  handler: async (ctx, args): Promise<void> => {
    if (!(await stillNewest(ctx, args.userId, args.at))) return;
    const all: Id<"cases">[] =
      args.left ??
      (await ctx.runQuery(internal.cases.listForSync, { userId: args.userId }))
        .filter((c: { calendarSyncEnabled?: boolean }) => c.calendarSyncEnabled !== false)
        .map((c: { _id: Id<"cases"> }) => c._id);
    await syncEach(ctx, args.userId, all.slice(0, EVERY_CASE_PART), args.at);
    const left = all.slice(EVERY_CASE_PART);
    if (left.length > 0) await ctx.scheduler.runAfter(0, internal.googleCalendarActions.syncEveryCase, { ...args, left });
  },
});

export const syncAllCases = action({
  args: {},
  handler: async (ctx): Promise<SyncAllCasesResult> => {
    // 1. Get authenticated user
    const identity = await openIdentity(ctx);
    if (!identity) {
      return {
        success: false,
        total: 0,
        synced: 0,
        failed: 0,
        error: "Not authenticated",
      };
    }

    const userId = extractUserIdFromAction(identity.subject);

    // 2. Check if Google Calendar is connected
    const eligibility = await ctx.runQuery(
      internal.googleAuth.shouldSyncCalendar,
      { userId }
    );

    if (!eligibility.shouldSync) {
      return {
        success: false,
        total: 0,
        synced: 0,
        failed: 0,
        error: eligibility.reason || "Calendar sync is not enabled",
      };
    }

    // 3. Get all cases for this user
    const cases = await ctx.runQuery(internal.cases.listForSync, {
      userId,
    });

    // Filter to only cases with sync enabled (calendarSyncEnabled !== false)
    const casesToSync = cases.filter((c: { calendarSyncEnabled?: boolean }) => c.calendarSyncEnabled !== false);

    if (casesToSync.length === 0) {
      return {
        success: true,
        total: 0,
        synced: 0,
        failed: 0,
      };
    }

    // 4. Sync each case
    const at = await ctx.runMutation(internal.googleCalendarSync.markCalendarJob, { userId });
    const { synced, failed, events } = await syncEach(ctx, userId, casesToSync.map((c: { _id: Id<"cases"> }) => c._id), at);

    log.info('Bulk sync complete', { synced, total: casesToSync.length, failed });

    return {
      success: true,
      total: casesToSync.length,
      synced,
      failed,
      events,
    };
  },
});
