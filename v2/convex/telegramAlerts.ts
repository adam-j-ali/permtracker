import { v } from "convex/values";

import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { approvalFields, earnedKeys, keepTold } from "./blockAlerts";
import { approvalDaysFor, approvalDaysLine } from "./lib/blockApprovals";
import { CATEGORIES, COUNTRIES } from "./bulletinAlerts";
import {
  FOLLOWS_PER_CHAT,
  TELEGRAM_BUDGETS,
  TELEGRAM_CHAT_FOLLOW_LIMIT,
  TELEGRAM_CHAT_RATING_LIMIT,
  TELEGRAM_DAILY_NOW_CHAT_LIMIT,
  TELEGRAM_LINK_IP_LIMIT,
  TELEGRAM_RATINGS_DAY,
  telegramWindowFor,
} from "./lib/alertBudgets";
import { ratingByKey, saveTelegramRating, telegramRatingKey } from "./alertRatings";
import { FORM_RE } from "./lib/blockUpdate";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { isBlock } from "./lib/receiptBlocks";
import { chatIdOk } from "./lib/telegramDelivery";
import { sameTarget, targetFields, telegramKind, telegramTarget, type TelegramTarget, QUEUE_TOLD } from "./lib/telegramKinds";
import { chargeDailyNow, chargeSend, closeFollow, mayReply, unlinkChatAccount } from "./lib/telegramStore";
import { questionFor, readsAsQuestion } from "./lib/questions";
import {
  ALREADY_REPLY,
  CHAT_FULL_REPLY,
  EXPIRED_REPLY,
  FOLLOW_HOW,
  helpReply,
  linkedReply,
  listReply,
  NOTHING_TO_STOP_REPLY,
  stoppedOneReply,
  stopWhichReply,
  STOPPED_REPLY,
  STOPPED_UNLINKED_LINE,
  ACCOUNT_ANSWER_REPLY,
  questionReply,
  unknownReply,
  notFollowedReply,
} from "./lib/telegramWords";
import { chooseFollows, pickToStop, readListAsk, type ChatFollow } from "./lib/telegramList";
import { telegramAccountLinkOn } from "./lib/telegramAccount";
import { formOfWords } from "./lib/roadNumbers";
import { watchableReceipt } from "./lib/uscisWatch";
import { addWatcher, betaFull, receiptRow } from "./lib/uscisWatchStore";
import { FULL_REPLY } from "./uscisAlerts";
import { EMPLOYER_CHANNELS_ON, QUEUE_CHANNELS_ON, TELEGRAM_ON, TELEGRAM_RATINGS_ON } from "../src/lib/alertChannels";
import { normaliseFlagCaseNumber } from "../src/lib/flagCaseNumber";
import { keepsLookingForNext, matchSweepTakes } from "./lib/caseWatchRules";
import { MATCH_CAP } from "./lib/pipelineMatch";
import { SLUG_RE } from "./employerAlerts";
import { frontierFor } from "./lib/dolQueueMonth";
import { isPlausibleFilingMonth } from "./queueAlerts";
import { monthRefusalNow } from "./monthAlerts";
import { isMonthForm, isReached, telegramMonthOpen } from "./lib/monthAlerts";
import { isQueue, queueValidator } from "./queuePushAlerts";
import { internal } from "./_generated/api";
import { easternDay } from "./lib/time";
import { ISO_MONTH_RE, MONTH_ABBR, MONTH_NAMES } from "./lib/months";
import {
  DAILY_NOW_PAUSED_REPLY,
  dailyNowLimitReply,
  dailyReply,
  parseDailyArgs,
  TELEGRAM_DAILY_ON,
  type DailyPart,
} from "./lib/telegramDailyParts";
import { closeDailyForChat } from "./telegramDaily";

/**
 * Alerts by Telegram, beside email: a DOL case's status, a USCIS receipt's, a receipt block's news and a visa bulletin
 * line's move, each as a message from the site's bot. Modelled on the browser notifications (convex/casePushAlerts.ts,
 * convex/uscisPushAlerts.ts, convex/blockPushAlerts.ts, convex/bulletinPushAlerts.ts), whose change detectors and
 * public-endpoint checklist this follows; the sends are convex/telegramSend.ts.
 *
 * LINKING. A bot can't write to anyone first, so the person starts the chat. The form asks for a link
 * (`startLink`, through convex/lib/telegramRoutes.ts): the route makes a random code, keeps only its hash here with
 * what to follow, and hands back `t.me/<bot>?start=<code>`. Telegram passes the code to the bot's webhook when the
 * person taps Start, and `linkChat` turns it into a follow and deletes it. Telegram sees the code, never what it
 * stands for. A code works once, for an hour.
 *
 * WHAT A CHAT CAN DO (the commands are one list, convex/lib/telegramCommands.ts). Start with a code; send a DOL case
 * number (PERM, wage request, LCA, H-2), a USCIS receipt (with its form after it if the person likes: "IOE... I-485",
 * "... EAD"), a receipt block or a visa bulletin line to follow it, on its own or after /case, /uscis, /block or
 * /bulletin, a queue and a filing month after /queue, or a USCIS form and the month it was filed after /month (`followText`, under the same checks as a form's link, the
 * chat's hourly share standing in for the address's); /employer says to follow from the employer's page; /today (or
 * /daily now) for the day's figures at once and /daily for them each evening (`dailyChat`); /list what it follows,
 * narrowed and sorted by its words (`listChat`, convex/lib/telegramList.ts); /stop and a number or a line to stop that
 * one (`unfollowChat`), /stop alone to close every follow of the chat. A chat linked to an account
 * (convex/telegramAccount.ts) also has /mine and /unlink. A bare /start, /help or any other command gets the help;
 * anything else gets the help with "I didn't recognize that". Nothing a chat sends is kept beyond the follow it asks
 * for, and the name and username Telegram sends with each message are never stored.
 *
 * WAYS OUT. /stop in the chat (it works whatever the switch says), blocking the bot (the next send is refused and
 * closes the chat's follows), five failed sends in a row, a DOL case's decision (convex/lib/caseWatchRules.ts; a PERM
 * job's wage request DOL issued stays, telling no status, until its wage determination expires, so the match sweep
 * can tell it about a PERM case that may follow it), and a receipt's watches retiring a year after its final status.
 *
 * Off until the Privacy Policy describes it (TELEGRAM_ON in src/lib/alertChannels.ts).
 */

/** A code's life. */
export const LINK_TTL_MS = 60 * 60 * 1000;
/** Follows read for one chat: twice what it may hold. */
const CHAT_READ = 2 * FOLLOWS_PER_CHAT;
const CLOSE_AFTER_FAILURES = 5;

export const OFF_REPLY = "Telegram alerts aren't available yet. Email alerts work today.";
export const MONTH_OFF_REPLY = "Following a USCIS filing month here isn't open yet. /help lists what this chat can follow.";

const isCategory = (c: string): boolean => (CATEGORIES as readonly string[]).includes(c);
const isCountry = (c: string): boolean => (COUNTRIES as readonly string[]).includes(c);

const targetArgs = { kind: telegramKind, ...telegramTarget };

/**
 * The target a form asked for, checked and normalised, or the message that says why not. Run before any limit is
 * charged.
 */
