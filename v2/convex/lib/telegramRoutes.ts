/**
 * The Telegram alerts' HTTP routes (convex/telegramAlerts.ts), added to the router in convex/http.ts.
 *
 * - The forms' links: POST /case-alert/telegram, /uscis-alert/telegram, /block-alert/telegram,
 *   /bulletin-alert/telegram, /queue-alert/telegram and /employer-alert/telegram (whose employer's name is looked up
 *   here from the slug, as the email follow's is), under the alert paths so nginx's forms relay, next.config's rewrite and the defense's
 *   SECTION_NEVER already cover them. Each makes a random one-time code here (an action has real randomness; a
 *   mutation doesn't), hands its hash and what to follow to `startLink`, and answers with the t.me link. 404 while
 *   TELEGRAM_ON is off, before anything is read.
 * - The bot's webhook: POST /telegram/webhook, which Telegram calls on the deployment's own .convex.site host (set by
 *   convex/telegramSetup.ts), never through the site. It refuses any request without the secret header, compared in
 *   constant time; then reads a private chat's message as one of the commands in convex/lib/telegramCommands.ts
 *   (`/start <code>`, a follow command such as `/case <number>`, `/today ...`, `/daily ...`, a lookup such as
 *   `/office <place>` (convex/telegramLookup.ts), `/list ...`, `/help`,
 *   `/stop` alone or with what to stop, and an account's `/link <code>` (or `/start link_<code>`), `/mine`, `/unlink`:
 *   convex/telegramAccount.ts), the help for any other command, a question about which cases USCIS is approving (convex/lib/telegramApprovals.ts), or text naming something to follow; and a tap on a decision's rating
 *   button (a callback_query, `rateTap`), answered without a message. A group's message, or anything not text, gets
 *   nothing, and every update answers 200 so Telegram doesn't send it again. The bot's reply goes out through the one
 *   sender, scheduled.
 */
import type { HttpRouter } from "convex/server";
import { bulletinDatesLine, latestFinalAction } from "./bulletinChart";
import { newestChartSentence } from "./bulletinChartWords";
import { readFinalActionJson } from "./road/finalActionRead";
import { readUscisCharts } from "./uscisChartNotice";

import { internal } from "../_generated/api";
import { httpAction } from "../_generated/server";
import { checkTarget, monthAsked } from "../telegramAlerts";
import { telegramMonthOpen } from "./monthAlerts";
import { employerNameFor } from "../employerAlerts";
import { recordError } from "./errorRecording";
import { callerIp } from "./callerIp";
import { ipHash } from "./ipHash";
import { botUsername, telegramToken, webhookSecret } from "./telegramDelivery";
import { approvalQuestion } from "./telegramApprovals";
import type { BotCommandName } from "./telegramCommands";
import type { TelegramKind } from "./telegramKinds";
import type { LookupKind } from "./telegramLookup";
import { readRatingData, type RatedKind } from "./telegramWords";
import { ACCOUNT_CODE_SCOPE, ACCOUNT_START_PREFIX, readAccountCode } from "./telegramAccount";
import { SITE_URL } from "./links";
import { easternDay } from "./time";
import { sharedSecretOk } from "../watchedCases";
import { TELEGRAM_ON } from "../../src/lib/alertChannels";

/** The largest update this site reads: a text message is a few hundred bytes. */
const WEBHOOK_BODY_MAX = 64 * 1024;

/** Each form's route, the fields it reads, and each field's longest accepted length. */
const LINK_ROUTES: { path: string; kind: TelegramKind; fields: Record<string, number> }[] = [
  { path: "/case-alert/telegram", kind: "case", fields: { caseNumber: 24 } },
  { path: "/uscis-alert/telegram", kind: "receipt", fields: { receipt: 40 } },
  { path: "/block-alert/telegram", kind: "block", fields: { block: 16, form: 16 } },
  { path: "/bulletin-alert/telegram", kind: "bulletin", fields: { category: 8, country: 16 } },
  { path: "/queue-alert/telegram", kind: "queue", fields: { queue: 16, filingMonth: 7 } },
  // The employer's slug only: its name comes from our records below, never from the form.
  { path: "/employer-alert/telegram", kind: "employer", fields: { employer: 120 } },
];

const NOT_READY = "Telegram alerts aren't ready right now. Email alerts work today.";

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 32 characters of base64url from 24 random bytes: Telegram's start parameter allows A-Z, a-z, 0-9, _ and -. */
function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

