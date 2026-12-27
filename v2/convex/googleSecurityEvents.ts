/**
 * Google's Cross-Account Protection: Google tells us when it ended a person's Google sessions, found their account
 * taken over, or was told to take our access away, and we end their sessions here. The site's server passes each token
 * on (src/app/api/google/security-events/route.ts).
 *
 * Off until GOOGLE_SECURITY_EVENTS is "on". Setting it up at Google: scripts/google_security_stream.sh.
 *
 * An account's API keys, webhooks and calendar addresses stay: the events are about sessions and Google's own tokens.
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { action, internalMutation, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { endSessions } from "./lib/accountLock";
import { recordError } from "./lib/errorRecording";
import { GOOGLE_KEYS_URL, readSecurityToken, TOKEN_MAX_CHARS } from "./lib/googleSecurityToken";
import { createLogger } from "./lib/logging";
import { stopPush } from "./lib/pushAddress";
import { serverDoorOpen } from "./lib/serverDoor";
import { easternDay } from "./lib/time";

const log = createLogger("GoogleSecurity");
/** A key we don't have is looked for again this long after the last look, so odd tokens can't make us ask every time. */
const KEYS_AGAIN_MS = 5 * 60_000;
/** After "Disconnect" in Settings, Google may tell us back what we just did. */
const OUR_OWN_DOING_MS = 60 * 60_000;

export const googleEventsOpen = (): boolean => process.env.GOOGLE_SECURITY_EVENTS === "on";

let held: { at: number; keys: Map<string, JsonWebKey> } | null = null;
/** Forgets the keys, for tests. */
export const forgetGoogleKeys = (): void => void (held = null);

async function googleKey(kid: string): Promise<JsonWebKey | null> {
  const known = held?.keys.get(kid);
  if (known) return known;
  if (held && Date.now() - held.at < KEYS_AGAIN_MS) return null;
  const answer = await fetch(GOOGLE_KEYS_URL, { signal: AbortSignal.timeout(8_000) });
  if (!answer.ok) throw new Error(`Google's keys answered ${answer.status}`);
  const { keys } = (await answer.json()) as { keys: (JsonWebKey & { kid?: string })[] };
  held = { at: Date.now(), keys: new Map(keys.flatMap((k) => (k.kid ? [[k.kid, k] as const] : []))) };
  return held.keys.get(kid) ?? null;
}

/** `later`: we couldn't tell, so Google should send it again. */
const answerV = v.union(v.literal("off"), v.literal("taken"), v.literal("refused"), v.literal("later"));

export const receive = action({
  args: { token: v.string(), serverSecret: v.optional(v.string()) },
  returns: answerV,
  handler: async (ctx, args): Promise<"off" | "taken" | "refused" | "later"> => {
    if (!googleEventsOpen() || !serverDoorOpen(args.serverSecret)) return "off";
    if (args.token.length > TOKEN_MAX_CHARS) return "refused";
    const signIn = process.env.AUTH_GOOGLE_ID;
    const calendar = process.env.GOOGLE_CALENDAR_CLIENT_ID;
    try {
      const ours = [signIn, calendar].filter((id): id is string => !!id);
      const read = await readSecurityToken(args.token, { ours, now: Date.now(), keyFor: googleKey });
      if (!read.ok) {
        log.warn("A security token was refused", { why: read.why });
        // A real event, and not for us: that's our setup, and every event is being lost. Said once a day, because
        // anybody with an app of their own at Google can send us an event of theirs, as often as they like.
        if ((read.why === "wrong issuer" || read.why === "wrong audience") && (await ctx.runMutation(internal.googleSecurityEvents.firstMisfitToday, {}))) {
          await recordError(ctx, "action", "googleSecurityEvents.receive", new Error(`A token Google signed was refused: ${read.why}`));
        }
        return "refused";
      }
      const { jti, iat, aud, events } = read.news;
      await ctx.runMutation(internal.googleSecurityEvents.apply, {
        jti,
        at: iat * 1000,
        signIn: signIn !== undefined && aud.includes(signIn),
        calendar: calendar !== undefined && aud.includes(calendar),
        events,
      });
      return "taken";
    } catch (error) {
      await recordError(ctx, "action", "googleSecurityEvents.receive", error);
      return "later";
    }
  },
});

/** Writes `key` down, and says whether it was there already. */
async function seenBefore(ctx: MutationCtx, key: string): Promise<boolean> {
  const row = await ctx.db.query("googleSecuritySeen").withIndex("by_key", (q) => q.eq("key", key)).first();
  if (row) return true;
  await ctx.db.insert("googleSecuritySeen", { key });
  return false;
}
/** Whether no event has come for somebody else yet today. */
export const firstMisfitToday = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => !(await seenBefore(ctx, `misfit:${easternDay(Date.now())}`)),
});

const ourDoing = (userId: Id<"users">) => `disconnected:${userId}`;

export const apply = internalMutation({
  args: {
    jti: v.string(),
    /** When Google wrote it. */
    at: v.number(),
    /** Which of our two Google clients it's for. */
    signIn: v.boolean(),
    calendar: v.boolean(),
    events: v.array(
      v.object({
        kind: v.union(v.literal("sessions-revoked"), v.literal("account-disabled"), v.literal("tokens-revoked"), v.literal("verification")),
        sub: v.union(v.string(), v.null()),
        reason: v.union(v.string(), v.null()),
      }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (await seenBefore(ctx, `event:${args.jti}`)) return null;
    for (const event of args.events) {
      if (event.kind === "verification") log.info("Google's test event arrived");
      const { sub } = event;
      const account =
        sub === null
          ? null
          : await ctx.db
              .query("authAccounts")
              .withIndex("providerAndAccountId", (q) => q.eq("provider", "google").eq("providerAccountId", sub))
              .unique();
      if (!account) continue;
      const { userId } = account;
      // A session begun after Google wrote this is a new sign-in, and stays.
      const end = () => endSessions(ctx, userId, null, args.at);
      switch (event.kind) {
        case "sessions-revoked":
          await end();
          break;
        case "account-disabled":
          // Any other reason leaves the person as they are: Google itself stops that Google sign-in.
          if (event.reason === "hijacking") {
            await end();
            await stopPush(ctx, userId);
          }
          break;
        case "tokens-revoked": {
          const mine = await ctx.db.query("googleSecuritySeen").withIndex("by_key", (q) => q.eq("key", ourDoing(userId))).order("desc").first();
          if (mine && args.at - mine._creationTime < OUR_OWN_DOING_MS) break;
          if (args.signIn) await end();
          if (args.calendar) await forgetCalendar(ctx, userId);
        }
      }
    }
    return null;
  },
});

/** The calendar's stored tokens, dead at Google now. A calendar joined with another Google account isn't this person's. */
async function forgetCalendar(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  const user = await ctx.db.get(userId);
  const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique();
  if (!profile?.googleCalendarConnected || !user?.email || profile.googleEmail?.toLowerCase() !== user.email.toLowerCase()) return;
  await ctx.runMutation(internal.googleAuth.clearGoogleTokensInternal, { userId });
}

/** Settings' "Disconnect" is about to take our access away at Google, which must not sign the person out. */
export const weDisconnected = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    if (googleEventsOpen()) await ctx.db.insert("googleSecuritySeen", { key: ourDoing(userId) });
    return null;
  },
});
