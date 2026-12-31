/**
 * A Telegram chat linked to a PERM Tracker account, so the bot answers about the person's own road (convex/myRoad.ts)
 * and alerts, beside the follows any chat can make (convex/telegramAlerts.ts).
 *
 * LINKING. In Settings the signed-in person asks for a code (`connect`, an action, because only an action has real
 * randomness): ten characters (convex/lib/telegramAccount.ts), kept here only as a keyed hash, working once for 15
 * minutes. Settings shows the code and a t.me link carrying it; the person taps Start or sends /link and the code from
 * their own chat (`linkFromChat`), and the chat is linked to the account that made it. Never a password, never a
 * sign-in: the chat proves only that it holds a code the account made. One chat an account and one account a chat: a
 * new link moves either.
 *
 * WHAT A LINKED CHAT CAN DO. /mine (`mineFromChat`): the account's roads, each with the step it's on as its page's
 * header says it (`nowStepLabel`, through convex/lib/digestRoads.ts), the numbers each holds and the visa bulletin line
 * it waits in, the account's own H-1B, the alerts emailed to its proved address (Settings' list), and what the chat
 * follows; only for someone waiting on their own green card (a case manager's cases are other people's). /mine follow:
 * each of those numbers and lines followed in the chat through the follow any chat makes (`startFollow`, its checks and
 * limits), never a second alert system. Each answer goes only to the chat that asked; nothing is sent on its own.
 *
 * WAYS OUT. /unlink or /stop in the chat, Disconnect in Settings, blocking the bot (convex/telegramAlerts.ts
 * `closeChat`), and deleting the account (convex/lib/deletion.ts): each deletes the link. The switch (the Convex setting
 * TELEGRAM_ACCOUNT_LINK) is off until the Privacy Policy describes the link; every way out works whatever it says.
 */
import { v } from "convex/values";
import { openIdentity, signedInNow } from "./lib/accountLock";
import { savedFactUseFor } from "./lib/savedFactUses";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { stateForEmail } from "./emailPrefs";
import { chatFollows, checkTarget, startFollow } from "./telegramAlerts";
import {
  TELEGRAM_ACCOUNT_CODE_LIMIT,
  TELEGRAM_BUDGETS,
  TELEGRAM_CHAT_FOLLOW_LIMIT,
  TELEGRAM_CHAT_LINK_LIMIT,
  telegramWindowFor,
} from "./lib/alertBudgets";
import { sideOf } from "./lib/audience";
import { extractUserIdFromAction, getCurrentUserIdOrNull, isEmailVerified } from "./lib/auth";
import { digestRoadsOf } from "./lib/digestRoads";
import { i140FilingDayLine } from "./lib/savedFilingDay";
import { finalActionValidator } from "./lib/road/finalActionRead";
import { withFinalAction, type FinalActionChart } from "./lib/road/visaFinalAction";
import { SITE_URL } from "./lib/links";
import { subscriptionRows } from "./lib/mailKinds";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { heldNumbersOf, type HeldNumber } from "./lib/roadNumbers";
import { lineName } from "./lib/bulletinLineNames";
import { savedPriorityDate } from "./lib/savedPriorityDate";
import { bulletinCategoryOf, bulletinCountryOf, chargeabilityOf, isK1 } from "./lib/perm/greenCard";
import { ACCOUNT_CODE_SCOPE, ACCOUNT_CODE_TTL_MS, ACCOUNT_START_PREFIX, newAccountCode, shownAccountCode, telegramAccountLinkOn } from "./lib/telegramAccount";
import { botUsername, chatIdOk, telegramToken } from "./lib/telegramDelivery";
import { ipHash } from "./lib/ipHash";
import { sameTarget, type TelegramTarget } from "./lib/telegramKinds";
import { chatAccount, mayReply, unlinkChatAccount } from "./lib/telegramStore";
import { betaFull, receiptRow } from "./lib/uscisWatchStore";
import {
  ACCOUNT_LINKED_REPLY,
  ACCOUNT_OFF_REPLY,
  ALREADY_REPLY,
  CHAT_FULL_REPLY,
  LINK_EXPIRED_REPLY,
  LINK_HOW_REPLY,
  LINK_TOO_MANY_REPLY,
  MANAGING_MINE_REPLY,
  mineFollowReply,
  mineReply,
  NOT_LINKED_REPLY,
  UNLINKED_REPLY,
  type MineRoad,
} from "./lib/telegramWords";
import { easternDay } from "./lib/time";
import { TELEGRAM_ON } from "../src/lib/alertChannels";
import { parseJsonObject } from "./lib/readValues";