type Ask =
  | { act: "start"; code: string }
  | { act: "stop" }
  /** /stop and the words naming one follow. */
  | { act: "unfollow"; text: string }
  | { act: "list"; text: string }
  | { act: "daily"; text: string }
  /** A place's figures at once (convex/telegramLookup.ts), with the words naming it. */
  | { act: "lookup"; kind: LookupKind; text: string }
  | { act: "help" }
  /** What someone's USCIS account shows, pasted or sent as a file: answered with the reader's page, its words never carried. */
  | { act: "accountAnswer" }
  /** A code from Settings to link the chat to an account (convex/telegramAccount.ts); empty when none was given. */
  | { act: "account"; code: string }
  | { act: "unlink" }
  | { act: "mine"; follow: boolean }
  /** Text to follow; from a follow command, the kind it must be. */
  | { act: "follow"; text: string; kind?: TelegramKind }
  /** A tap on a decision's rating button, with the message's page buttons as Telegram handed them back. */
  | { act: "rate"; callbackId: string; messageId: number; score: number; kind: RatedKind; links: { text: string; url: string }[] };
export type ChatAsk = Ask & { chatId: string };

/** A message's page buttons, from the keyboard Telegram hands back with a tap: our own pages only, a few at most. */
function pageButtons(markup: unknown): { text: string; url: string }[] {
  const rows = typeof markup === "object" && markup !== null ? (markup as { inline_keyboard?: unknown }).inline_keyboard : undefined;
  if (!Array.isArray(rows)) return [];
  const out: { text: string; url: string }[] = [];
  for (const row of rows.slice(0, 8)) {
    if (!Array.isArray(row)) continue;
    for (const b of row.slice(0, 8)) {
      const { text, url } = (typeof b === "object" && b !== null ? b : {}) as { text?: unknown; url?: unknown };
      if (typeof text === "string" && typeof url === "string" && text.length <= 64 && url.length <= 500 && url.startsWith(`${SITE_URL}/`)) {
        out.push({ text, url });
      }
    }
  }
  return out.slice(0, 4);
}

/** A tap on a rating button in a private chat, or null for any other tap. */
function readTap(tap: unknown): ChatAsk | null {
  if (typeof tap !== "object" || tap === null) return null;
  const { id, data, message } = tap as { id?: unknown; data?: unknown; message?: unknown };
  if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) return null;
  const rating = readRatingData(data);
  if (!rating || typeof message !== "object" || message === null) return null;
  const { message_id: messageId, chat, reply_markup: markup } = message as { message_id?: unknown; chat?: { id?: unknown; type?: unknown }; reply_markup?: unknown };
  if (!chat || chat.type !== "private" || typeof chat.id !== "number" || !Number.isSafeInteger(chat.id)) return null;
  if (typeof messageId !== "number" || !Number.isSafeInteger(messageId) || messageId <= 0) return null;
  return { chatId: String(chat.id), act: "rate", callbackId: id, messageId, ...rating, links: pageButtons(markup) };
}

/**
 * Each command the bot answers (convex/lib/telegramCommands.ts, the one list), read from the words after it. Null
 * sends the help: a /start without a code, or words after a command that takes none.
 */
