/**
 * Server-side analytics capture.
 *
 * Convex actions can reach the network, so server-authoritative events (e.g. a
 * verified signup) are forwarded straight to PostHog's ingestion API. This is more
 * reliable than client capture — it fires exactly once from the source of truth and
 * can't be lost to a closed tab or an ad-blocker — and is the canonical signal for
 * the signup funnel + spike alerting.
 *
 * Best-effort by design: a missing key or a failed request is logged and swallowed.
 * Analytics must never affect (or block) the user-facing flow.
 */

import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { v } from "convex/values";
import { recordError } from "./lib/errorRecording";
import { logWarn } from "./lib/logging";
import { isEmailPostHogExcluded } from "./lib/posthog";

const POSTHOG_HOST = process.env.POSTHOG_HOST ?? "https://us.i.posthog.com";

/**
 * Forward one event to PostHog from the server.
 *
 * `distinctId` MUST match the client-side identify id (userProfiles._id, used by
 * LoginTracker) so the event attaches to the same PostHog person.
 *
 * Respects POSTHOG_EXCLUDED_EMAILS — internal/admin emails are skipped to preserve
 * quota, mirroring the client-side opt-out in LoginTracker.
 */
export const captureServerEvent = internalAction({
  args: {
    event: v.string(),
    distinctId: v.string(),
    email: v.optional(v.string()),
    properties: v.optional(v.record(v.string(), v.string())),
  },
  handler: async (_ctx, args) => {
    const apiKey = process.env.POSTHOG_PROJECT_KEY;
    if (!apiKey) return; // No key configured (tests / local dev) → no-op.

    // Mirror the client opt-out exactly (domain-aware, shared helper) so the two
    // exclusion rules can never drift.
    if (isEmailPostHogExcluded(args.email, process.env.POSTHOG_EXCLUDED_EMAILS)) return;

    try {
      const res = await fetch(`${POSTHOG_HOST}/capture/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: apiKey,
          event: args.event,
          distinct_id: args.distinctId,
          properties: { ...(args.properties ?? {}), $lib: "convex-server" },
        }),
      });
      if (!res.ok) {
        logWarn("Analytics", "PostHog server capture returned non-OK", {
          event: args.event,
          status: res.status,
        });
      }
    } catch (error) {
      logWarn("Analytics", "PostHog server capture failed", {
        event: args.event,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
});

/** Waits before each retry of a PostHog deletion that failed: 10 minutes, 1 hour, 6 hours, a day. */
const DELETE_RETRY_MS = [10, 60, 360, 1440].map((m) => m * 60_000);

/** How often a deletion looks again while only the project's number is missing, and for how long: two weeks. */
const DELETE_HOLD_MS = 6 * 60 * 60_000;
const DELETE_HOLDS = 56;

/**
 * Delete a person, their events and their recordings from PostHog, when their account is deleted. It needs two values
 * that aren't the capture key: POSTHOG_PERSON_DELETE_KEY, a personal API key whose only scope is person:write, and
 * POSTHOG_PROJECT_ID. Without the key it does nothing. With the key and no project number, which is set only once the
 * Privacy Policy says deletion reaches PostHog, it holds the request and looks again, so an account deleted between the
 * policy going live and the number being set is still asked for.
 * PostHog answers 202 with the persons it queued, and lists failures in `deletion_errors`, never by its status. An
 * account PostHog never saw is a success: there's nothing to delete.
 */
export const deletePerson = internalAction({
  args: { distinctId: v.string(), attempt: v.optional(v.number()), held: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const key = process.env.POSTHOG_PERSON_DELETE_KEY;
    const project = process.env.POSTHOG_PROJECT_ID;
    if (!key) return null;
    if (!project) {
      const held = args.held ?? 0;
      if (held < DELETE_HOLDS) await ctx.scheduler.runAfter(DELETE_HOLD_MS, internal.analytics.deletePerson, { distinctId: args.distinctId, held: held + 1 });
      else await recordError(ctx, "action", "analytics.deletePerson", new Error("POSTHOG_PROJECT_ID was never set"), { resourceId: args.distinctId });
      return null;
    }
    const attempt = args.attempt ?? 0;
    try {
      const res = await fetch(`https://us.posthog.com/api/projects/${encodeURIComponent(project)}/persons/bulk_delete/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ distinct_ids: [args.distinctId], delete_events: true, delete_recordings: true }),
      });
      if (!res.ok) throw new Error(`PostHog answered ${res.status} to a person's deletion`);
      const body = (await res.json()) as { deletion_errors?: unknown[] };
      if (body.deletion_errors?.length) throw new Error("PostHog couldn't finish a person's deletion");
    } catch (error) {
      const wait = DELETE_RETRY_MS[attempt];
      if (wait !== undefined) await ctx.scheduler.runAfter(wait, internal.analytics.deletePerson, { distinctId: args.distinctId, attempt: attempt + 1 });
      else await recordError(ctx, "action", "analytics.deletePerson", error, { resourceId: args.distinctId });
    }
    return null;
  },
});