export function checkTarget(a: TelegramTarget): { ok: true; target: TelegramTarget } | { ok: false; message: string } {
  switch (a.kind) {
    case "case": {
      const ref = a.caseNumber ? normaliseFlagCaseNumber(a.caseNumber) : null;
      return ref ? { ok: true, target: { kind: "case", caseNumber: ref.caseNumber } } : { ok: false, message: "That doesn't look like a DOL case number." };
    }
    case "receipt": {
      const receipt = a.receipt ? watchableReceipt(a.receipt) : null;
      // The form the person named it by, a label only: the checker reads USCIS's own.
      const form = a.form && FORM_RE.test(a.form) ? a.form : undefined;
      return receipt
        ? { ok: true, target: form ? { kind: "receipt", receipt, form } : { kind: "receipt", receipt } }
        : { ok: false, message: "That doesn't look like a USCIS receipt number: three letters and ten digits." };
    }
    case "block": {
      if (!a.block || !isBlock(a.block)) return { ok: false, message: "That isn't a receipt block." };
      const form = a.form && FORM_RE.test(a.form) ? a.form : undefined;
      return { ok: true, target: form ? { kind: "block", block: a.block, form } : { kind: "block", block: a.block } };
    }
    case "bulletin":
      return a.category && a.country && isCategory(a.category) && isCountry(a.country)
        ? { ok: true, target: { kind: "bulletin", category: a.category, country: a.country } }
        : { ok: false, message: "Pick a category and a country from the list." };
    case "queue":
      return a.queue && isQueue(a.queue) && a.filingMonth && isPlausibleFilingMonth(a.filingMonth)
        ? { ok: true, target: { kind: "queue", queue: a.queue, filingMonth: a.filingMonth } }
        : { ok: false, message: "Pick one of DOL's queues and the month you filed." };
    case "month":
      return a.form && isMonthForm(a.form) && a.filingMonth && ISO_MONTH_RE.test(a.filingMonth)
        ? { ok: true, target: { kind: "month", form: a.form, filingMonth: a.filingMonth } }
        : { ok: false, message: "Pick a USCIS form and the month you filed it." };
    case "employer":
      // The name is ours: the link's route looks it up from the slug (convex/lib/telegramRoutes.ts).
      return a.employer && SLUG_RE.test(a.employer)
        ? { ok: true, target: { kind: "employer", employer: a.employer, ...(a.employerName ? { employerName: a.employerName.slice(0, 200) } : {}) } }
        : { ok: false, message: "We don't know that employer." };
  }
}

/** Category words, most specific first: "EB-3 other workers" is EW3, never EB3. Text arrives with single spaces. */
/** The narrower names first: "EB-5 rural" is its own row, and never read as EB-5's. */
const CATEGORY_WORDS: [RegExp, (typeof CATEGORIES)[number]][] = [
  [/\b(?:ew-?3|ew|other workers?|eb-?3 other workers?)\b/, "EW3"],
  [/\b(?:religious workers?|crw)\b/, "CRW"],
  [/\b(?:eb-? ?5 ?r|eb-? ?5.*\brural|rural)\b/, "EB5R"],
  [/\b(?:eb-? ?5 ?hu|high unemployment)\b/, "EB5HU"],
  [/\b(?:eb-? ?5 ?i|infrastructure)\b/, "EB5I"],
  [/\bf-? ?2-? ?a\b/, "F2A"],
  [/\bf-? ?2-? ?b\b/, "F2B"],
  [/\bf-? ?1\b/, "F1"],
  [/\bf-? ?3\b/, "F3"],
  [/\bf-? ?4\b/, "F4"],
  [/\beb-? ?1\b/, "EB1"],
  [/\beb-? ?2\b/, "EB2"],
  [/\beb-? ?3\b/, "EB3"],
  [/\beb-? ?4\b/, "EB4"],
  [/\beb-? ?5\b/, "EB5"],
];
const COUNTRY_WORDS: [RegExp, (typeof COUNTRIES)[number]][] = [
  [/\bindia\b/, "india"],
  [/\b(?:china|mainland china)\b/, "china"],
  [/\bmexico\b/, "mexico"],
  [/\bphilippines?\b/, "philippines"],
  [/\b(?:worldwide|world|row|rest of world|rest of the world|all chargeability|all countries)\b/, "worldwide"],
];

/**
 * A USCIS receipt with its form beside it, in either order: "EAC3512345678 I-485", "EAD EAC3512345678", "EAC... advance
 * parole". The form is read as USCIS prints it (convex/lib/roadNumbers.ts `formOfWords`). Null when the words aren't
 * one receipt and one form.
 */
function receiptWithForm(words: readonly string[]): TelegramTarget | null {
  if (words.length < 2 || words.length > 3) return null;
  const at = words.findIndex((w) => watchableReceipt(w) !== null);
  if (at < 0) return null;
  const form = formOfWords(words.filter((_, i) => i !== at).join(" "));
  return form ? { kind: "receipt", receipt: watchableReceipt(words[at]!)!, form } : null;
}

/**
 * What a chat's message asks to follow, read the way the forms read it: a USCIS receipt (with its form, if named), a
 * receipt block (with a form after it, if any), a DOL case number, or a visa bulletin line by its category and
 * country. Null for anything else.
 */
export function parseChatText(text: string): TelegramTarget | null {
  const plain = text.trim().replace(/\s+/g, " ");
  if (!plain || plain.length > 120) return null;
  const receipt = watchableReceipt(plain);
  if (receipt) return { kind: "receipt", receipt };
  const named = receiptWithForm(plain.split(" "));
  if (named) return named;
  const words = plain.toUpperCase().split(" ");
  if (words.length <= 2 && isBlock(words[0]!)) {
    if (words.length === 1) return { kind: "block", block: words[0]! };
    return FORM_RE.test(words[1]!) ? { kind: "block", block: words[0]!, form: words[1]! } : null;
  }
  const ref = normaliseFlagCaseNumber(plain);
  if (ref) return { kind: "case", caseNumber: ref.caseNumber };
  const lower = plain.toLowerCase();
  const category = CATEGORY_WORDS.find(([re]) => re.test(lower))?.[1];
  const country = COUNTRY_WORDS.find(([re]) => re.test(lower))?.[1];
  if (!category || !country) return null;
  // F-1 is a student's status too: a sentence about it is a question, not the family line's name.
  if (category === "F1" && (words.length > 5 || /\b(?:visa|status|students?|opt|stem|cpt)\b/.test(lower))) return null;
  return { kind: "bulletin", category, country };
}

/** The words a chat names DOL's queues by, after /queue. */
const QUEUE_WORDS = new Map<string, string>([
  ["perm", "perm"],
  ["oews", "pwd-oews"],
  ["pwd-oews", "pwd-oews"],
  ["non-oews", "pwd-nonoews"],
  ["nonoews", "pwd-nonoews"],
  ["pwd-nonoews", "pwd-nonoews"],
  ["pwd-non-oews", "pwd-nonoews"],
]);
const MONTH_WORDS = new Map<string, number>(
  [...MONTH_NAMES.map((m, i) => [m.toLowerCase(), i] as const), ...MONTH_ABBR.map((m, i) => [m.toLowerCase(), i] as const), ["sept", 8] as const],
);

/**
 * A month in a list of lower-case words, from word `i`: "2025-11", or "november 2025". `used` is how many words it took;
 * null when none starts there.
 */
function monthAt(words: readonly string[], i: number): { month: string; used: number } | null {
  const iso = /^(\d{4})-(\d{1,2})$/.exec(words[i]!);
  if (iso) return { month: `${iso[1]}-${iso[2]!.padStart(2, "0")}`, used: 1 };
  const named = MONTH_WORDS.get(words[i]!.replace(/\.$/, ""));
  const year = words[i + 1];
  return named !== undefined && year && /^\d{4}$/.test(year) ? { month: `${year}-${String(named + 1).padStart(2, "0")}`, used: 2 } : null;
}

/**
 * The words after /queue as the queue form's fields: one of DOL's queues and the month the person filed, as
 * "PERM 2025-11", "OEWS November 2025", "pwd non-oews Nov 2025", "H-1B OEWS Aug 2026" or "H-2B Oct 2026". Null when either is missing
 * or a word is neither.
 * Read only for its shape: `checkTarget` then runs the form's own checks on what this returns.
 */