const COMMAND_READS: Record<BotCommandName, (rest: string) => Ask | null> = {
  case: (rest) => ({ act: "follow", kind: "case", text: rest }),
  uscis: (rest) => ({ act: "follow", kind: "receipt", text: rest }),
  block: (rest) => ({ act: "follow", kind: "block", text: rest }),
  bulletin: (rest) => ({ act: "follow", kind: "bulletin", text: rest }),
  queue: (rest) => ({ act: "follow", kind: "queue", text: rest }),
  month: (rest) => ({ act: "follow", kind: "month", text: rest }),
  employer: (rest) => ({ act: "follow", kind: "employer", text: rest }),
  // /today is /daily now (convex/lib/telegramDailyParts.ts): the day's figures at once, nothing changed.
  today: (rest) => ({ act: "daily", text: rest ? `now ${rest}` : "now" }),
  // /daily, with the words that change it after: "off", "+lca", "only uscis perm", "now".
  daily: (rest) => ({ act: "daily", text: rest }),
  // A place's figures at once: a USCIS office, NVC, a consulate (convex/lib/telegramLookup.ts).
  office: (rest) => ({ act: "lookup", kind: "office", text: rest }),
  nvc: (rest) => ({ act: "lookup", kind: "nvc", text: rest }),
  consulate: (rest) => ({ act: "lookup", kind: "consulate", text: rest }),
  // A job's four wage levels in a place, and a form's premium clock.
  wages: (rest) => ({ act: "lookup", kind: "wages", text: rest }),
  premium: (rest) => ({ act: "lookup", kind: "premium", text: rest }),
  // The H-1B six-year limit, from the dates the chat sends.
  h1b: (rest) => ({ act: "lookup", kind: "h1b", text: rest }),
  // A month of one of the enforcement lists, or a year of the courts.
  records: (rest) => ({ act: "lookup", kind: "records", text: rest }),
  // How many of a form's cases USCIS approved, and the months they were filed.
  approvals: (rest) => ({ act: "lookup", kind: "approvals", text: rest }),
  // An immigration court's cases waiting, its median wait and its asylum decisions.
  court: (rest) => ({ act: "lookup", kind: "court", text: rest }),
  tps: (rest) => ({ act: "lookup", kind: "tps", text: rest }),
  refusals: (rest) => ({ act: "lookup", kind: "refusals", text: rest }),
  // /list, with words that narrow or sort it: "receipts approved", "newest" (convex/lib/telegramList.ts).
  list: (rest) => ({ act: "list", text: rest }),
  help: () => ({ act: "help" }),
  // /stop alone stops everything; with words, the one follow they name. "all" or "everything" is everything.
  stop: (rest) => (!rest || /^(?:all|everything)$/i.test(rest) ? { act: "stop" } : { act: "unfollow", text: rest }),
  // A follow's code from a form's link, or an account's code from Settings (`link_` and the code).
  start: (rest) =>
    /^[A-Za-z0-9_-]{32}$/.test(rest)
      ? { act: "start", code: rest }
      : rest.startsWith(ACCOUNT_START_PREFIX)
        ? { act: "account", code: rest.slice(ACCOUNT_START_PREFIX.length) }
        : null,
  link: (rest) => ({ act: "account", code: rest }),
  unlink: (rest) => (rest ? null : { act: "unlink" }),
  mine: (rest) => (!rest ? { act: "mine", follow: false } : /^follow$/i.test(rest) ? { act: "mine", follow: true } : null),
};
const READS = new Map<string, (rest: string) => Ask | null>(Object.entries(COMMAND_READS));

/** Every command the reader answers, for the test that holds it to the menu. */
export const ANSWERED_COMMANDS: readonly string[] = [...READS.keys()];

/** A command, an optional @bot name, and the words after it on the same line. */
// eslint-disable-next-line security/detect-unsafe-regex -- safe-regex counts the optional @bot name as nesting; it starts at a required '@' its class leaves out, and the text is capped at 200 before it runs, so the match is linear
const COMMAND_RE = /^\/(\w+)(?:@\w+)?(?:\s+([^\n]*))?$/;

/** The words only a USCIS account's own answers hold: their keys, or a list of updates with codes and days. */
const ACCOUNT_ANSWER = /"(?:receiptNumber|receipt_number|receipt_details|eventCode|formType|display_text|milestone)"/;
const ACCOUNT_FILE = /\.(?:json|txt|html?)$/i;

/** Whether a message is a USCIS account's answer, pasted (Telegram cuts one at 4,096 characters) or sent as its file. */
function isAccountAnswer(message: { text?: unknown; document?: unknown }): boolean {
  if (typeof message.text === "string") return ACCOUNT_ANSWER.test(message.text);
  const name = (message.document as { file_name?: unknown } | null | undefined)?.file_name;
  return typeof name === "string" && ACCOUNT_FILE.test(name);
}

/**
 * What a private chat's message, or its tap on a rating button, asks for. A group's message or tap, a non-text
 * update, any other tap or an empty text is null.
 */