/** The most saved cases read for one person's roads: a person waiting on their own green card keeps a handful. */
const CASES_READ = 100;

const linkOn = () => TELEGRAM_ON && telegramAccountLinkOn();

async function rowOf(ctx: { db: MutationCtx["db"] }, userId: Id<"users">): Promise<Doc<"telegramAccounts"> | null> {
  return await ctx.db
    .query("telegramAccounts")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
}

// ============================================================================
// Settings
// ============================================================================

/**
 * What Settings shows: whether linking is on, and whether a chat is linked. A link made while the switch was on still
 * shows (with Disconnect) after it goes off. Never the chat ID.
 */
export const state = query({
  args: {},
  returns: v.union(v.null(), v.object({ on: v.boolean(), linked: v.boolean(), linkedAt: v.union(v.number(), v.null()) })),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;
    const row = await ctx.db
      .query("telegramAccounts")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    if (!row || row.chatId === undefined) return { on: linkOn(), linked: false, linkedAt: null };
    return { on: linkOn(), linked: true, linkedAt: row.linkedAt ?? null };
  },
});

const codeMade = v.object({ ok: v.literal(true), code: v.string(), url: v.string(), expiresAt: v.number() });
const refused = v.object({ ok: v.literal(false), message: v.string() });

const SIGN_IN = "Sign in to connect Telegram.";

/** A one-time code for the signed-in account, shown once in Settings with the t.me link that carries it. */
export const connect = action({
  args: {},
  returns: v.union(codeMade, refused),
  handler: async (ctx): Promise<typeof codeMade.type | typeof refused.type> => {
    if (!linkOn()) return { ok: false, message: "Linking a Telegram chat isn't available yet." };
    const identity = await openIdentity(ctx);
    if (!identity) return { ok: false, message: SIGN_IN };
    const token = telegramToken();
    const bot = token ? await botUsername(token) : null;
    if (!bot) return { ok: false, message: "Telegram isn't ready right now. Try again in a few minutes." };
    const code = newAccountCode((n) => crypto.getRandomValues(new Uint8Array(n)));
    const saved: { ok: boolean; message: string; expiresAt: number } = await ctx.runMutation(internal.telegramAccount.saveCode, {
      userId: extractUserIdFromAction(identity.subject),
      codeHash: await ipHash(ACCOUNT_CODE_SCOPE, code),
    });
    if (!saved.ok) return { ok: false, message: saved.message };
    return { ok: true, code: shownAccountCode(code), url: `https://t.me/${bot}?start=${ACCOUNT_START_PREFIX}${code}`, expiresAt: saved.expiresAt };
  },
});