export function parseQueueText(text: string): { queue: string; filingMonth: string } | null {
  const words = text.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
  let queue: string | undefined;
  let filingMonth: string | undefined;
  let h1b = false;
  let seasonal: string | undefined;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (w === "pwd" || w === "queue") continue;
    if (/^h-?1b1?$/.test(w)) {
      h1b = true;
      continue;
    }
    if (/^h-?2b$/.test(w) || /^cw-?1$/.test(w)) {
      if (seasonal) return null;
      seasonal = w.startsWith("h") ? "h2b-oews" : "cw1-oews";
      continue;
    }
    if (w === "non" && words[i + 1] === "oews") {
      queue = "pwd-nonoews";
      i++;
      continue;
    }
    const named = QUEUE_WORDS.get(w);
    if (named) {
      queue = named;
      continue;
    }
    const at = monthAt(words, i);
    if (!at) return null;
    filingMonth = at.month;
    i += at.used - 1;
  }
  // DOL prints one wage row for an H-2B or CW-1 job, so the visa alone names it; the PERM queue isn't its.
  if (seasonal) queue = !h1b && (queue === undefined || queue === "pwd-oews") ? seasonal : undefined;
  // "H-1B" names which of DOL's two wage rows, so it needs a survey beside it and never goes with the PERM queue.
  if (h1b) queue = queue?.startsWith("pwd-") ? queue.replace("pwd-", "h1b-") : undefined;
  return queue && filingMonth ? { queue, filingMonth } : null;
}

function queueTarget(text: string): TelegramTarget | null {
  const asked = parseQueueText(text);
  return asked ? { kind: "queue", ...asked } : null;
}

/**
 * A USCIS form and the month it was filed, sent on their own ("I-485 November 2025"): one of the forms whose months our
 * sample counts, answered with that month's figures (convex/telegramLookup.ts). Null for anything else.
 */
export function monthAsked(text: string): { form: string; month: string } | null {
  const t = monthFollowTarget(text);
  return t?.form && t.filingMonth && isMonthForm(t.form) ? { form: t.form, month: t.filingMonth } : null;
}

/**
 * The words after /month: a USCIS form, by its number or a name people use, and the month it was filed, in either
 * order: "I-485 2025-11", "EAD October 2026". Null without exactly one of each. Read only for its shape, as /queue is.
 */
function monthFollowTarget(text: string): TelegramTarget | null {
  const words = text.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
  const at = words.flatMap((_, i) => {
    const m = monthAt(words, i);
    return m ? [{ i, ...m }] : [];
  });
  if (at.length !== 1) return null;
  const { i, month, used } = at[0]!;
  const form = formOfWords([...words.slice(0, i), ...words.slice(i + used)].join(" "));
  return form ? { kind: "month", form, filingMonth: month } : null;
}

const linkResult = v.object({ ok: v.boolean(), message: v.string(), throttled: v.optional(v.boolean()), full: v.optional(v.boolean()) });

/** Keep a code's hash and what it stands for, after every guard. The route makes the code and builds the link. */
export const startLink = internalMutation({
  args: {
    ...targetArgs,
    /** SHA-256 of the one-time code, computed by the HTTP layer. */
    codeHash: v.string(),
    /** The forwarded address's keyed hash, computed by the HTTP layer. */
    ipHash: v.string(),
  },
  returns: linkResult,
  handler: async (ctx, a) => {
    if (!TELEGRAM_ON || !kindOn(a.kind)) return { ok: false, message: OFF_REPLY };
    // Shape first, before any limit is charged.
    const checked = checkTarget(a);
    if (!checked.ok) return { ok: false, message: checked.message };
    if (checked.target.kind === "employer" && !checked.target.employerName) return { ok: false, message: "We don't know that employer." };
    if (a.codeHash.length !== 64 || a.ipHash.length !== 64) return { ok: false, message: "Malformed request." };

    const perIp = await checkAndRecordRateLimit(ctx, a.ipHash, "telegram-link", TELEGRAM_LINK_IP_LIMIT);
    if (!perIp.allowed) return { ok: false, throttled: true, message: "That's enough for one hour. Try again later." };

    // A receipt nobody watches yet needs room in the beta when the chat starts; said now, so nobody is sent to
    // Telegram for nothing. Read before the budget is charged, so a full beta spends nothing.
    const target = checked.target;
    if (target.kind === "receipt" && !(await receiptRow(ctx, target.receipt!)) && (await betaFull(ctx))) {
      return { ok: false, full: true, message: FULL_REPLY };
    }

    // Charged last of the checks and before the write: a refusal leaves nothing behind.
    const budget = await checkAndRecordRateLimit(ctx, "all", TELEGRAM_BUDGETS.link.key, telegramWindowFor("link"));
    if (!budget.allowed) return { ok: false, throttled: true, message: "New Telegram alerts are paused for today. Try again tomorrow." };

    const now = Date.now();
    await ctx.db.insert("telegramLinks", { codeHash: a.codeHash, kind: target.kind, ...targetFields(target), createdAt: now, expiresAt: now + LINK_TTL_MS });
    return { ok: true, message: "Open Telegram and tap Start." };
  },
});

const replyResult = v.object({ reply: v.union(v.string(), v.null()) });

/** The chat started with a code: make the follow, delete the code, and say what it'll hear about. */
export const linkChat = internalMutation({
  args: {
    codeHash: v.string(),
    chatId: v.string(),
    /** The chat ID's keyed hash, for the per-chat reply limit: the limiter never stores the ID itself. */
    chatHash: v.string(),
  },
  returns: replyResult,
  handler: async (ctx, a) => {
    if (!TELEGRAM_ON) return { reply: null };
    if (a.codeHash.length !== 64 || a.chatHash.length !== 64 || !chatIdOk(a.chatId)) return { reply: null };
    const say = async (text: string) => ({ reply: (await mayReply(ctx, a.chatHash)) ? text : null });

    const link = await ctx.db
      .query("telegramLinks")
      .withIndex("by_code", (q) => q.eq("codeHash", a.codeHash))
      .first();
    if (!link || link.expiresAt < Date.now()) {
      if (link) await ctx.db.delete(link._id);
      return await say(EXPIRED_REPLY);
    }
    await ctx.db.delete(link._id);
    // A kind switched off since the link was made follows nothing.
    if (!kindOn(link.kind)) return await say(OFF_REPLY);
    const target: TelegramTarget = {
      kind: link.kind,
      caseNumber: link.caseNumber,
      receipt: link.receipt,
      block: link.block,
      form: link.form,
      category: link.category,
      country: link.country,
      queue: link.queue,
      filingMonth: link.filingMonth,
      employer: link.employer,
      employerName: link.employerName,
    };

    return await say(await startFollow(ctx, a.chatId, target));
  },
});

/**
 * Make (or reopen) one follow for a chat and say what it'll hear about: shared by a code's start and a message.
 * Every detector is reset, so the first message is the next change, never what the chat already knew.
 */