export function readUpdate(update: unknown): ChatAsk | null {
  if (typeof update !== "object" || update === null) return null;
  const tap = (update as { callback_query?: unknown }).callback_query;
  if (tap !== undefined) return readTap(tap);
  const message = (update as { message?: unknown }).message;
  if (typeof message !== "object" || message === null) return null;
  const { chat, text } = message as { chat?: { id?: unknown; type?: unknown }; text?: unknown };
  if (!chat || chat.type !== "private" || typeof chat.id !== "number" || !Number.isSafeInteger(chat.id)) return null;
  const chatId = String(chat.id);
  if (isAccountAnswer(message)) return { chatId, act: "accountAnswer" };
  if (typeof text !== "string" || text.length > 200) return null;
  const trimmed = text.trim();
  if (trimmed.startsWith("/")) {
    // A command from the list, read by its own entry. One the bot doesn't answer, a bare /start, /help, or words a
    // command can't take: the help.
    const command = COMMAND_RE.exec(trimmed);
    const read = command ? READS.get(command[1]!.toLowerCase()) : undefined;
    const asked = command && read ? read((command[2] ?? "").trim()) : null;
    return { chatId, ...(asked ?? HELP) };
  }
  if (!trimmed) return null;
  // Which cases USCIS is approving, asked in words: the figures themselves, charged like the command.
  if (approvalQuestion(trimmed, easternDay())) return { chatId, act: "lookup", kind: "approvals", text: trimmed };
  // A form and the month it was filed: that month's figures, while /month is open.
  const month = telegramMonthOpen() ? monthAsked(trimmed) : null;
  if (month) return { chatId, act: "lookup", kind: "month", text: `${month.form} ${month.month}` };
  return { chatId, act: "follow", text: trimmed };
}

const HELP: Ask = { act: "help" };