/** Keep a new code's hash on the account's row, replacing a code not yet used; a few an hour. */
export const saveCode = internalMutation({
  args: { userId: v.id("users"), codeHash: v.string() },
  returns: v.object({ ok: v.boolean(), message: v.string(), expiresAt: v.number() }),
  handler: async (ctx, a) => {
    if (!linkOn()) return { ok: false, message: "Linking a Telegram chat isn't available yet.", expiresAt: 0 };
    if (a.codeHash.length !== 64) return { ok: false, message: "Malformed request.", expiresAt: 0 };
    if ((await signedInNow(ctx)) !== a.userId) return { ok: false, message: SIGN_IN, expiresAt: 0 };
    const user = await ctx.db.get(a.userId);
    if (!user || user.deletedAt) return { ok: false, message: "This account is being deleted, so it can't connect Telegram.", expiresAt: 0 };
    const limit = await checkAndRecordRateLimit(ctx, a.userId, "telegram-account-code", TELEGRAM_ACCOUNT_CODE_LIMIT);
    if (!limit.allowed) return { ok: false, message: "That's enough codes for one hour. Try again later.", expiresAt: 0 };
    const now = Date.now();
    const expiresAt = now + ACCOUNT_CODE_TTL_MS;
    const row = await rowOf(ctx, a.userId);
    if (row) await ctx.db.patch(row._id, { codeHash: a.codeHash, codeExpiresAt: expiresAt });
    else await ctx.db.insert("telegramAccounts", { userId: a.userId, codeHash: a.codeHash, codeExpiresAt: expiresAt, createdAt: now });
    return { ok: true, message: "Open Telegram and tap Start, or send the code to the bot.", expiresAt };
  },
});

/** Disconnect in Settings: the link and any waiting code go. Works whatever the switch says. Nothing is sent. */
export const disconnect = mutation({
  args: {},
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return { ok: false, message: "Sign in to disconnect Telegram." };
    const row = await rowOf(ctx, userId);
    if (row) await ctx.db.delete(row._id);
    return { ok: true, message: "Telegram is disconnected from your account." };
  },
});

// ============================================================================
// The chat (convex/lib/telegramRoutes.ts)
// ============================================================================

const chatArgs = {
  chatId: v.string(),
  /** The chat ID's keyed hash, for the per-chat limits: the limiter never stores the ID itself. */
  chatHash: v.string(),
};
const replyResult = v.object({ reply: v.union(v.string(), v.null()) });

const chatOk = (a: { chatId: string; chatHash: string }) => a.chatHash.length === 64 && chatIdOk(a.chatId);

/**
 * A code sent from a chat, by the Start the link opens or /link and the code typed: the chat is linked to the account
 * that made it. `codeHash` is null when the words weren't a code, which gets how to link. Every try costs one of the
 * chat's few an hour, charged before the code is looked up, so codes can't be guessed.
 */
export const linkFromChat = internalMutation({
  args: { ...chatArgs, codeHash: v.union(v.string(), v.null()) },
  returns: replyResult,
  handler: async (ctx, a) => {
    if (!TELEGRAM_ON || !chatOk(a)) return { reply: null };
    const say = async (text: string) => ({ reply: (await mayReply(ctx, a.chatHash)) ? text : null });
    if (!telegramAccountLinkOn()) return await say(ACCOUNT_OFF_REPLY);
    if (a.codeHash === null || a.codeHash.length !== 64) return await say(LINK_HOW_REPLY);
    const tries = await checkAndRecordRateLimit(ctx, a.chatHash, "telegram-chat-link", TELEGRAM_CHAT_LINK_LIMIT);
    if (!tries.allowed) return await say(LINK_TOO_MANY_REPLY);
    const codeHash = a.codeHash;
    const row = await ctx.db
      .query("telegramAccounts")
      .withIndex("by_code", (q) => q.eq("codeHash", codeHash))
      .first();
    const now = Date.now();
    if (!row || row.codeExpiresAt === undefined || row.codeExpiresAt < now) return await say(LINK_EXPIRED_REPLY);
    const user = await ctx.db.get(row.userId);
    if (!user || user.deletedAt) {
      await ctx.db.delete(row._id);
      return await say(LINK_EXPIRED_REPLY);
    }
    // One account a chat: a link this chat had to another account goes. The account's row takes this chat, so a chat
    // it was linked to before is no longer.
    const before = await ctx.db
      .query("telegramAccounts")
      .withIndex("by_chat", (q) => q.eq("chatId", a.chatId))
      .take(10);
    for (const other of before) if (other._id !== row._id) await ctx.db.delete(other._id);
    await ctx.db.patch(row._id, { chatId: a.chatId, linkedAt: now, codeHash: undefined, codeExpiresAt: undefined });
    return await say(ACCOUNT_LINKED_REPLY);
  },
});