export async function startFollow(ctx: MutationCtx, chatId: string, target: TelegramTarget): Promise<string> {
  const mine = await ctx.db.query("telegramFollows").withIndex("by_chat", (q) => q.eq("chatId", chatId)).take(CHAT_READ);
  const same = mine.find((r) => sameTarget({ ...r }, target));
  // A queue's or a form's new month replaces the open one; the same month again is already on.
  const replacing = same !== undefined && same.closedAt === undefined && (target.kind === "queue" || target.kind === "month") && same.filingMonth !== target.filingMonth;
  if (same && same.closedAt === undefined && !replacing) {
    // A receipt followed again with its form named keeps that form as its label (/list shows and filters by it).
    if (target.kind === "receipt" && target.form && same.form !== target.form) await ctx.db.patch(same._id, { form: target.form });
    return ALREADY_REPLY;
  }
  if (!replacing && mine.filter((r) => r.closedAt === undefined).length >= FOLLOWS_PER_CHAT) return CHAT_FULL_REPLY;

  // Each kind's baseline, so the first message is the next change, never what the page already showed.
  const now = Date.now();
  // Every detector reset: a chat back after /stop starts again, never told about the gap.
  const fresh: {
    lastSeenStatus?: string;
    decidedAt?: number;
    toldKeys?: string[];
    lastSeenBulletin?: string;
    lastSeenCutoff?: string;
    lastToldAt?: number;
  } = {
    lastSeenStatus: undefined,
    decidedAt: undefined,
    toldKeys: undefined,
    lastSeenBulletin: undefined,
    lastSeenCutoff: undefined,
    lastToldAt: undefined,
  };
  /** A followed block's approvals by day, told with the yes. */
  let approvals: string | null = null;
  if (target.kind === "receipt") {
    const holding = await addWatcher(ctx, target.receipt!);
    if (!holding) return FULL_REPLY;
    fresh.lastSeenStatus = holding.status;
  } else if (target.kind === "block") {
    const snap = await ctx.db.query("blockSnapshots").withIndex("by_block", (q) => q.eq("block", target.block!)).first();
    fresh.toldKeys = earnedKeys(snap, target.form);
    const days = snap ? approvalDaysFor(snap, target.form) : null;
    if (snap && days) approvals = approvalDaysLine(days, snap.asOf, easternDay(now));
  }

  // A queue alert's new month, or an employer's name as our records now give it, replaces what the follow held.
  const id = same ? same._id : await ctx.db.insert("telegramFollows", { chatId, kind: target.kind, ...targetFields(target), ...fresh, failures: 0, createdAt: now });
  if (same) await ctx.db.patch(same._id, { ...targetFields(target), ...fresh, failures: 0, createdAt: now, closedAt: undefined });
  await afterFollow(ctx, id, target);
  return linkedReply(target, approvals);
}

/** Whether a kind's Telegram alerts are on: the newer kinds each have their own switch beside TELEGRAM_ON. */
function kindOn(kind: TelegramTarget["kind"]): boolean {
  if (kind === "queue") return QUEUE_CHANNELS_ON;
  if (kind === "employer") return EMPLOYER_CHANNELS_ON;
  if (kind === "month") return telegramMonthOpen();
  return true;
}

/**
 * What a new follow sets off: an employer's moves already in the census are marked told (the page showed them); a
 * month DOL's latest figure has already reached is told now, as the email's confirm does, not at the next publication.
 */
async function afterFollow(ctx: MutationCtx, id: Doc<"telegramFollows">["_id"], target: TelegramTarget): Promise<void> {
  if (target.kind === "employer" && target.employer) {
    await ctx.scheduler.runAfter(0, internal.employerAlerts.seedChannelFollow, { slug: target.employer, telegramId: id });
    return;
  }
  if (target.kind !== "queue" || !target.queue || !isQueue(target.queue) || !target.filingMonth) return;
  const latest = await ctx.db.query("dolProcessingTimes").withIndex("by_fetched").order("desc").first();
  const frontier = latest ? frontierFor(target.queue, latest) : null;
  if (latest && frontier !== null && target.filingMonth <= frontier) {
    await ctx.scheduler.runAfter(0, internal.telegramSend.sendForQueue, {
      frontier,
      asOf: target.queue === "perm" ? latest.permAsOf : (latest.pwdAsOf ?? latest.permAsOf),
      queue: target.queue,
      source: "dol",
    });
  }
}

/** Which of the bot's switched commands the help and the menu name. */
export const helpParts = () => ({ account: telegramAccountLinkOn(), month: telegramMonthOpen() });

const chatArgs = {
  chatId: v.string(),
  /** The chat ID's keyed hash, for the per-chat limits: the limiter never stores the ID itself. */
  chatHash: v.string(),
};

/**
 * A message that names something to follow, or a follow command's words (`kind`, as /case or /queue): checked like a
 * form's link, the chat's hourly share in the address's place. A command's words that aren't its kind get how to use
 * it; /employer always does, since the chat can't look an employer up.
 */
export const followText = internalMutation({
  args: { ...chatArgs, text: v.string(), kind: v.optional(telegramKind) },
  // `bulletinLine`: a visa bulletin line was followed, so the route may add its two dates and the chart USCIS accepts.
  returns: v.object({ reply: v.union(v.string(), v.null()), bulletinLine: v.optional(v.object({ category: v.string(), country: v.string() })) }),
  handler: async (ctx, a): Promise<{ reply: string | null; bulletinLine?: { category: string; country: string } }> => {
    if (!TELEGRAM_ON) return { reply: null };
    if (a.chatHash.length !== 64 || !chatIdOk(a.chatId) || a.text.length > 200) return { reply: null };
    const say = async (text: string) => ({ reply: (await mayReply(ctx, a.chatHash)) ? text : null });

    // A question the site answers gets its page, before a line in it ("EB-2 India") is read as one to follow.
    const question = a.kind ? null : questionFor(a.text);
    if (question && readsAsQuestion(a.text)) return await say(questionReply(question));

    if (a.kind === "month" && !kindOn("month")) return await say(MONTH_OFF_REPLY);
    // Shape first, before any limit is charged.
    const asked =
      a.kind === "queue" ? queueTarget(a.text) : a.kind === "month" ? monthFollowTarget(a.text) : a.kind === "employer" ? null : parseChatText(a.text);
    if (a.kind && asked?.kind !== a.kind) return await say(FOLLOW_HOW[a.kind]);
    if (!asked) return await say(question ? questionReply(question) : unknownReply(helpParts()));
    const checked = checkTarget(asked);
    if (!checked.ok) return await say(a.kind ? FOLLOW_HOW[a.kind] : checked.message);
    const target = checked.target;
    if (!kindOn(target.kind)) return await say(OFF_REPLY);
    // A month USCIS has reached already, or one our sample doesn't hold, is answered in words and never followed.
    const refusal = target.kind === "month" ? await monthRefusalNow(ctx, target.form!, target.filingMonth!) : null;
    if (refusal) return await say(refusal);

    const perChat = await checkAndRecordRateLimit(ctx, a.chatHash, "telegram-chat-follow", TELEGRAM_CHAT_FOLLOW_LIMIT);
    if (!perChat.allowed) return await say("That's enough for one hour. Try again later.");
    if (target.kind === "receipt" && !(await receiptRow(ctx, target.receipt!)) && (await betaFull(ctx))) return await say(FULL_REPLY);
    // Charged last of the checks and before the write: a refusal leaves nothing behind.
    const budget = await checkAndRecordRateLimit(ctx, "all", TELEGRAM_BUDGETS.link.key, telegramWindowFor("link"));
    if (!budget.allowed) return await say("New Telegram alerts are paused for today. Try again tomorrow.");
    const started = await startFollow(ctx, a.chatId, target);
    const said = await say(started);
    if (target.kind !== "bulletin" || !target.category || started === CHAT_FULL_REPLY) return said;
    return { ...said, bulletinLine: { category: target.category, country: target.country ?? "worldwide" } };
  },
});

/**
 * A chat's open follows as /list and /stop read them (convex/lib/telegramList.ts), in the order they were made: each
 * with the status it last read and, for a receipt, the checker's group, the form (the one the person named, else
 * USCIS's) and when its status last changed. A follow's newest news is a receipt's newest status, else the last
 * message told about it.
 */
export async function chatFollows(ctx: Pick<MutationCtx, "db">, chatId: string): Promise<{ follows: ChatFollow[]; rows: Doc<"telegramFollows">[] }> {
  const rows = (await ctx.db.query("telegramFollows").withIndex("by_chat", (q) => q.eq("chatId", chatId)).take(CHAT_READ)).filter(
    (r) => r.closedAt === undefined,
  );
  const follows: ChatFollow[] = [];
  for (const r of rows) {
    const held = r.kind === "receipt" && r.receipt ? await receiptRow(ctx, r.receipt) : null;
    follows.push({
      id: r._id,
      target: { kind: r.kind, ...targetFields({ ...r }) },
      // A receipt's newest status as the checker read it (its group is that status's), else what the follow last read.
      status: held?.status ?? r.lastSeenStatus ?? null,
      group: held?.group ?? null,
      form: r.kind === "receipt" ? (r.form ?? held?.form ?? null) : null,
      decided: r.decidedAt !== undefined,
      movedAt: (r.kind === "receipt" ? held?.changedAt : undefined) ?? r.lastToldAt ?? null,
      createdAt: r.createdAt,
    });
  }
  return { follows, rows };
}

