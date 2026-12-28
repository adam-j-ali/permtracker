/**
 * A private calendar address for a saved case: a calendar app subscribes to it once and keeps the case's deadline and
 * appointment dates current, where the download goes stale the day a date changes and Google sync covers one
 * calendar. The Privacy Policy's section 11 names it (CALENDAR_FEED_OPEN, policy-covers-switches.test.ts).
 *
 * The address carries a long random token, made in an action (mutations have no true randomness) and stored only as
 * its SHA-256 hash, the way API keys are. Anyone holding the address reads that case's dates, so it's shown once, a new
 * one replaces the old, and turning it off ends it. The feed is the Google sync's own events (extractCalendarEvents
 * over calendarSyncCase, with the user's event preferences), so the two never disagree about a date.
 *
 * Served at /cal/<token>.ics through the site's relay to this deployment (nginx, next.config), never indexed: a GET
 * that only reads, as an emailed link may be fetched by a mail scanner and a calendar app fetches on its own schedule.
 */
import { outsideTodoWords } from "./lib/calendarNames";
import { savedFactUseOpen } from "./lib/savedFactUses";
import { openTodosOf, todoLabel } from "./lib/todos";
import { v } from "convex/values";
import { lockedByAdmin, openIdentity, signedInNow } from "./lib/accountLock";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, httpAction, internalMutation, internalQuery, mutation, query, type QueryCtx } from "./_generated/server";
import { calendarPreferencesFor } from "./googleCalendarSync";
import { hashApiKey, randomBase62 } from "./lib/apiKeyFormat";
import { extractUserIdFromAction, getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { calendarSyncCase } from "./lib/caseDates";
import { caseTitle } from "./lib/caseLabel";
import { caseNameOf, isOwnCaseMarked } from "./lib/caseWhose";
import { extractCalendarEvents } from "./lib/calendarEventExtractor";
import { formatCalendarEvent } from "./lib/calendarHelpers";
import { APPOINTMENT_SYNC_OPEN, CALENDAR_FEED_OPEN } from "./lib/calendarTypes";
import { icsCalendar, icsStamp, type IcsEvent } from "./lib/ics";

/** The token's length in base62 characters: about 238 bits. */
export const FEED_TOKEN_LENGTH = 40;
const TOKEN_RE = /^[A-Za-z0-9]{40}$/;
const SITE = "https://permtracker.app";

/** The address a calendar app subscribes to. */
export function feedUrl(token: string): string {
  return `${SITE}/cal/${token}.ics`;
}

/** The token in a feed path, or null for anything that isn't one. */
export function tokenFromPath(pathname: string): string | null {
  const m = /^\/cal\/([A-Za-z0-9]+)\.ics$/.exec(pathname);
  return m && TOKEN_RE.test(m[1]!) ? m[1]! : null;
}

async function ownedCase(ctx: QueryCtx, userId: Id<"users">, caseId: Id<"cases">): Promise<Doc<"cases"> | null> {
  const c = await ctx.db.get("cases", caseId);
  return c && c.userId === userId && !c.deletedAt ? c : null;
}

/** Your saved cases, each with whether its address is on: the Settings list. */
export const listMine = query({
  args: {},
  returns: v.array(
    v.object({ caseId: v.id("cases"), name: v.string(), employerName: v.string(), beneficiaryIdentifier: v.string(), onSince: v.union(v.number(), v.null()) }),
  ),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];
    const on = new Map<string, number>();
    for await (const f of ctx.db.query("calendarFeeds").withIndex("by_user", (q) => q.eq("userId", userId))) {
      on.set(f.caseId, f.createdAt);
    }
    const out: { caseId: Id<"cases">; name: string; employerName: string; beneficiaryIdentifier: string; onSince: number | null }[] = [];
    const rows: Doc<"cases">[] = [];
    for await (const c of ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", userId))) {
      if (c.deletedAt) continue;
      rows.push(c);
      if (rows.length >= 200) break;
    }
    // Which names say their kind is read over the cases still open, as the calendar page reads it.
    const open = rows.filter((c) => c.caseStatus !== "closed");
    for (const c of rows) {
      const road = caseNameOf(c, open).title;
      out.push({
        caseId: c._id,
        // The app's one name for a case: whose it is first, then the employer, the person or the number.
        name: isOwnCaseMarked(c) ? road : caseTitle(c, road),
        employerName: c.employerName ?? "",
        beneficiaryIdentifier: c.beneficiaryIdentifier ?? "",
        onSince: on.get(c._id) ?? null,
      });
    }
    return out;
  },
});

const SIGN_IN = "Sign in to make a calendar address.";
const refused = v.object({ ok: v.literal(false), message: v.string() });
type Refused = typeof refused.type;