/** /unlink: the chat's link to an account goes; its follows stay. A way out, so it works whatever the switch says. */
export const unlinkFromChat = internalMutation({
  args: chatArgs,
  returns: replyResult,
  handler: async (ctx, a) => {
    if (!chatOk(a)) return { reply: null };
    const unlinked = await unlinkChatAccount(ctx, a.chatId);
    return { reply: (await mayReply(ctx, a.chatHash)) ? (unlinked ? UNLINKED_REPLY : "This chat isn't linked to a PERM Tracker account.") : null };
  },
});

/**
 * The account's roads as /mine shows them, each with the numbers it holds and its visa bulletin line, then the
 * person's own H-1B; and each of those as /mine follow would follow it. A K-1 case is never among them: it says someone
 * is engaged, and the Privacy Policy's words for it don't name Telegram.
 */
function roadsOf(cases: readonly Doc<"cases">[], chart: FinalActionChart | null, allowed: { priority: boolean; filingDay: boolean }): { roads: MineRoad[]; numbers: Followable[] } {
  // The visa step read from the newest Final Action chart, as the Monday email reads it; unread, it stays open.
  const live = withFinalAction(cases.filter((c) => c.isSample !== true && !isK1(c)), chart);
  const roads: MineRoad[] = [];
  const numbers: Followable[] = [];
  const add = (held: readonly HeldNumber[]) =>
    numbers.push(
      ...held.map((n) => ({
        label: n.label,
        value: n.value,
        target: n.kind === "case" ? { kind: "case" as const, caseNumber: n.value } : { kind: "receipt" as const, receipt: n.value, form: n.form },
      })),
    );
  for (const r of digestRoadsOf(live, new Set<string>(), easternDay())) {
    const c = live.find((x) => `/cases/${String(x._id)}` === r.href);
    const held = c ? heldNumbersOf(c) : [];
    add(held);
    // The visa bulletin line the case waits in, as its own bulletin alert names it (convex/caseBulletinAlert.ts).
    const category = c ? bulletinCategoryOf(c) : null;
    const country = c ? bulletinCountryOf(chargeabilityOf(c)) : null;
    const line = category && country ? { label: "Visa bulletin line", value: lineName(category, country) } : null;
    if (line && category && country) numbers.push({ ...line, target: { kind: "bulletin", category, country } });
    // And the priority date it's counted from, while the account allows it here.
    const priority = c && line ? savedPriorityDate(c, allowed.priority) : null;
    const inLine = line ? [line, ...(priority ? [{ label: "Priority date", value: priority }] : [])] : [];
    const filing = c ? i140FilingDayLine(c, easternDay(), allowed.filingDay) : null;
    roads.push({ title: r.title, step: r.step, ...(filing ? { filing } : {}), numbers: [...held, ...inLine], url: `${SITE_URL}${r.href}` });
  }
  const visa = live.find((c) => c.ownVisa === true && c.caseStatus !== "closed");
  if (visa) {
    const held = heldNumbersOf(visa);
    add(held);
    roads.push({ title: "Your H-1B", step: null, numbers: held, url: `${SITE_URL}/cases/${String(visa._id)}` });
  }
  return { roads, numbers };
}

/** A number or line on the account's roads, with what following it in the chat would follow. */
interface Followable {
  label: string;
  value: string;
  target: TelegramTarget;
}

/** The account a linked chat belongs to, while it lives; a link to an account being deleted goes. */
async function linkedUser(ctx: MutationCtx, chatId: string): Promise<Id<"users"> | null> {
  const link = await chatAccount(ctx, chatId);
  if (!link) return null;
  const user = await ctx.db.get(link.userId);
  if (!user || user.deletedAt) {
    await ctx.db.delete(link._id);
    return null;
  }
  return link.userId;
}

/**
 * /mine: the account's roads, its own H-1B, the alerts emailed to its proved address and what this chat follows.
 * /mine follow: each of the roads' numbers followed here, by the follow any chat makes, charged the same way.
 */