/** /list, and the words after it: what the chat follows, narrowed and sorted by them (convex/lib/telegramList.ts). */
export const listChat = internalMutation({
  args: { ...chatArgs, text: v.optional(v.string()) },
  returns: replyResult,
  handler: async (ctx, a) => {
    if (!TELEGRAM_ON) return { reply: null };
    if (a.chatHash.length !== 64 || !chatIdOk(a.chatId) || (a.text ?? "").length > 200) return { reply: null };
    const { follows } = await chatFollows(ctx, a.chatId);
    const ask = readListAsk(a.text ?? "");
    const shown = chooseFollows(follows, ask);
    return { reply: (await mayReply(ctx, a.chatHash)) ? listReply(shown, { total: follows.length, ask }) : null };
  },
});

/**
 * /stop and a number, a line or a word: close the one follow it names (`pickToStop`), or say which it could mean, or
 * that the chat doesn't follow it. A way out, so it works whatever the switch says and charges only the reply.
 */
export const unfollowChat = internalMutation({
  args: { ...chatArgs, text: v.string() },
  returns: replyResult,
  handler: async (ctx, a) => {
    if (a.chatHash.length !== 64 || !chatIdOk(a.chatId) || a.text.length > 200) return { reply: null };
    const say = async (text: string) => ({ reply: (await mayReply(ctx, a.chatHash)) ? text : null });
    const { follows, rows } = await chatFollows(ctx, a.chatId);
    const target = parseChatText(a.text) ?? queueTarget(a.text) ?? monthFollowTarget(a.text);
    const named = pickToStop(target, a.text, follows);
    if (named.length === 0) return await say(notFollowedReply(a.text));
    if (named.length > 1) return await say(stopWhichReply(named));
    const row = rows.find((r) => r._id === named[0]!.id);
    if (row) await closeFollow(ctx, row);
    return await say(stoppedOneReply(named[0]!, follows.length - 1));
  },
});

/** A bare /start, /help or any other command: what the bot follows and how to ask. */
export const helpChat = internalMutation({
  args: chatArgs,
  returns: replyResult,
  handler: async (ctx, a) => {
    if (!TELEGRAM_ON) return { reply: null };
    if (a.chatHash.length !== 64 || !chatIdOk(a.chatId)) return { reply: null };
    return { reply: (await mayReply(ctx, a.chatHash)) ? helpReply(helpParts()) : null };
  },
});

/** A USCIS account's answer sent to the chat: where to read it, and that the message is better deleted. Nothing of it reaches here. */
export const accountAnswerChat = internalMutation({
  args: chatArgs,
  returns: replyResult,
  handler: async (ctx, a) => {
    if (!TELEGRAM_ON) return { reply: null };
    if (a.chatHash.length !== 64 || !chatIdOk(a.chatId)) return { reply: null };
    return { reply: (await mayReply(ctx, a.chatHash)) ? ACCOUNT_ANSWER_REPLY : null };
  },
});

/** /daily: turn the evening message on or off, or change its parts (convex/lib/telegramDailyParts.ts). A closed row
 * keeps its parts, so turning it back on keeps the chat's choice. /daily now (and /today) sends the figures at once. */
export const dailyChat = internalMutation({
  args: { ...chatArgs, text: v.string() },
  returns: replyResult,
  handler: async (ctx, a) => {
    if (!TELEGRAM_ON || !TELEGRAM_DAILY_ON) return { reply: null };
    if (a.chatHash.length !== 64 || !chatIdOk(a.chatId) || a.text.length > 200) return { reply: null };
    const say = async (text: string) => ({ reply: (await mayReply(ctx, a.chatHash)) ? text : null });
    const row = await ctx.db.query("telegramDaily").withIndex("by_chat", (q) => q.eq("chatId", a.chatId)).first();
    const asked = parseDailyArgs(a.text, row ? (row.parts as DailyPart[]) : null, row !== null && row.closedAt === undefined);
    if ("error" in asked) return await say(asked.error);
    if ("now" in asked) {
      // The figures at once, whatever the evening message says, and nothing saved changes. The chat's hourly share,
      // then the day's own pool, are charged here before the send is scheduled; a refusal is told in a sentence.
      const perChat = await checkAndRecordRateLimit(ctx, a.chatHash, "telegram-daily-now", TELEGRAM_DAILY_NOW_CHAT_LIMIT);
      if (!perChat.allowed) return await say(dailyNowLimitReply(TELEGRAM_DAILY_NOW_CHAT_LIMIT.limit, perChat.resetInMs));
      if (!(await chargeDailyNow(ctx))) return await say(DAILY_NOW_PAUSED_REPLY);
      await ctx.scheduler.runAfter(0, internal.telegramSend.sendDailyNow, { chatId: a.chatId, parts: asked.parts });
      return { reply: null };
    }
    if (!asked.on) {
      if (row && row.closedAt === undefined) await ctx.db.patch(row._id, { closedAt: Date.now() });
      return await say(dailyReply(false, asked.parts));
    }
    // Changing the parts of an open row costs nothing. Starting one, or turning a closed one back on, is charged like a
    // follow: the chat's hourly share, then the day's link budget last, before the write.
    if (row && row.closedAt === undefined) {
      await ctx.db.patch(row._id, { parts: asked.parts });
      return await say(dailyReply(true, asked.parts));
    }
    const perChat = await checkAndRecordRateLimit(ctx, a.chatHash, "telegram-chat-follow", TELEGRAM_CHAT_FOLLOW_LIMIT);
    if (!perChat.allowed) return await say("That's enough for one hour. Try again later.");
    const budget = await checkAndRecordRateLimit(ctx, "all", TELEGRAM_BUDGETS.link.key, telegramWindowFor("link"));
    if (!budget.allowed) return await say("New Telegram alerts are paused for today. Try again tomorrow.");
    if (row) await ctx.db.patch(row._id, { parts: asked.parts, closedAt: undefined, failures: 0 });
    else await ctx.db.insert("telegramDaily", { chatId: a.chatId, parts: asked.parts, createdAt: Date.now(), failures: 0 });
    return await say(dailyReply(true, asked.parts));
  },
});

/**
 * /stop: close every follow of the chat, and undo its link to an account (convex/telegramAccount.ts). Works whatever
 * the switches say, so nobody is left without a way out.
 */
export const stopChat = internalMutation({
  args: { chatId: v.string(), chatHash: v.string() },
  returns: v.object({ reply: v.union(v.string(), v.null()), closed: v.number() }),
  handler: async (ctx, a) => {
    if (a.chatHash.length !== 64 || !chatIdOk(a.chatId)) return { reply: null, closed: 0 };
    const rows = await ctx.db.query("telegramFollows").withIndex("by_chat", (q) => q.eq("chatId", a.chatId)).take(CHAT_READ);
    let closed = 0;
    for (const r of rows) if (await closeFollow(ctx, r)) closed++;
    if (await closeDailyForChat(ctx, a.chatId)) closed++;
    const unlinked = await unlinkChatAccount(ctx, a.chatId);
    const words = closed > 0 || unlinked ? (unlinked ? `${STOPPED_REPLY} ${STOPPED_UNLINKED_LINE}` : STOPPED_REPLY) : NOTHING_TO_STOP_REPLY;
    const reply = (await mayReply(ctx, a.chatHash)) ? words : null;
    return { reply, closed };
  },
});

