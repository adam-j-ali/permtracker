import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { TELEGRAM_LOOKUP_CHAT_LIMIT } from "./lib/alertBudgets";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { chatIdOk } from "./lib/telegramDelivery";
import { LOOKUP_HOW, LOOKUP_PAUSED_REPLY, lookupLimitReply, readLookupWords } from "./lib/telegramLookup";
import { chargeLookup, mayReply } from "./lib/telegramStore";
import { TELEGRAM_ON } from "../src/lib/alertChannels";

/**
 * /office, /nvc, /consulate, /wages, /premium, /approvals, /court and /records in a chat (convex/lib/telegramLookup.ts): a place's figures at once, as the site's
 * page for it prints them. Nothing is saved: no follow, and not the words asked.
 *
 * The cheap checks first (the switch, the chat, the words' shape, answered with how to ask and no lookup spent),
 * then the chat's hourly share, then the day's own pool, each charged before the answer is scheduled
 * (`sendLookup` in convex/telegramSend.ts, which asks the site's /api/telegram-lookup). A refusal is told in a
 * sentence, charged like any reply.
 */

/** The lookups (LOOKUP_KINDS), as a validator. "month" has no command: a form and a filing month sent on their own ask it. */
export const lookupKind = v.union(v.literal("office"), v.literal("nvc"), v.literal("consulate"), v.literal("wages"), v.literal("premium"), v.literal("approvals"), v.literal("court"), v.literal("month"), v.literal("h1b"), v.literal("records"), v.literal("tps"), v.literal("refusals"));

export const lookupChat = internalMutation({
  args: { chatId: v.string(), chatHash: v.string(), kind: lookupKind, text: v.string() },
  returns: v.object({ reply: v.union(v.string(), v.null()) }),
  handler: async (ctx, a) => {
    if (!TELEGRAM_ON) return { reply: null };
    if (a.chatHash.length !== 64 || !chatIdOk(a.chatId) || a.text.length > 200) return { reply: null };
    const say = async (text: string) => ({ reply: (await mayReply(ctx, a.chatHash)) ? text : null });
    const words = readLookupWords(a.kind, a.text);
    if (words === null) return await say(LOOKUP_HOW[a.kind]);
    const perChat = await checkAndRecordRateLimit(ctx, a.chatHash, "telegram-lookup", TELEGRAM_LOOKUP_CHAT_LIMIT);
    if (!perChat.allowed) return await say(lookupLimitReply(TELEGRAM_LOOKUP_CHAT_LIMIT.limit, perChat.resetInMs));
    if (!(await chargeLookup(ctx))) return await say(LOOKUP_PAUSED_REPLY);
    await ctx.scheduler.runAfter(0, internal.telegramSend.sendLookup, { chatId: a.chatId, kind: a.kind, words });
    return { reply: null };
  },
});