export const mineFromChat = internalMutation({
  args: { ...chatArgs, follow: v.boolean(), finalAction: v.optional(finalActionValidator) },
  returns: replyResult,
  handler: async (ctx, a) => {
    if (!TELEGRAM_ON || !chatOk(a)) return { reply: null };
    const say = async (text: string) => ({ reply: (await mayReply(ctx, a.chatHash)) ? text : null });
    if (!telegramAccountLinkOn()) return await say(ACCOUNT_OFF_REPLY);
    const userId = await linkedUser(ctx, a.chatId);
    if (!userId) return await say(NOT_LINKED_REPLY);
    // Roads only for someone waiting on their own green card, as the weekly email shows them (convex/lib/audience.ts):
    // a case manager's cases are other people's, never "your road".
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    const waiting = sideOf(profile) === "waiting";
    if (!waiting && a.follow) return await say(MANAGING_MINE_REPLY);
    const cases = waiting
      ? await ctx.db
          .query("cases")
          .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
          .take(CASES_READ)
      : [];
    const account = await ctx.db.get("users", userId);
    const { roads, numbers } = roadsOf(cases, parseJsonObject(a.finalAction), {
      priority: savedFactUseFor(account, "priorityOutside"),
      filingDay: savedFactUseFor(account, "filingDayOutside"),
    });
    const { follows } = await chatFollows(ctx, a.chatId);

    if (a.follow) return await say(await followNumbers(ctx, a, numbers, follows.map((f) => f.target)));

    // The alerts Settings lists for the account's address, only once it's proved (as Settings and the extension do).
    const user = await ctx.db.get(userId);
    const email = user?.email?.trim().toLowerCase();
    const alerts = email && (await isEmailVerified(ctx, userId)) ? subscriptionRows(await stateForEmail(ctx, email)).alerts : [];
    return await say(mineReply({ waiting, roads, alerts: alerts.map((r) => ({ detail: r.detail, note: r.note })), chatFollows: follows.length }));
  },
});

/**
 * Each number followed in the chat as if it were sent on its own: the form's checks, the chat's hourly share and the
 * day's link budget, each charged before the write; one already followed is left as it is and costs nothing.
 */
async function followNumbers(
  ctx: MutationCtx,
  a: { chatId: string; chatHash: string },
  numbers: readonly Followable[],
  open: readonly TelegramTarget[],
): Promise<string> {
  const results: { label: string; value: string; outcome: "added" | "already" | "refused" }[] = [];
  let stoppedBy: string | null = null;
  for (const n of numbers) {
    const checked = checkTarget(n.target);
    if (!checked.ok) {
      results.push({ label: n.label, value: n.value, outcome: "refused" });
      continue;
    }
    const target = checked.target;
    if (open.some((t) => sameTarget(t, target))) {
      results.push({ label: n.label, value: n.value, outcome: "already" });
      continue;
    }
    const perChat = await checkAndRecordRateLimit(ctx, a.chatHash, "telegram-chat-follow", TELEGRAM_CHAT_FOLLOW_LIMIT);
    if (!perChat.allowed) {
      stoppedBy = "That's enough for one hour. Send /mine follow again later for the rest.";
      break;
    }
    if (target.kind === "receipt" && !(await receiptRow(ctx, target.receipt!)) && (await betaFull(ctx))) {
      results.push({ label: n.label, value: n.value, outcome: "refused" });
      continue;
    }
    const budget = await checkAndRecordRateLimit(ctx, "all", TELEGRAM_BUDGETS.link.key, telegramWindowFor("link"));
    if (!budget.allowed) {
      stoppedBy = "New Telegram alerts are paused for today. Try again tomorrow.";
      break;
    }
    const said = await startFollow(ctx, a.chatId, target);
    if (said === CHAT_FULL_REPLY) {
      stoppedBy = CHAT_FULL_REPLY;
      break;
    }
    results.push({ label: n.label, value: n.value, outcome: said === ALREADY_REPLY ? "already" : said.startsWith("Done.") ? "added" : "refused" });
  }
  return mineFollowReply(results, stoppedBy);
}