/** Telegram refused the chat for good (the person blocked the bot): every follow of it ends, and its account link. */
export const closeChat = internalMutation({
  args: { chatId: v.string() },
  returns: v.number(),
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("telegramFollows").withIndex("by_chat", (q) => q.eq("chatId", a.chatId)).take(CHAT_READ);
    let closed = 0;
    for (const r of rows) if (await closeFollow(ctx, r)) closed++;
    if (await closeDailyForChat(ctx, a.chatId)) closed++;
    await unlinkChatAccount(ctx, a.chatId);
    return closed;
  },
});

/** A tap on a decision's rating button, answered in the chat's own words (convex/telegramSend.ts `answerTap`). */
export const RATED_REPLY = "Thanks for rating this alert.";
export const ALREADY_RATED_REPLY = "You've already rated this alert.";
export const NOTHING_TO_RATE_REPLY = "There's no alert here to rate.";
export const RATINGS_PAUSED_REPLY = "Ratings are paused for today. Thanks for trying.";

/**
 * A tap on a decision message's rating button (convex/lib/telegramWords.ts `keyboardFor`), kept beside the email
 * ratings with no chat id (`saveTelegramRating` in convex/alertRatings.ts), once per message. The chat's hourly share
 * of taps is charged first, and past it a tap gets no answer at all; a message already rated keeps its rating; only a
 * chat that follows, or followed, that kind of alert can rate one; and the day's ratings across every chat are
 * charged last, before the write. A tap's answer is no message, so no send pool is charged.
 */
export const rateTap = internalMutation({
  args: { ...chatArgs, messageId: v.number(), score: v.number(), kind: v.union(v.literal("case"), v.literal("receipt")) },
  returns: v.object({ answer: v.union(v.string(), v.null()), score: v.number(), strip: v.boolean() }),
  handler: async (ctx, a) => {
    const silent = { answer: null, score: 0, strip: false };
    if (!TELEGRAM_ON || !TELEGRAM_RATINGS_ON) return silent;
    if (a.chatHash.length !== 64 || !chatIdOk(a.chatId) || !Number.isSafeInteger(a.messageId) || a.messageId <= 0) return silent;
    if (!Number.isInteger(a.score) || a.score < 1 || a.score > 5) return silent;
    const perChat = await checkAndRecordRateLimit(ctx, a.chatHash, "telegram-chat-rating", TELEGRAM_CHAT_RATING_LIMIT);
    if (!perChat.allowed) return silent;
    const key = await telegramRatingKey(a.chatHash, a.messageId);
    const rated = await ratingByKey(ctx, key);
    if (rated) return { answer: ALREADY_RATED_REPLY, score: rated.score ?? 0, strip: true };
    const mine = await ctx.db.query("telegramFollows").withIndex("by_chat", (q) => q.eq("chatId", a.chatId)).take(CHAT_READ);
    if (!mine.some((r) => r.kind === a.kind)) return { answer: NOTHING_TO_RATE_REPLY, score: 0, strip: false };
    const day = await checkAndRecordRateLimit(ctx, "all", TELEGRAM_RATINGS_DAY.key, TELEGRAM_RATINGS_DAY);
    if (!day.allowed) return { answer: RATINGS_PAUSED_REPLY, score: 0, strip: false };
    await saveTelegramRating(ctx, { key, kind: a.kind, score: a.score });
    return { answer: RATED_REPLY, score: a.score, strip: true };
  },
});

// ============================================================================
// What the sends read (convex/telegramSend.ts)
// ============================================================================

const statusRow = v.object({ id: v.id("telegramFollows"), chatId: v.string(), lastSeenStatus: v.optional(v.string()) });

/** Each receipt's newest status and form, and its open follows. */
export const receiptFollows = internalQuery({
  args: { receipts: v.array(v.string()) },
  returns: v.array(
    v.object({
      receipt: v.string(),
      status: v.union(v.string(), v.null()),
      form: v.union(v.string(), v.null()),
      /** USCIS's status group, as the checker read it: what makes a move a decision. */
      group: v.union(v.string(), v.null()),
      rows: v.array(statusRow),
    }),
  ),
  handler: async (ctx, a) => {
    const out = [];
    for (const receipt of a.receipts.slice(0, 500)) {
      const held = await receiptRow(ctx, receipt);
      const rows = await ctx.db
        .query("telegramFollows")
        .withIndex("by_receipt_closed", (q) => q.eq("receipt", receipt).eq("closedAt", undefined))
        .take(500);
      out.push({
        receipt,
        status: held?.status ?? null,
        form: held?.form ?? null,
        group: held?.group ?? null,
        rows: rows.map((r) => ({ id: r._id, chatId: r.chatId, lastSeenStatus: r.lastSeenStatus })),
      });
    }
    return out;
  },
});

const countsValidator = v.object({ total: v.number(), approved: v.number(), denied: v.number(), rfe: v.number(), waiting: v.number() });

export const blockFollows = internalQuery({
  args: { block: v.string() },
  returns: v.object({
    snap: v.union(
      v.null(),
      v.object({
        every: v.boolean(),
        byForm: v.record(v.string(), countsValidator),
        summaryOf: v.optional(v.string()),
        summaryFrom: v.optional(v.string()),
        summaryByForm: v.optional(v.record(v.string(), countsValidator)),
        asOf: v.string(),
        ...approvalFields,
      }),
    ),
    rows: v.array(v.object({ id: v.id("telegramFollows"), chatId: v.string(), form: v.optional(v.string()), told: v.array(v.string()) })),
  }),
  handler: async (ctx, a) => {
    const s = await ctx.db.query("blockSnapshots").withIndex("by_block", (q) => q.eq("block", a.block)).first();
    const rows = await ctx.db
      .query("telegramFollows")
      .withIndex("by_block_closed", (q) => q.eq("block", a.block).eq("closedAt", undefined))
      .take(2000);
    return {
      snap: s ? { every: s.every, byForm: s.byForm, summaryOf: s.summaryOf, summaryFrom: s.summaryFrom, summaryByForm: s.summaryByForm, asOf: s.asOf, days: s.days, formDays: s.formDays } : null,
      rows: rows.map((r) => ({ id: r._id, chatId: r.chatId, form: r.form, told: r.toldKeys ?? [] })),
    };
  },
});

const sweepRow = v.object({
  id: v.id("telegramFollows"),
  chatId: v.string(),
  caseNumber: v.optional(v.string()),
  decidedAt: v.optional(v.number()),
  lastToldAt: v.optional(v.number()),
  category: v.optional(v.string()),
  country: v.optional(v.string()),
  lastSeenStatus: v.optional(v.string()),
  lastSeenBulletin: v.optional(v.string()),
  lastSeenCutoff: v.optional(v.string()),
});