export function addTelegramRoutes(http: HttpRouter, corsHeaders: (origin: string | null) => Record<string, string>): void {
  for (const route of LINK_ROUTES) {
    http.route({
      path: route.path,
      method: "OPTIONS",
      handler: httpAction(async (_ctx, req) => new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) })),
    });

    http.route({
      path: route.path,
      method: "POST",
      handler: httpAction(async (ctx, req) => {
        const cors = corsHeaders(req.headers.get("Origin"));
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
        if (!TELEGRAM_ON) return json({ ok: false, message: "Telegram alerts aren't available yet. Email alerts work today." }, 404);
        let body: unknown;
        try {
          body = await req.json();
        } catch {
          return json({ ok: false, message: "Malformed request." }, 400);
        }
        if (typeof body !== "object" || body === null) return json({ ok: false, message: "Malformed request." }, 400);
        const given = body as Record<string, unknown>;
        const target: Record<string, string> = {};
        for (const [name, cap] of Object.entries(route.fields)) {
          const value = given[name];
          if (value === undefined || value === "") continue;
          if (typeof value !== "string" || value.length > cap) return json({ ok: false, message: "Malformed request." }, 400);
          target[name] = value;
        }
        // Shape here too, so a bad number answers before the bot is asked anything.
        const checked = checkTarget({ kind: route.kind, ...target });
        if (!checked.ok) return json({ ok: false, message: checked.message }, 400);
        if (route.kind === "employer") {
          // The employer's name, from our own records: an employer we don't hold is refused, and nothing the form
          // typed ever reaches a message.
          let name: string | null;
          try {
            name = await employerNameFor(target.employer ?? "");
          } catch (error) {
            await recordError(ctx, "webhook", "telegramRoutes.employerLookup", error);
            return json({ ok: false, message: "We can't check that employer right now. Please try again shortly.", throttled: true }, 503);
          }
          if (!name) return json({ ok: false, message: "We don't know that employer." }, 400);
          target.employerName = name.slice(0, 200);
        }

        const token = telegramToken();
        const bot = token ? await botUsername(token) : null;
        if (!bot) return json({ ok: false, message: NOT_READY }, 503);

        const code = newCode();
        const [codeHash, addr] = await Promise.all([sha256Hex(code), ipHash("telegram", callerIp(req))]);
        const result = await ctx.runMutation(internal.telegramAlerts.startLink, { kind: route.kind, ...target, codeHash, ipHash: addr });
        if (!result.ok) return json(result, result.throttled ? 429 : result.full ? 503 : 400);
        return json({ ...result, url: `https://t.me/${bot}?start=${code}` }, 200);
      }),
    });
  }

  http.route({
    path: "/telegram/webhook",
    method: "POST",
    handler: httpAction(async (ctx, req) => {
      const token = telegramToken();
      if (!token) return new Response(null, { status: 404 });
      const verdict = await sharedSecretOk(req.headers.get("X-Telegram-Bot-Api-Secret-Token"), await webhookSecret(token));
      if (verdict !== "ok") return new Response(null, { status: 401 });
      const length = Number(req.headers.get("Content-Length") ?? "0");
      if (length > WEBHOOK_BODY_MAX) return new Response(null, { status: 413 });
      const raw = await req.text();
      if (raw.length > WEBHOOK_BODY_MAX) return new Response(null, { status: 413 });
      let update: unknown;
      try {
        update = JSON.parse(raw);
      } catch {
        return new Response(null, { status: 200 });
      }
      const asked = readUpdate(update);
      if (!asked) return new Response(null, { status: 200 });
      const chatHash = await ipHash("telegram-chat", asked.chatId);
      const chat = { chatId: asked.chatId, chatHash };
      if (asked.act === "rate") {
        // Kept or refused by the mutation, then answered: nothing at all past the chat's hourly share of taps.
        const rated = await ctx.runMutation(internal.telegramAlerts.rateTap, { ...chat, messageId: asked.messageId, score: asked.score, kind: asked.kind });
        if (rated.answer !== null) {
          await ctx.scheduler.runAfter(0, internal.telegramSend.answerTap, {
            callbackId: asked.callbackId,
            chatId: asked.chatId,
            messageId: asked.messageId,
            text: rated.answer,
            score: rated.score,
            links: asked.links,
            strip: rated.strip,
          });
        }
        return new Response(null, { status: 200 });
      }
      let out: { reply: string | null };
      switch (asked.act) {
        case "start":
          out = await ctx.runMutation(internal.telegramAlerts.linkChat, { codeHash: await sha256Hex(asked.code), ...chat });
          break;
        case "stop":
          out = await ctx.runMutation(internal.telegramAlerts.stopChat, chat);
          break;
        case "unfollow":
          out = await ctx.runMutation(internal.telegramAlerts.unfollowChat, { ...chat, text: asked.text });
          break;
        case "list":
          out = await ctx.runMutation(internal.telegramAlerts.listChat, { ...chat, text: asked.text });
          break;
        case "account": {
          // Only a code's keyed hash reaches the database; words that aren't a code get how to link.
          const code = readAccountCode(asked.code);
          out = await ctx.runMutation(internal.telegramAccount.linkFromChat, { ...chat, codeHash: code ? await ipHash(ACCOUNT_CODE_SCOPE, code) : null });
          break;
        }
        case "unlink":
          out = await ctx.runMutation(internal.telegramAccount.unlinkFromChat, chat);
          break;
        case "mine":
          const finalAction = (await readFinalActionJson()) ?? undefined;
          out = await ctx.runMutation(internal.telegramAccount.mineFromChat, { ...chat, follow: asked.follow, finalAction });
          break;
        case "daily":
          out = await ctx.runMutation(internal.telegramAlerts.dailyChat, { ...chat, text: asked.text });
          break;
        case "lookup":
          out = await ctx.runMutation(internal.telegramLookup.lookupChat, { ...chat, kind: asked.kind, text: asked.text });
          break;
        case "help":
          out = await ctx.runMutation(internal.telegramAlerts.helpChat, chat);
          break;
        case "accountAnswer":
          out = await ctx.runMutation(internal.telegramAlerts.accountAnswerChat, chat);
          break;
        case "follow":
          out = await ctx.runMutation(internal.telegramAlerts.followText, { ...chat, text: asked.text, ...(asked.kind ? { kind: asked.kind } : {}) }).then(async (f) => {
            // A visa bulletin line just followed also gets its two dates now, and which chart USCIS takes filings by.
            // Read only after the follow passed its limits; a part that can't be read is left out of the reply.
            if (!f.reply || !f.bulletinLine) return { reply: f.reply };
            const { category, country } = f.bulletinLine;
            const [bulletin, charts] = await Promise.all([latestFinalAction().catch(() => null), readUscisCharts()]);
            const parts = [bulletinDatesLine(bulletin, category, country), newestChartSentence(charts, category)];
            return { reply: [f.reply, ...parts.filter((p) => p !== null)].join("\n\n") };
          });
          break;
      }
      if (out.reply) await ctx.scheduler.runAfter(0, internal.telegramSend.reply, { chatId: asked.chatId, text: out.reply });
      return new Response(null, { status: 200 });
    }),
  });
}