/** One address per case: a new one replaces the old, so the old stops working at once. */
export const replace = internalMutation({
  args: { userId: v.id("users"), caseId: v.id("cases"), tokenHash: v.string() },
  returns: v.union(v.object({ ok: v.literal(true) }), refused),
  handler: async (ctx, args): Promise<{ ok: true } | Refused> => {
    if ((await signedInNow(ctx)) !== args.userId) return { ok: false, message: SIGN_IN };
    if (!(await ownedCase(ctx, args.userId, args.caseId))) return { ok: false, message: "That case isn't one of yours." };
    for await (const f of ctx.db.query("calendarFeeds").withIndex("by_case", (q) => q.eq("caseId", args.caseId))) {
      await ctx.db.delete("calendarFeeds", f._id);
    }
    await ctx.db.insert("calendarFeeds", { userId: args.userId, caseId: args.caseId, tokenHash: args.tokenHash, createdAt: Date.now() });
    return { ok: true };
  },
});

/** Turn the address on, or make a new one. The answer is the only time the address is shown. */
export const create = action({
  args: { caseId: v.id("cases") },
  returns: v.union(v.object({ ok: v.literal(true), url: v.string() }), refused),
  handler: async (ctx, args): Promise<{ ok: true; url: string } | Refused> => {
    if (!CALENDAR_FEED_OPEN) return { ok: false, message: "Calendar addresses aren't available yet." };
    const identity = await openIdentity(ctx);
    if (!identity) return { ok: false, message: SIGN_IN };
    const token = randomBase62(FEED_TOKEN_LENGTH, (n) => crypto.getRandomValues(new Uint8Array(n)));
    const saved: { ok: true } | Refused = await ctx.runMutation(internal.calendarFeeds.replace, {
      userId: extractUserIdFromAction(identity.subject),
      caseId: args.caseId,
      tokenHash: await hashApiKey(token),
    });
    return saved.ok ? { ok: true, url: feedUrl(token) } : saved;
  },
});

/** Turn the address off: whoever holds it reads nothing from then on. */
export const turnOff = mutation({
  args: { caseId: v.id("cases") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    if (!(await ownedCase(ctx, userId, args.caseId))) return null;
    for await (const f of ctx.db.query("calendarFeeds").withIndex("by_case", (q) => q.eq("caseId", args.caseId))) {
      await ctx.db.delete("calendarFeeds", f._id);
    }
    return null;
  },
});

/**
 * The case's open to-dos on its calendar address, only once switched on in Settings (an address handed out before
 * to-dos never gains them by itself). A late one stays on its day. `employer` is the name already cleared to leave.
 */
async function todoEvents(ctx: QueryCtx, userId: Id<"users">, c: Doc<"cases">, employer: string): Promise<{ uid: string; date: string; summary: string; description: string }[]> {
  if (!savedFactUseOpen("todoReminders")) return [];
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .first();
  if (profile?.calendarSyncTodos !== true) return [];
  return openTodosOf(c).map((t) => {
    const words = outsideTodoWords(c, t.words);
    return {
      uid: `${c._id}-todo-${t.noteId}@permtracker.app`,
      date: t.day,
      summary: words && employer ? `${todoLabel(words)}: ${employer}` : todoLabel(words),
      description: "Your own to-do on this case, not a legal deadline.",
    };
  });
}

/** The events behind an address, or null when it's off, its case is gone or changed hands, or the account is locked by hand. */
export const feedEvents = internalQuery({
  args: { tokenHash: v.string() },
  returns: v.union(
    v.object({
      name: v.string(),
      events: v.array(v.object({ uid: v.string(), date: v.string(), summary: v.string(), description: v.string() })),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const feed = await ctx.db.query("calendarFeeds").withIndex("by_token_hash", (q) => q.eq("tokenHash", args.tokenHash)).first();
    if (!feed || (await lockedByAdmin(ctx, feed.userId))) return null;
    const c = await ownedCase(ctx, feed.userId, feed.caseId);
    if (!c) return null;
    const prefs = await calendarPreferencesFor(ctx, feed.userId);
    // The address is its own choice: it serves the case whether or not the case is on Google sync.
    const data = { ...calendarSyncCase(c), calendarSyncEnabled: true };
    const { events } = extractCalendarEvents(data, prefs, undefined, { appointments: APPOINTMENT_SYNC_OPEN });
    return {
      name: `PERM Tracker: ${data.employerName || "a case"}`,
      events: [
        ...events.map((e) => {
          const f = formatCalendarEvent(e);
          return { uid: `${c._id}-${e.eventType}${e.entryId ? `-${e.entryId}` : ""}@permtracker.app`, date: e.date, summary: f.summary, description: f.description };
        }),
        ...(await todoEvents(ctx, feed.userId, c, data.employerName)),
      ],
    };
  },
});

const NOT_FOUND = "This calendar address is off. Turn on a new one in PERM Tracker's Settings.";

/** GET /cal/<token>.ics: the calendar file, read only. */
export const serveFeed = httpAction(async (ctx, request) => {
  const token = tokenFromPath(new URL(request.url).pathname);
  const headers = { "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" };
  if (!token || !CALENDAR_FEED_OPEN) {
    return new Response(NOT_FOUND, { status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  }
  const got = await ctx.runQuery(internal.calendarFeeds.feedEvents, { tokenHash: await hashApiKey(token) });
  if (!got) return new Response(NOT_FOUND, { status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  const events: IcsEvent[] = got.events;
  const body = icsCalendar({ prodId: "-//PERM Tracker//Case calendar//EN", name: got.name, stampUtc: icsStamp(), events });
  return new Response(body, { status: 200, headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8" } });
});