/** One page of a kind's open follows, for the case and bulletin sweeps; they walk every page. */
export const openFollows = internalQuery({
  args: { kind: v.union(v.literal("case"), v.literal("bulletin")), cursor: v.union(v.string(), v.null()) },
  returns: v.object({ rows: v.array(sweepRow), cursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, a) => {
    const page = await ctx.db
      .query("telegramFollows")
      .withIndex("by_kind_closed", (q) => q.eq("kind", a.kind).eq("closedAt", undefined))
      .paginate({ numItems: 2000, cursor: a.cursor });
    return {
      rows: page.page.map((r) => ({
        id: r._id,
        chatId: r.chatId,
        caseNumber: r.caseNumber,
        decidedAt: r.decidedAt,
        lastToldAt: r.lastToldAt,
        category: r.category,
        country: r.country,
        lastSeenStatus: r.lastSeenStatus,
        lastSeenBulletin: r.lastSeenBulletin,
        lastSeenCutoff: r.lastSeenCutoff,
      })),
      cursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

// ============================================================================
// Claims: every message is claimed, and charged, before it's sent
// ============================================================================

const claimed = v.object({ previous: v.union(v.string(), v.null()), spent: v.boolean() });

/**
 * Claim a case's or a receipt's message: the follow takes the new status now, so a second run at the same moment finds
 * nothing new, and the day's sends are charged. `previous` is the status it held, or null when there's nothing to
 * send (it holds this status, has no baseline, or closed) or the day is spent (`spent`).
 */
export const claimStatus = internalMutation({
  args: { id: v.id("telegramFollows"), status: v.string() },
  returns: claimed,
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined || row.lastSeenStatus === undefined || row.lastSeenStatus === a.status) return { previous: null, spent: false };
    if (!(await chargeSend(ctx))) return { previous: null, spent: true };
    await ctx.db.patch(a.id, { lastSeenStatus: a.status, lastCheckedAt: Date.now() });
    return { previous: row.lastSeenStatus, spent: false };
  },
});

/** A first status found after linking, taken silently. A DOL case first seen decided starts its year of watching. */
export const seedStatus = internalMutation({
  args: { id: v.id("telegramFollows"), status: v.string(), isFinal: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (row && row.lastSeenStatus === undefined) {
      const now = Date.now();
      await ctx.db.patch(a.id, { lastSeenStatus: a.status, lastCheckedAt: now, ...(a.isFinal === true ? { decidedAt: now } : {}) });
    }
    return null;
  },
});

/**
 * A DOL case's status recorded without a message, or its year of watching moved on (convex/lib/caseWatchRules.ts):
 * "lapse" takes a certification running out on its own clock; "decide" starts a decided case's year when none has
 * started; "told" follows a message about a move (a decision starts the year, a move out of one ends it); "retire"
 * ends the follow a year after the decision with nothing new.
 */
export const caseStep = internalMutation({
  args: {
    id: v.id("telegramFollows"),
    step: v.union(v.literal("lapse"), v.literal("decide"), v.literal("told"), v.literal("retire")),
    status: v.string(),
    isFinal: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.kind !== "case" || row.closedAt !== undefined) return null;
    const now = Date.now();
    if (a.step === "retire") {
      await closeFollow(ctx, row);
      return null;
    }
    if (a.step === "decide") {
      if (row.decidedAt === undefined) await ctx.db.patch(row._id, { decidedAt: now });
      return null;
    }
    if (a.step === "lapse") {
      await ctx.db.patch(row._id, { lastSeenStatus: a.status, lastCheckedAt: now });
      return null;
    }
    // Patching undefined deletes the field: a move back out of a final status ends the year.
    await ctx.db.patch(row._id, { decidedAt: a.isFinal ? now : undefined, lastCheckedAt: now });
    return null;
  },
});

/** Count one failed send; five in a row end the follow. */
async function failed(ctx: MutationCtx, row: Doc<"telegramFollows">, patch: Partial<Doc<"telegramFollows">>, count: boolean): Promise<void> {
  const failures = count ? row.failures + 1 : row.failures;
  await ctx.db.patch(row._id, { ...patch, failures });
  if (failures >= CLOSE_AFTER_FAILURES) await closeFollow(ctx, { ...row, ...patch, failures });
}

/**
 * A claimed message that couldn't go: the old status back, so the next check tries again. A flood-limit refusal
 * (`count` false) isn't the chat's fault and doesn't count toward closing it.
 */
export const unclaimStatus = internalMutation({
  args: { id: v.id("telegramFollows"), claimed: v.string(), previous: v.string(), count: v.boolean() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.lastSeenStatus !== a.claimed) return null;
    await failed(ctx, row, { lastSeenStatus: a.previous }, a.count);
    return null;
  },
});

/** The block's news a follow hasn't been told, claimed and charged; empty when it closed, was told, or the day's spent. */
export const claimBlock = internalMutation({
  args: { id: v.id("telegramFollows"), keys: v.array(v.string()) },
  returns: v.object({ keys: v.array(v.string()), spent: v.boolean() }),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined) return { keys: [], spent: false };
    const told = row.toldKeys ?? [];
    const fresh = a.keys.filter((k) => !told.includes(k));
    if (fresh.length === 0) return { keys: [], spent: false };
    if (!(await chargeSend(ctx))) return { keys: [], spent: true };
    await ctx.db.patch(a.id, { toldKeys: keepTold([...told, ...fresh]), lastCheckedAt: Date.now() });
    return { keys: fresh, spent: false };
  },
});

export const unclaimBlock = internalMutation({
  args: { id: v.id("telegramFollows"), keys: v.array(v.string()), count: v.boolean() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return null;
    await failed(ctx, row, { toldKeys: (row.toldKeys ?? []).filter((k) => !a.keys.includes(k)) }, a.count);
    return null;
  },
});

/**
 * A bulletin line's new month. Silent when the line held (the month advances), as the email is; a move is claimed and
 * charged. `send` is true when a message is owed and claimed.
 */
export const claimBulletin = internalMutation({
  args: { id: v.id("telegramFollows"), month: v.string(), cutoff: v.string() },
  returns: v.object({ send: v.boolean(), spent: v.boolean() }),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined) return { send: false, spent: false };
    if (row.lastSeenBulletin === undefined || row.lastSeenCutoff === undefined) {
      await ctx.db.patch(a.id, { lastSeenBulletin: a.month, lastSeenCutoff: a.cutoff, lastCheckedAt: Date.now() });
      return { send: false, spent: false };
    }
    if (row.lastSeenBulletin >= a.month) return { send: false, spent: false };
    if (row.lastSeenCutoff === a.cutoff) {
      await ctx.db.patch(a.id, { lastSeenBulletin: a.month, lastCheckedAt: Date.now() });
      return { send: false, spent: false };
    }
    if (!(await chargeSend(ctx))) return { send: false, spent: true };
    await ctx.db.patch(a.id, { lastSeenBulletin: a.month, lastSeenCutoff: a.cutoff, lastCheckedAt: Date.now() });
    return { send: true, spent: false };
  },
});

export const unclaimBulletin = internalMutation({
  args: { id: v.id("telegramFollows"), claimed: v.string(), month: v.string(), cutoff: v.string(), count: v.boolean() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.lastSeenBulletin !== a.claimed) return null;
    await failed(ctx, row, { lastSeenBulletin: a.month, lastSeenCutoff: a.cutoff }, a.count);
    return null;
  },
});

// ============================================================================
// A wage request DOL issued: the PERM case that may follow it
// ============================================================================

const matchFollow = v.object({ id: v.id("telegramFollows"), chatId: v.string(), caseNumber: v.string(), toldPerms: v.array(v.string()), statusOver: v.boolean() });

/**
 * One page of the case follows the match sweep looks for (convex/lib/caseWatchRules.ts): a wage request whose issued
 * wage this chat was told or first saw, and a job order from its filing. `statusOver` says no status is left to tell,
 * so the sweep may end the follow. The sweep walks every page.
 */
export const matchFollows = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ rows: v.array(matchFollow), cursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, a) => {
    const page = await ctx.db
      .query("telegramFollows")
      .withIndex("by_kind_closed", (q) => q.eq("kind", "case").eq("closedAt", undefined))
      .paginate({ numItems: 2000, cursor: a.cursor });
    return {
      rows: page.page.flatMap((r) =>
        r.caseNumber && matchSweepTakes(r.caseNumber, r.lastSeenStatus)
          ? [{ id: r._id, chatId: r.chatId, caseNumber: r.caseNumber, toldPerms: r.toldPerms ?? [], statusOver: keepsLookingForNext(r.caseNumber, r.lastSeenStatus) }]
          : [],
      ),
      cursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

/** What this chat was already told may follow any wage request it follows, and the cases it already follows. */
export const matchState = internalQuery({
  args: { chatId: v.string() },
  returns: v.object({ told: v.array(v.string()), watched: v.array(v.string()) }),
  handler: async (ctx, a) => {
    const mine = await ctx.db.query("telegramFollows").withIndex("by_chat", (q) => q.eq("chatId", a.chatId)).take(CHAT_READ);
    return {
      told: [...new Set(mine.flatMap((r) => r.toldPerms ?? []))],
      watched: mine.flatMap((r) => (r.kind === "case" && r.caseNumber && r.closedAt === undefined ? [r.caseNumber] : [])),
    };
  },
});

/**
 * Claim one PERM's message before it goes, and charge the day's sends: it joins the follow's told list now, so a
 * second run finds it told. `claimed` is false when it was told already, the follow is full (MATCH_CAP) or closed, or
 * the day is spent (`spent`).
 */
export const claimMatch = internalMutation({
  args: { id: v.id("telegramFollows"), perm: v.string() },
  returns: v.object({ claimed: v.boolean(), spent: v.boolean() }),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined || row.kind !== "case") return { claimed: false, spent: false };
    const told = row.toldPerms ?? [];
    if (told.includes(a.perm) || told.length >= MATCH_CAP) return { claimed: false, spent: false };
    if (!(await chargeSend(ctx))) return { claimed: false, spent: true };
    await ctx.db.patch(a.id, { toldPerms: [...told, a.perm], lastCheckedAt: Date.now() });
    return { claimed: true, spent: false };
  },
});

