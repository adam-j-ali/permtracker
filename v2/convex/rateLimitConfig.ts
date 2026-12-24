/**
 * Per-user rate limits enforced INSIDE Convex mutations + actions.
 *
 * Sits alongside per-email + per-IP limits (convex/authRateLimit.ts):
 *   - Per-email  → one identity brute-forcing one account
 *   - Per-IP     → one source hitting many unique emails
 *   - Per-user   → one authenticated user (or compromised JWT) hammering
 *                   their own expensive write/action endpoints
 *
 * The Convex Rate Limiter component uses write-transactional state, so
 * calls can only live inside `mutation` / `action` / `internalMutation`
 * handlers. Queries (read-only) are NOT rate-limited here — they're auto-
 * cached by Convex, cheap to serve, and don't write to the DB. If a read
 * endpoint becomes a concrete abuse vector later, we'll wrap it with an
 * internal mutation for throttling.
 *
 * Usage:
 *   const userId = await getCurrentUserId(ctx);
 *   await rateLimiter.limit(ctx, "caseCreate", { key: userId, throws: true });
 *
 * `throws: true` emits an error whose message includes "rate limit", which
 * the existing client-side error handlers already recognize + surface.
 */

import { RateLimiter, MINUTE, HOUR, DAY } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

/**
 * Verified new-account completions per hour that trip the signup-burst admin alarm.
 * Baseline is ~1/day (peak ~2/day), so 20/hour is an unambiguous flood with
 * near-zero false positives. Shared by the rate-limiter config below and the
 * alarm email text in recordMyLogin so the two never drift.
 */
export const SIGNUP_BURST_PER_HOUR = 20;

/** Finished green card quizzes counted a day, from everyone together; past it a finish isn't counted until the window turns. */
export const QUIZ_RESULTS_PER_DAY = 2000;

export const rateLimiter = new RateLimiter(components.rateLimiter, {
  // Writes on core case data (mutations)
  // Capacity 30: an import or one chat turn can write many cases at once.
  caseCreate: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 30 },
  caseUpdate: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 30 },

  // Chat/conversation creation (mutations)
  conversationCreate: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 10 },

  // One account's chat turns (convex/chatQuota.ts, asked by the chat route):
  // every request to the AI, a question or the follow-up after an approval.
  // The AI providers' free quotas are shared by every account, so one account
  // can't spend them all. A busy attorney's day is well under these.
  chatTurn: { kind: "token bucket", rate: 60, period: HOUR, capacity: 20 },
  chatTurnDaily: { kind: "fixed window", rate: 400, period: DAY },
  // Saving chat messages (convex/conversationMessages.ts): a question and its
  // reply per turn, with room for a fast exchange.
  chatMessageWrite: { kind: "token bucket", rate: 120, period: MINUTE, capacity: 40 },

  // Confirmation cards the chat shows (convex/chatConfirmations.ts), one per
  // write the assistant proposes; a turn proposes a few at most.
  chatConfirmationIssue: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 30 },

  // Notifications bulk operations (mutations)
  notificationsMarkAllRead: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 5 },

  // Reordering (drag-drop can fire rapidly during manipulation — high burst capacity)
  userCaseOrderSave: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 20 },

  // Templates (mutations)
  jobTemplateCreate: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 5 },

  // External-API-spend action paths (Tavily, Brave search for knowledge)
  knowledgeSearch: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 5 },
  // One account's share of the site's daily web-search allowance (Tavily 30 + Brave 60 a day, shared by everyone):
  // without it one account could spend the whole day's in minutes.
  webSearchPerDay: { kind: "fixed window", rate: 15, period: DAY },

  // Push subscription management (low churn expected)
  // Mail a signed-in account can send itself at will (convex/notificationActions.ts:
  // sendTestEmail). It spends the same daily allowance as case alerts, so one
  // account can't use the day up.
  testEmail: { kind: "token bucket", rate: 3, period: HOUR, capacity: 3 },
  testEmailDaily: { kind: "fixed window", rate: 6, period: DAY },
  // The email that confirms a scheduled account deletion (convex/users.ts: requestAccountDeletion).
  deletionEmailDaily: { kind: "token bucket", rate: 3, period: DAY, capacity: 3 },

  // Upload links for case documents (convex/documents.ts). A link is a write to
  // file storage whether or not the upload is ever saved to a case.
  documentUpload: { kind: "token bucket", rate: 60, period: HOUR, capacity: 20 },
  documentUploadDaily: { kind: "fixed window", rate: 200, period: DAY },

  pushSubscriptionSave: { kind: "token bucket", rate: 10, period: MINUTE, capacity: 3 },

  // GLOBAL signup-burst tripwire (no per-user key) — counts verified new-account
  // completions. Token bucket starts full (capacity 20) and refills ~1 token / 3min
  // (20/hour), so it trips when signups arrive FASTER than they refill: a burst of
  // ~20 within minutes, or ~40 sustained across an hour. Against the ~1/day baseline
  // that's an unambiguous flood (the kind a distributed attack hides from per-IP
  // limits) with near-zero false positives. See recordMyLogin; the alarm email is
  // debounced by signupAlarmEmail below.
  signupBurst: { kind: "token bucket", rate: SIGNUP_BURST_PER_HOUR, period: HOUR, capacity: SIGNUP_BURST_PER_HOUR },

  // GLOBAL daily budget for the green card quiz's anonymous count (convex/quizResults.ts): one token per finished
  // quiz, from everyone together, charged before the count is written. The counters hold no address, so no
  // per-connection limit can sit beside it; this is the one cap on writes.
  quizResultDaily: { kind: "fixed window", rate: QUIZ_RESULTS_PER_DAY, period: DAY },

  // Debounce for the signup-burst ADMIN EMAIL — at most one alert per hour, so the
  // tripwire can never re-spam Resend even during a sustained flood.
  signupAlarmEmail: { kind: "fixed window", rate: 1, period: HOUR },
});