/** A claimed PERM whose message didn't go: free it for the next run, counting the failure unless it was a flood. */
export const unclaimMatch = internalMutation({
  args: { id: v.id("telegramFollows"), perm: v.string(), count: v.boolean() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return null;
    await failed(ctx, row, { toldPerms: (row.toldPerms ?? []).filter((p) => p !== a.perm) }, a.count);
    return null;
  },
});

/** A wage request whose wage determination expired: its follow ends, quietly. */
export const endMatch = internalMutation({
  args: { id: v.id("telegramFollows") },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (row) await closeFollow(ctx, row);
    return null;
  },
});

// ============================================================================
// DOL's queue reaching a month, and an employer's moves
// ============================================================================

/** An employer's moves remembered per follow, newest kept, as the email follow keeps them: the census holds a week. */
const MOVES_KEPT = 200;
const keepMoves = (keys: readonly string[]): string[] => [...new Set(keys)].slice(-MOVES_KEPT);

/** The open queue follows DOL's month has reached in one queue: the send's list. */
export const queueFollows = internalQuery({
  args: { queue: queueValidator, frontier: v.string() },
  returns: v.array(v.object({ id: v.id("telegramFollows"), chatId: v.string(), filingMonth: v.string() })),
  handler: async (ctx, a) => {
    const rows = await ctx.db
      .query("telegramFollows")
      .withIndex("by_kind_closed", (q) => q.eq("kind", "queue").eq("closedAt", undefined))
      .take(2000);
    return rows.flatMap((r) =>
      r.queue === a.queue && r.filingMonth && r.filingMonth <= a.frontier && !(r.toldKeys ?? []).includes(QUEUE_TOLD)
        ? [{ id: r._id, chatId: r.chatId, filingMonth: r.filingMonth }]
        : [],
    );
  },
});

/** The open follows of a form whose month USCIS has now reached, with its place: `sendForMonth`'s list. */
export const monthFollows = internalQuery({
  args: { form: v.string() },
  returns: v.object({
    reached: v.union(v.string(), v.null()),
    asOf: v.union(v.string(), v.null()),
    rows: v.array(v.object({ id: v.id("telegramFollows"), chatId: v.string(), filingMonth: v.string() })),
  }),
  handler: async (ctx, a) => {
    const place = await ctx.db.query("monthReached").withIndex("by_form", (q) => q.eq("form", a.form)).first();
    const reached = place?.reached ?? null;
    if (!place || reached === null) return { reached: null, asOf: null, rows: [] };
    const open = await ctx.db
      .query("telegramFollows")
      .withIndex("by_kind_closed", (q) => q.eq("kind", "month").eq("closedAt", undefined))
      .take(2000);
    const rows = open.flatMap((r) =>
      r.form === a.form && r.filingMonth && isReached(r.filingMonth, reached) && !(r.toldKeys ?? []).includes(QUEUE_TOLD)
        ? [{ id: r._id, chatId: r.chatId, filingMonth: r.filingMonth }]
        : [],
    );
    return { reached, asOf: place.asOf, rows };
  },
});

/** Claim a queue or USCIS month follow's one message and charge the day's sends. `send` false: told already, closed, or `spent`. */
export const claimQueue = internalMutation({
  args: { id: v.id("telegramFollows") },
  returns: v.object({ send: v.boolean(), spent: v.boolean() }),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined || (row.kind !== "queue" && row.kind !== "month") || (row.toldKeys ?? []).includes(QUEUE_TOLD)) return { send: false, spent: false };
    if (!(await chargeSend(ctx))) return { send: false, spent: true };
    await ctx.db.patch(a.id, { toldKeys: [QUEUE_TOLD], lastCheckedAt: Date.now() });
    return { send: true, spent: false };
  },
});

/** A queue or USCIS month follow's message that didn't go: due again, counting the failure unless it was a flood. */
export const unclaimQueue = internalMutation({
  args: { id: v.id("telegramFollows"), count: v.boolean() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return null;
    await failed(ctx, row, { toldKeys: undefined }, a.count);
    return null;
  },
});

const employerFollow = v.object({
  id: v.id("telegramFollows"),
  chatId: v.string(),
  employer: v.string(),
  employerName: v.string(),
  told: v.array(v.string()),
  /** The Eastern day it was made: an older move is never news. */
  followingFrom: v.string(),
});

/** One page of the open employer follows; the sweep walks every page. */
export const employerFollows = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ rows: v.array(employerFollow), cursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, a) => {
    const page = await ctx.db
      .query("telegramFollows")
      .withIndex("by_kind_closed", (q) => q.eq("kind", "employer").eq("closedAt", undefined))
      .paginate({ numItems: 2000, cursor: a.cursor });
    return {
      rows: page.page.flatMap((r) =>
        r.employer
          ? [{ id: r._id, chatId: r.chatId, employer: r.employer, employerName: r.employerName ?? r.employer, told: r.toldKeys ?? [], followingFrom: easternDay(r.createdAt) }]
          : [],
      ),
      cursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

/** The moves already in the census when the chat followed the employer: told, silently. */
export const seedEmployerFollow = internalMutation({
  args: { id: v.id("telegramFollows"), keys: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (row && row.kind === "employer") await ctx.db.patch(a.id, { toldKeys: keepMoves([...(row.toldKeys ?? []), ...a.keys]) });
    return null;
  },
});

/** Claim an employer's moves for one message and charge the day's sends; empty when told, closed, or the day's spent. */
export const claimEmployer = internalMutation({
  args: { id: v.id("telegramFollows"), keys: v.array(v.string()) },
  returns: v.object({ keys: v.array(v.string()), spent: v.boolean() }),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined || row.kind !== "employer") return { keys: [], spent: false };
    const told = row.toldKeys ?? [];
    const fresh = a.keys.filter((k, i) => !told.includes(k) && a.keys.indexOf(k) === i);
    if (fresh.length === 0) return { keys: [], spent: false };
    if (!(await chargeSend(ctx))) return { keys: [], spent: true };
    await ctx.db.patch(a.id, { toldKeys: keepMoves([...told, ...fresh]), lastCheckedAt: Date.now() });
    return { keys: fresh, spent: false };
  },
});

/**
 * A message went: the failure count resets, and a case DOL decided ends with it. `match` names a message about the next
 * filing, which isn't the followed case moving: it neither dates the follow's newest status nor holds one back.
 */
export const delivered = internalMutation({
  args: { id: v.id("telegramFollows"), close: v.boolean(), match: v.optional(v.literal(true)) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return null;
    const now = Date.now();
    await ctx.db.patch(a.id, { failures: 0, lastCheckedAt: now, ...(a.match ? {} : { lastToldAt: now }) });
    if (a.close) await closeFollow(ctx, row);
    return null;
  },
});
