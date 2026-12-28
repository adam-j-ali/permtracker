import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, type ActionCtx } from "./_generated/server";
import { dueKeys } from "./blockAlerts";
import { TELEGRAM_SEND_CAP } from "./lib/alertBudgets";
import { countRun } from "./channelSends";
import { notePass } from "./newsPasses";
import { recordError } from "./lib/errorRecording";
import { createLogger } from "./lib/logging";
import { uscisChartSentence, type UscisChartMonth } from "./lib/bulletinChartWords";
import { readUscisCharts } from "./lib/uscisChartNotice";
import { latestFinalAction } from "./lib/bulletinChart";
import { placeholders, query, type Statement } from "./lib/publicMirror";
import { callTelegram, sendTelegram, telegramToken, tokenReady, type TelegramHtml, type TelegramOutcome } from "./lib/telegramDelivery";
import {
  blockMessage,
  bulletinMessage,
  caseMessage,
  employerMessage,
  matchMessage,
  monthMessage,
  queueMessage,
  receiptMessage,
  REVIEW_BUTTON,
  type CaseRecord,
  type TelegramMessage,
} from "./lib/telegramWords";
import { EMPLOYER_CHANNELS_ON, MATCH_CHANNELS_ON, QUEUE_CHANNELS_ON, TELEGRAM_ON, TELEGRAM_RATINGS_ON } from "../src/lib/alertChannels";
import { canonicalStatus } from "../src/lib/caseStatusVocabulary";
import { CASE_LIFETIME, caseWatchStep, decisionEnds, heldByCooldown } from "./lib/caseWatchRules";
import { isProgramApproval, programOf, statusTableFor, type FlagProgram } from "../src/lib/flagCaseNumber";
import { filingDayOnRecord } from "./lib/alertNextSteps";
import { dayRecordMoved } from "./lib/caseDecisionDay";
import { ratingsOn } from "./alertRatings";
import { reviewUrlWithRating } from "../src/lib/constants/externalLinks";
import { MATCH_CAP, matchWindowOpen } from "./lib/pipelineMatch";
import { REQUESTS_PER_RUN, matchesToTell, wageRequests } from "./lib/pipelineMatchReads";
import { telegramMonthOpen } from "./lib/monthAlerts";
import { easternDay, easternHour } from "./lib/time";
import { SITE_URL } from "./lib/links";
import { longDate, weekdayName } from "./lib/months";
import { shareTimelineHref } from "./lib/timelineShareRoads";
import {
  DAILY_EVENING_HELP,
  DAILY_NOW_HELP,
  DAILY_NOW_RETRY_MINUTES,
  DAILY_NOW_RETRY_REPLY,
  DAILY_NOW_UNREAD_REPLY,
  EVENING_HOUR,
  DAILY_PART_TITLES,
  DAILY_PARTS,
  escapeHtml,
  partHtml,
  TELEGRAM_DAILY_ON,
  type DailyPart,
  type DailyPartWords,
} from "./lib/telegramDailyParts";
import { employerUrl, freshMoves, groupMoveRows, readDoc, unheard } from "./employerAlerts";
import { queueValidator } from "./queuePushAlerts";
import { lookupKind } from "./telegramLookup";
import { LOOKUP_UNREAD_REPLY, lookupMessage, readLookupAnswer, type LookupAnswer, type LookupKind } from "./lib/telegramLookup";

/**
 * Every Telegram send (convex/telegramAlerts.ts holds the tables and the design), through the one sender
 * (`sendTelegram` in convex/lib/telegramDelivery.ts):
 *
 * - `reply`: the bot's answer in a chat (a link made, a stop), already charged by the mutation that decided it.
 * - `sendForReceipts`: scheduled by the USCIS checker's results (convex/uscisAlerts.ts), at once.
 * - `sendForBlock`: scheduled by each sample load (convex/blockAlerts.ts).
 * - `sweepCases`: twice a day and after the 5-minute watched-case check finds a move, reading DOL's status tables as
 *   the browser-push sweep does.
 * - `sweepBulletin`: scheduled by the bulletin email sweep, every hour.
 * - `sweepMatches`: once a day after the match email's run, a PERM case that may follow an issued wage request a chat
 *   follows, by the email's rules; it ends such a follow once the wage determination expires.
 * - `sendForQueue`: scheduled wherever the queue email's run is (`scheduleQueueChannels` in convex/queueAlerts.ts),
 *   one message when DOL's queue reaches the month a chat follows, then the follow ends.
 * - `sendForMonth`: scheduled by each USCIS sample load (`recordReached` in convex/monthAlerts.ts), one message when
 *   the sample shows USCIS has reached the form and month a chat follows, then the follow ends.
 * - `sweepEmployers`: a few minutes after the employer email's twice-daily sweep, the employer-wide moves a chat
 *   following an employer hasn't been told.
 * - `sweepDaily`: each evening, the day's figures to every chat that asked with /daily, the parts it chose
 *   (convex/telegramDaily.ts), worded by the site (/api/telegram-daily).
 * - `sendDailyNow`: the same figures at once to one chat that sent /today (or /daily now), charged by `dailyChat`
 *   against the chat's hourly share and its own day's pool, changing nothing the evening message keeps.
 * - `sendLookup`: a place's figures at once to one chat that sent a lookup (LOOKUP_KINDS), worded by the site
 *   (/api/telegram-lookup), charged by `lookupChat` (convex/telegramLookup.ts) against the chat's hourly share and
 *   the lookups' own day's pool.
 *
 * Every message is claimed and charged against the day's sends before it goes (`claimStatus`, `claimBlock`,
 * `claimBulletin`, `claimMatch`), and the claim is put back if the send fails, so overlapping runs send once and a failure is tried
 * at the next check. A chat Telegram refuses for good (the person blocked the bot) has every follow closed. One chat
 * gets at most one message a second, Telegram's own limit; a flood refusal (429) ends the run.
 */

const log = createLogger("TelegramSend");

/** A little over Telegram's one message a second to one chat. */
const CHAT_GAP_MS = 1_100;
const MAX_PAGES = 20;

const counts = v.object({ sent: v.number(), closed: v.number(), failed: v.number() });
type Counts = { sent: number; closed: number; failed: number };
const sweepCounts = v.object({ checked: v.number(), seeded: v.number(), sent: v.number(), closed: v.number(), failed: v.number() });
type SweepCounts = Counts & { checked: number; seeded: number };

/** One run's sender: spaces one chat's messages, sorts each answer, and stops the run at Telegram's flood limit. */
class Run {
  private last = new Map<string, number>();
  flooded = false;
  constructor(
    private ctx: ActionCtx,
    private token: string,
    private where: string,
  ) {}

  async send(chatId: string, message: TelegramMessage | TelegramHtml | string): Promise<TelegramOutcome> {
    const before = this.last.get(chatId);
    const wait = before === undefined ? 0 : CHAT_GAP_MS - (Date.now() - before);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    const outcome = await sendTelegram(this.token, chatId, message);
    this.last.set(chatId, Date.now());
    if (outcome.outcome === "gone") await this.ctx.runMutation(internal.telegramAlerts.closeChat, { chatId });
    if (outcome.outcome === "failed") {
      if (outcome.retryAfter !== undefined) this.flooded = true;
      await recordError(this.ctx, "action", this.where, outcome.error).catch(() => undefined);
    }
    return outcome;
  }
}

/**
 * A tap on a decision's rating button, answered as `rateTap` (convex/telegramAlerts.ts) decided: Telegram's answer to
 * the tap, so the button stops its spin, and, once the message has its rating, the rating buttons taken off it. Its
 * other buttons stay, the review form's with the stars picked from 3 up, as the email's rating leads there. Neither
 * call is a message, so no send pool is spent; the chat's hourly share of taps bounds them.
 */
export const answerTap = internalAction({
  args: {
    callbackId: v.string(),
    chatId: v.string(),
    messageId: v.number(),
    text: v.string(),
    /** The message's rating, kept now or before; 0 when it has none. */
    score: v.number(),
    /** The message's page buttons, as Telegram handed them back with the tap. */
    links: v.array(v.object({ text: v.string(), url: v.string() })),
    strip: v.boolean(),
  },
  returns: v.null(),
  handler: async (_ctx, a) => {
    const token = telegramToken();
    if (!token) return null;
    await callTelegram(token, "answerCallbackQuery", { callback_query_id: a.callbackId, text: a.text });
    if (!a.strip) return null;
    const rows = a.links.map((l) => [l.text === REVIEW_BUTTON && a.score >= 3 ? { text: l.text, url: reviewUrlWithRating(a.score, "telegram") } : l]);
    const edit = await callTelegram(token, "editMessageReplyMarkup", { chat_id: Number(a.chatId), message_id: a.messageId, reply_markup: { inline_keyboard: rows } });
    if (!edit.ok) log.warn("a rated message kept its rating buttons", { status: edit.status });
    return null;
  },
});

/** True for a failure that counts toward closing a follow: a flood refusal isn't the chat's fault. */
const counts5 = (o: TelegramOutcome) => !(o.outcome === "failed" && o.retryAfter !== undefined);

/** The bot's reply in a chat. Charged already; a refusal for good closes the chat's follows. */
export const reply = internalAction({
  args: { chatId: v.string(), text: v.string() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const token = telegramToken();
    if (!token) return null;
    await new Run(ctx, token, "telegramSend.reply").send(a.chatId, a.text);
    return null;
  },
});

/** Each receipt whose status moved since a chat following it was last told. */
export const sendForReceipts = internalAction({
  args: { receipts: v.array(v.string()) },
  returns: counts,
  handler: async (ctx, a): Promise<Counts> => {
    const out = { sent: 0, closed: 0, failed: 0 };
    if (!TELEGRAM_ON || a.receipts.length === 0) return out;
    const all = await ctx.runQuery(internal.telegramAlerts.receiptFollows, { receipts: a.receipts });
    if (!all.some((r) => r.rows.length > 0)) return out;
    const token = await tokenReady(ctx, "telegramSend.sendForReceipts");
    if (!token) return out;
    const run = new Run(ctx, token, "telegramSend.sendForReceipts.delivery");
    const rate = TELEGRAM_RATINGS_ON && ratingsOn();
    for (const { receipt, status, form, group, rows } of all) {
      if (status === null) continue;
      for (const row of rows) {
        if (row.lastSeenStatus === undefined || row.lastSeenStatus === status) continue;
        if (out.sent >= TELEGRAM_SEND_CAP || run.flooded) {
          log.error("receipt Telegram send stopped early; the rest wait for the next check", out);
          await countRun(ctx, "telegram", { ...out, held: 1 });
          return out;
        }
        const claim = await ctx.runMutation(internal.telegramAlerts.claimStatus, { id: row.id, status });
        if (claim.spent) {
          log.error("the day's Telegram messages are spent; receipts wait for the next check", out);
          await countRun(ctx, "telegram", { ...out, held: 1 });
          return out;
        }
        if (claim.previous === null) continue;
        const outcome = await run.send(row.chatId, receiptMessage({ receipt, form, from: claim.previous, to: status, group, rate }));
        if (outcome.outcome === "sent") {
          out.sent++;
          await ctx.runMutation(internal.telegramAlerts.delivered, { id: row.id, close: false }).catch(() => undefined);
        } else if (outcome.outcome === "gone") {
          out.closed++;
        } else {
          out.failed++;
          await ctx.runMutation(internal.telegramAlerts.unclaimStatus, { id: row.id, claimed: status, previous: claim.previous, count: counts5(outcome) });
        }
      }
    }
    log.info("receipt Telegram send", out);
    await countRun(ctx, "telegram", out);
    return out;
  },
});

/** Each chat following a block: the news it has earned and not been told, in one message. */
export const sendForBlock = internalAction({
  args: { block: v.string(), monday: v.optional(v.string()) },
  returns: counts,
  handler: async (ctx, a): Promise<Counts> => {
    const out = { sent: 0, closed: 0, failed: 0 };
    if (!TELEGRAM_ON) return out;
    const { snap, rows } = await ctx.runQuery(internal.telegramAlerts.blockFollows, { block: a.block });
    const owed = (snap ? rows : []).map((r) => ({ ...r, keys: snap ? dueKeys(snap, r.form, r.told, a.monday ?? null) : [] })).filter((r) => r.keys.length > 0);
    if (!snap || owed.length === 0) {
      await notePass(ctx, "telegram");
      return out;
    }
    const token = await tokenReady(ctx, "telegramSend.sendForBlock");
    if (!token) return out;
    const run = new Run(ctx, token, "telegramSend.sendForBlock.delivery");
    let held = 0;
    for (const row of owed) {
      if (out.sent >= TELEGRAM_SEND_CAP || run.flooded) {
        log.error("block Telegram send stopped early; the rest wait for the next load", out);
        held = 1;
        break;
      }
      const claim = await ctx.runMutation(internal.telegramAlerts.claimBlock, { id: row.id, keys: row.keys });
      if (claim.spent) {
        log.error("the day's Telegram messages are spent; block news waits for the next load", out);
        held = 1;
        break;
      }
      if (claim.keys.length === 0) continue;
      const outcome = await run.send(row.chatId, blockMessage({ block: a.block, form: row.form, keys: claim.keys, snap }));
      if (outcome.outcome === "sent") {
        out.sent++;
        await ctx.runMutation(internal.telegramAlerts.delivered, { id: row.id, close: false }).catch(() => undefined);
      } else if (outcome.outcome === "gone") {
        out.closed++;
      } else {
        out.failed++;
        await ctx.runMutation(internal.telegramAlerts.unclaimBlock, { id: row.id, keys: claim.keys, count: counts5(outcome) });
      }
    }
    log.info("block Telegram send", out);
    await countRun(ctx, "telegram", { ...out, held });
    await notePass(ctx, "telegram");
    return out;
  },
});

type SweepRow = { id: Id<"telegramFollows">; chatId: string; caseNumber?: string; decidedAt?: number; lastToldAt?: number; category?: string; country?: string; lastSeenStatus?: string; lastSeenBulletin?: string; lastSeenCutoff?: string };

async function readAll(ctx: ActionCtx, kind: "case" | "bulletin"): Promise<SweepRow[]> {
  const rows: SweepRow[] = [];
  let cursor: string | null = null;
  for (let pages = 0; pages < MAX_PAGES; pages++) {
    const page: { rows: SweepRow[]; cursor: string; isDone: boolean } = await ctx.runQuery(internal.telegramAlerts.openFollows, { kind, cursor });
    rows.push(...page.rows);
    if (page.isDone) break;
    cursor = page.cursor;
    if (pages === MAX_PAGES - 1) log.error("Telegram sweep read its page limit; the rest wait for the next run", { kind, read: rows.length });
  }
  return rows;
}

/** Every chat's case read against DOL's status tables: a first status taken silently, a move told, a decision the end. */
export const sweepCases = internalAction({
  args: {},
  returns: sweepCounts,
  handler: async (ctx): Promise<SweepCounts> => {
    const out = { checked: 0, seeded: 0, sent: 0, closed: 0, failed: 0 };
    if (!TELEGRAM_ON) return out;
    const rows = await readAll(ctx, "case");
    out.checked = rows.length;
    if (rows.length === 0) return out;

    const byProgram = new Map<FlagProgram, Set<string>>();
    for (const r of rows) {
      if (!r.caseNumber) continue;
      const p = programOf(r.caseNumber);
      const set = byProgram.get(p) ?? new Set<string>();
      set.add(r.caseNumber);
      byProgram.set(p, set);
    }
    const statements: Statement[] = [];
    for (const [program, numbers] of byProgram) {
      const list = [...numbers];
      const marks = placeholders(list.length);
      // The record's filing day, employer and job beside the status: the email's own inputs to a decision's next steps.
      if (marks) {
        statements.push({
          sql: `SELECT case_number, current_status, is_final, filing_date, submitted_date, employer_name, job_title FROM ${statusTableFor(program)} WHERE case_number IN (${marks})`,
          args: list,
        });
      }
    }
    if (statements.length === 0) return out;
    const now = new Map<string, { status: string; isFinal: boolean; record: CaseRecord }>();
    const text = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);
    for (const row of (await query(statements)).flat()) {
      const n = row.case_number == null ? "" : String(row.case_number);
      const s = row.current_status == null ? "" : String(row.current_status);
      if (!n || !s) continue;
      const record = { priorityDate: filingDayOnRecord(text(row.submitted_date), text(row.filing_date)), employerName: text(row.employer_name), jobTitle: text(row.job_title) };
      now.set(n, { status: canonicalStatus(s), isFinal: Number(row.is_final) === 1, record });
    }
    const rate = TELEGRAM_RATINGS_ON && ratingsOn();

    let run: Run | null = null;
    let held = 0;
    /** Chats Telegram refused for good; `out.closed` also counts follows a decision ended, which the report doesn't. */
    let gone = 0;
    for (const r of rows) {
      const cur = r.caseNumber ? now.get(r.caseNumber) : undefined;
      if (!cur || !r.caseNumber) continue;
      // The same rule as the email alert and the browser notification (convex/lib/caseWatchRules.ts).
      const step = caseWatchStep(r, cur, Date.now(), CASE_LIFETIME.telegram);
      if (step === "seed") {
        // A year starts only on a channel that watches one (CASE_LIFETIME).
        await ctx.runMutation(internal.telegramAlerts.seedStatus, { id: r.id, status: cur.status, isFinal: cur.isFinal && CASE_LIFETIME.telegram === "year" });
        out.seeded++;
        continue;
      }
      // "match": an issued wage request, whose status messages are over; `sweepMatches` below has it.
      if (step === "same" || step === "match") continue;
      if (step === "lapse" || step === "decide" || step === "retire") {
        await ctx.runMutation(internal.telegramAlerts.caseStep, { id: r.id, step, status: cur.status, isFinal: cur.isFinal });
        if (step === "retire") out.closed++;
        continue;
      }
      if (heldByCooldown(r.lastToldAt, Date.now())) continue;
      if (!run) {
        const token = await tokenReady(ctx, "telegramSend.sweepCases");
        if (!token) return out;
        run = new Run(ctx, token, "telegramSend.sweepCases.delivery");
      }
      if (out.sent >= TELEGRAM_SEND_CAP || run.flooded) {
        held = 1;
        break;
      }
      const claim = await ctx.runMutation(internal.telegramAlerts.claimStatus, { id: r.id, status: cur.status });
      if (claim.spent) {
        log.error("the day's Telegram messages are spent; cases wait for the next sweep", out);
        held = 1;
        break;
      }
      if (claim.previous === null) continue;
      // A certification's I-140 window counts from the day DOL's record moved, as the email's does; unread, the step
      // still goes, with the rule and no computed day.
      const certified = programOf(r.caseNumber) === "perm" && cur.isFinal && isProgramApproval("perm", cur.status);
      const certifiedOn = certified ? await dayRecordMoved(r.caseNumber, cur.status).catch(() => null) : null;
      const outcome = await run.send(
        r.chatId,
        caseMessage({ caseNumber: r.caseNumber, from: claim.previous, to: cur.status, isFinal: cur.isFinal, record: { ...cur.record, certifiedOn }, rate }),
      );
      if (outcome.outcome === "sent") {
        out.sent++;
        // The claim already moved the follow to the new status, so a failed record leaves it there: never sent twice.
        // Telegram watches a case until DOL decides it (CASE_LIFETIME.telegram, the Privacy Policy's Telegram paragraph),
        // and an issued wage request on, for the PERM that may follow it.
        const ends = decisionEnds(CASE_LIFETIME.telegram, r.caseNumber, cur.status, cur.isFinal);
        await ctx.runMutation(internal.telegramAlerts.delivered, { id: r.id, close: ends }).catch(() => undefined);
        if (ends) out.closed++;
        else await ctx.runMutation(internal.telegramAlerts.caseStep, { id: r.id, step: "told", status: cur.status, isFinal: cur.isFinal }).catch(() => undefined);
      } else if (outcome.outcome === "gone") {
        out.closed++;
        gone++;
      } else {
        out.failed++;
        await ctx.runMutation(internal.telegramAlerts.unclaimStatus, { id: r.id, claimed: cur.status, previous: claim.previous, count: counts5(outcome) });
      }
    }
    log.info("case Telegram sweep", out);
    await countRun(ctx, "telegram", { sent: out.sent, failed: out.failed, closed: gone, held });
    return out;
  },
});

/** Every chat's bulletin line against the newest bulletin: told when the line moved, as the email is. */
export const sweepBulletin = internalAction({
  args: {},
  returns: sweepCounts,
  handler: async (ctx): Promise<SweepCounts> => {
    const out = { checked: 0, seeded: 0, sent: 0, closed: 0, failed: 0 };
    if (!TELEGRAM_ON) return out;
    const rows = await readAll(ctx, "bulletin");
    out.checked = rows.length;
    if (rows.length === 0) return out;
    const latest = await latestFinalAction();
    if (!latest) return out;
    const { month, finalAction } = latest;
    // USCIS's chart choice, asked once and only when a line has moved.
    let charts: UscisChartMonth[] | null | undefined;

    let run: Run | null = null;
    let held = 0;
    for (const r of rows) {
      if (!r.category || !r.country) continue;
      const cutoff = finalAction[r.category]?.[r.country];
      if (cutoff === undefined) continue; // the line isn't in this bulletin
      if (r.lastSeenBulletin === undefined || r.lastSeenCutoff === undefined) {
        await ctx.runMutation(internal.telegramAlerts.claimBulletin, { id: r.id, month, cutoff });
        out.seeded++;
        continue;
      }
      if (month <= r.lastSeenBulletin) continue;
      // The sender is ready before any claim, so a claimed move always has a way to go.
      if (!run) {
        const token = await tokenReady(ctx, "telegramSend.sweepBulletin");
        if (!token) return out;
        run = new Run(ctx, token, "telegramSend.sweepBulletin.delivery");
      }
      if (out.sent >= TELEGRAM_SEND_CAP || run.flooded) {
        held = 1;
        break;
      }
      // A line that held only moves its month on; a move is claimed and charged.
      const claim = await ctx.runMutation(internal.telegramAlerts.claimBulletin, { id: r.id, month, cutoff });
      if (claim.spent) {
        log.error("the day's Telegram messages are spent; bulletin lines wait for the next hour", out);
        held = 1;
        break;
      }
      if (!claim.send) continue;
      const from = r.lastSeenCutoff;
      if (charts === undefined) charts = await readUscisCharts();
      const accepted = uscisChartSentence(charts, month, r.category);
      const outcome = await run.send(r.chatId, bulletinMessage({ accepted, month, category: r.category, country: r.country, from, to: cutoff }));
      if (outcome.outcome === "sent") {
        out.sent++;
        await ctx.runMutation(internal.telegramAlerts.delivered, { id: r.id, close: false }).catch(() => undefined);
      } else if (outcome.outcome === "gone") {
        out.closed++;
      } else {
        out.failed++;
        await ctx.runMutation(internal.telegramAlerts.unclaimBulletin, { id: r.id, claimed: month, month: r.lastSeenBulletin, cutoff: from, count: counts5(outcome) });
      }
    }
    log.info("bulletin Telegram sweep", out);
    await countRun(ctx, "telegram", { ...out, held });
    return out;
  },
});

type MonthRow = { id: Id<"telegramFollows">; chatId: string; filingMonth: string };

/** The follows that hear once: each claimed and charged before its message goes, freed if it fails, closed once it's sent. */
async function sendOneTime(ctx: ActionCtx, name: string, rows: readonly MonthRow[], messageFor: (row: MonthRow) => TelegramMessage | null): Promise<Counts> {
  const out = { sent: 0, closed: 0, failed: 0 };
  const token = await tokenReady(ctx, name);
  if (!token) return out;
  const run = new Run(ctx, token, `${name}.delivery`);
  let held = 0;
  for (const row of rows) {
    const message = messageFor(row);
    if (!message) continue;
    if (out.sent >= TELEGRAM_SEND_CAP || run.flooded) {
      held = 1;
      break;
    }
    const claim = await ctx.runMutation(internal.telegramAlerts.claimQueue, { id: row.id });
    if (claim.spent) {
      log.error("the day's Telegram messages are spent; the rest wait for the next run", { name, ...out });
      held = 1;
      break;
    }
    if (!claim.send) continue;
    const outcome = await run.send(row.chatId, message);
    if (outcome.outcome === "sent") {
      out.sent++;
      // The one message went: the follow is done.
      await ctx.runMutation(internal.telegramAlerts.delivered, { id: row.id, close: true }).catch(() => undefined);
    } else if (outcome.outcome === "gone") {
      out.closed++;
    } else {
      out.failed++;
      await ctx.runMutation(internal.telegramAlerts.unclaimQueue, { id: row.id, count: counts5(outcome) });
    }
  }
  log.info("one-time Telegram send", { name, ...out });
  await countRun(ctx, "telegram", { ...out, held });
  return out;
}

/** Every chat whose month DOL's queue has now reached: its one message, then the follow ends, as the email is one email. */
export const sendForQueue = internalAction({
  args: {
    frontier: v.string(),
    asOf: v.string(),
    queue: queueValidator,
    source: v.optional(v.union(v.literal("dol"), v.literal("check"))),
  },
  returns: counts,
  handler: async (ctx, a): Promise<Counts> => {
    const out = { sent: 0, closed: 0, failed: 0 };
    if (!TELEGRAM_ON || !QUEUE_CHANNELS_ON) return out;
    const rows = await ctx.runQuery(internal.telegramAlerts.queueFollows, { queue: a.queue, frontier: a.frontier });
    if (rows.length === 0) return out;
    return await sendOneTime(ctx, "telegramSend.sendForQueue", rows, (row) =>
      queueMessage({ queue: a.queue, frontier: a.frontier, filingMonth: row.filingMonth, asOf: a.asOf, source: a.source ?? "dol" }),
    );
  },
});

/** Every chat whose form and filing month USCIS has now reached, by our sample: its one message, then the follow ends. */
export const sendForMonth = internalAction({
  args: { form: v.string() },
  returns: counts,
  handler: async (ctx, a): Promise<Counts> => {
    if (!TELEGRAM_ON || !telegramMonthOpen()) return { sent: 0, closed: 0, failed: 0 };
    const { reached, asOf, rows } = await ctx.runQuery(internal.telegramAlerts.monthFollows, { form: a.form });
    if (reached === null || rows.length === 0) return { sent: 0, closed: 0, failed: 0 };
    return await sendOneTime(ctx, "telegramSend.sendForMonth", rows, (row) => monthMessage({ form: a.form, filingMonth: row.filingMonth, reached, asOf }));
  },
});

type EmployerFollow = { id: Id<"telegramFollows">; chatId: string; employer: string; employerName: string; told: string[]; followingFrom: string };

/**
 * Every chat following an employer: the employer-wide moves it hasn't been told, in one message. A few minutes after
 * the email's twice-daily sweep, from the same census.
 */
export const sweepEmployers = internalAction({
  args: {},
  returns: counts,
  handler: async (ctx): Promise<Counts> => {
    const out = { sent: 0, closed: 0, failed: 0 };
    if (!TELEGRAM_ON || !EMPLOYER_CHANNELS_ON) return out;
    const rows: EmployerFollow[] = [];
    let cursor: string | null = null;
    for (let pages = 0; pages < MAX_PAGES; pages++) {
      const page: { rows: EmployerFollow[]; cursor: string; isDone: boolean } = await ctx.runQuery(internal.telegramAlerts.employerFollows, { cursor });
      rows.push(...page.rows);
      if (page.isDone) break;
      cursor = page.cursor;
    }
    if (rows.length === 0) return out;
    const doc = await readDoc().catch(async (error: unknown) => {
      await recordError(ctx, "action", "telegramSend.sweepEmployers.read", error);
      return null;
    });
    if (!doc) return out;
    const moves = freshMoves(doc, easternDay());
    const owed = rows.map((r) => ({ ...r, news: unheard(moves.get(r.employer), r.told, r.followingFrom) })).filter((r) => r.news.length > 0);
    if (owed.length === 0) return out;
    const token = await tokenReady(ctx, "telegramSend.sweepEmployers");
    if (!token) return out;
    const run = new Run(ctx, token, "telegramSend.sweepEmployers.delivery");
    let held = 0;
    for (const row of owed) {
      if (out.sent >= TELEGRAM_SEND_CAP || run.flooded) {
        held = 1;
        break;
      }
      const claim = await ctx.runMutation(internal.telegramAlerts.claimEmployer, { id: row.id, keys: row.news.map((m) => m.key) });
      if (claim.spent) {
        log.error("the day's Telegram messages are spent; employer moves wait for the next sweep", out);
        held = 1;
        break;
      }
      if (claim.keys.length === 0) continue;
      const news = row.news.filter((m) => claim.keys.includes(m.key));
      const outcome = await run.send(row.chatId, employerMessage({ employerName: row.employerName, url: employerUrl(row.employer), rows: groupMoveRows(news) }));
      if (outcome.outcome === "sent") {
        out.sent++;
        await ctx.runMutation(internal.telegramAlerts.delivered, { id: row.id, close: false }).catch(() => undefined);
      } else if (outcome.outcome === "gone") {
        out.closed++;
      } else {
        out.failed++;
        await ctx.runMutation(internal.telegramAlerts.unclaimBlock, { id: row.id, keys: claim.keys, count: counts5(outcome) });
      }
    }
    log.info("employer Telegram sweep", out);
    await countRun(ctx, "telegram", { ...out, held });
    return out;
  },
});

type MatchFollow = { id: Id<"telegramFollows">; chatId: string; caseNumber: string; toldPerms: string[]; statusOver: boolean };
const matchCounts = v.object({ looked: v.number(), sent: v.number(), ended: v.number(), closed: v.number(), failed: v.number() });
type MatchCounts = { looked: number; sent: number; ended: number; closed: number; failed: number };

/**
 * After DOL issues a PERM job's wage, the PERM case that may follow it, for each chat following that wage request: the
 * email's rules read the same way (convex/lib/pipelineMatchReads.ts), one message a PERM, each claimed and charged
 * before it goes. A follow whose wage determination has expired ends here (convex/lib/caseWatchRules.ts).
 */
export const sweepMatches = internalAction({
  args: {},
  returns: matchCounts,
  handler: async (ctx): Promise<MatchCounts> => {
    const out = { looked: 0, sent: 0, ended: 0, closed: 0, failed: 0 };
    if (!TELEGRAM_ON || !MATCH_CHANNELS_ON) return out;
    const rows: MatchFollow[] = [];
    let cursor: string | null = null;
    for (let pages = 0; pages < MAX_PAGES; pages++) {
      const page: { rows: MatchFollow[]; cursor: string; isDone: boolean } = await ctx.runQuery(internal.telegramAlerts.matchFollows, { cursor });
      rows.push(...page.rows);
      if (page.isDone) break;
      cursor = page.cursor;
    }
    const numbers = [...new Set(rows.map((r) => r.caseNumber))].slice(0, REQUESTS_PER_RUN);
    if (numbers.length === 0) return out;
    const requests = await wageRequests(numbers);
    const today = easternDay();

    let run: Run | null = null;
    let held = 0;
    chats: for (const r of rows) {
      const request = requests.get(r.caseNumber);
      if (!request) continue;
      out.looked++;
      if (!matchWindowOpen(request.since, today, r.caseNumber)) {
        // A job order DOL hasn't approved still has its status to tell.
        if (!r.statusOver) continue;
        await ctx.runMutation(internal.telegramAlerts.endMatch, { id: r.id });
        out.ended++;
        continue;
      }
      if (r.toldPerms.length >= MATCH_CAP) continue;
      const state = await ctx.runQuery(internal.telegramAlerts.matchState, { chatId: r.chatId });
      const send = await matchesToTell(request, { told: new Set(state.told), watched: new Set(state.watched), toldCount: r.toldPerms.length });
      if (send.length === 0) continue;
      if (!run) {
        const token = await tokenReady(ctx, "telegramSend.sweepMatches");
        if (!token) return out;
        run = new Run(ctx, token, "telegramSend.sweepMatches.delivery");
      }
      for (const candidate of send) {
        if (out.sent >= TELEGRAM_SEND_CAP || run.flooded) {
          held = 1;
          break chats;
        }
        const claim = await ctx.runMutation(internal.telegramAlerts.claimMatch, { id: r.id, perm: candidate.caseNumber });
        if (claim.spent) {
          log.error("the day's Telegram messages are spent; matches wait for tomorrow", out);
          held = 1;
          break chats;
        }
        if (!claim.claimed) continue;
        const outcome = await run.send(
          r.chatId,
          matchMessage({ ...request, pwdCaseNumber: r.caseNumber, candidate }),
        );
        if (outcome.outcome === "sent") {
          out.sent++;
          await ctx.runMutation(internal.telegramAlerts.delivered, { id: r.id, close: false, match: true }).catch(() => undefined);
          continue;
        }
        if (outcome.outcome === "gone") out.closed++;
        else {
          out.failed++;
          await ctx.runMutation(internal.telegramAlerts.unclaimMatch, { id: r.id, perm: candidate.caseNumber, count: counts5(outcome) });
        }
        // Nothing more for this chat this run.
        break;
      }
    }
    log.info("match Telegram sweep", out);
    await countRun(ctx, "telegram", { sent: out.sent, failed: out.failed, closed: out.closed, held });
    return out;
  },
});

/** A part as the site words it (src/lib/telegramDaily.ts): its words, and a plain copy from a site older than them. */
interface DailyPartText extends Partial<Omit<DailyPartWords, "part">> {
  part: DailyPart;
  text: string;
  url: string;
  key?: string;
}

/**
 * The day's figures: the site's worded parts (with the site's shared secret) and the timelines part counted here.
 * `unread` names the parts the site couldn't read, so an answer asked for at once never reads a failed part as a day
 * with nothing. Null when the site didn't answer; a failed count of the timelines throws.
 */
interface DayParts {
  day: string;
  /** The Eastern time the site read the figures, "8:44 AM". */
  asOf: string | null;
  parts: DailyPartText[];
  unread: string[];
}

async function dayParts(ctx: ActionCtx): Promise<DayParts | null> {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return null;
  let got: { day: string; asOf?: string; parts: DailyPartText[]; unread?: string[] };
  try {
    const res = await fetch(`${SITE_URL}/api/telegram-daily`, { method: "POST", headers: { "x-revalidate-secret": secret } });
    if (!res.ok) return null;
    got = (await res.json()) as typeof got;
  } catch {
    return null;
  }
  const counted = await ctx.runQuery(internal.telegramDaily.timelinesToday, { day: got.day });
  const parts: DailyPartText[] = [...got.parts];
  const bits = counted
    ? [
        counted.timelines ? `${counted.timelines.toLocaleString("en-US")} green card timeline${counted.timelines === 1 ? "" : "s"} shared` : null,
        counted.consulates ? `${counted.consulates.toLocaleString("en-US")} consulate report${counted.consulates === 1 ? "" : "s"} posted` : null,
      ].filter((b): b is string => b !== null)
    : [];
  const lines = bits.length ? [`${bits.join(" and ")} today.`] : ["Nothing shared yet today."];
  parts.push({
    part: "timelines",
    title: DAILY_PART_TITLES.timelines,
    lines,
    links: [
      { label: "Green card timelines", url: `${SITE_URL}/green-card-timelines` },
      // The day's figures follow no one case, so the form asks the road.
      { label: "Share yours", url: `${SITE_URL}${shareTimelineHref()}` },
    ],
    empty: bits.length === 0,
    text: `From people waiting: ${lines[0]}`,
    url: `${SITE_URL}/green-card-timelines`,
  });
  return { day: got.day, asOf: typeof got.asOf === "string" ? got.asOf : null, parts, unread: Array.isArray(got.unread) ? got.unread : [] };
}

const dayName = (day: string) => [weekdayName(day), longDate(day)].filter(Boolean).join(", ");

/** A part in Telegram's HTML: its words when the site sent them, else its plain copy and its page. */
function partBlock(p: DailyPartText): string {
  if (p.title && p.lines && p.links) {
    return partHtml({ part: p.part, title: p.title, lines: p.lines, links: p.links, linksOnLines: p.linksOnLines });
  }
  return partHtml({ part: p.part, title: DAILY_PART_TITLES[p.part] ?? p.part, lines: [p.text], links: [{ label: "Open the page", url: p.url }] });
}

/** The parts asked for, in the road's order. */
const inOrder = (parts: readonly DailyPartText[], asked: readonly string[]) =>
  DAILY_PARTS.filter((name) => asked.includes(name)).flatMap((name) => parts.filter((p) => p.part === name));

/** The parts a chat's evening message holds: those with news today that it hasn't been told (`told`, by part). */
export const dailyMine = (parts: readonly DailyPartText[], chosen: readonly string[], told: Readonly<Record<string, string>>) =>
  inOrder(parts, chosen).filter((p) => !p.empty && !(p.key && p.key === told[p.part]));

/** One chat's evening message from the day's parts: null when none of its parts has anything today. */
export function dailyMessage(day: string, parts: readonly DailyPartText[], chosen: readonly string[], told: Readonly<Record<string, string>>): string | null {
  const mine = dailyMine(parts, chosen, told);
  if (mine.length === 0) return null;
  return [`<b>PERM Tracker</b>, ${escapeHtml(dayName(day))}`, ...mine.map(partBlock), DAILY_EVENING_HELP].join("\n\n");
}

/** The last lines of an answer to /today: how to pick what it shows. */
export const DAILY_NOW_FOOT = DAILY_NOW_HELP;

/**
 * The answer to /today (or /daily now): every part asked for, in the road's order, each saying what it has so far
 * today ("none yet" included), a part that couldn't be read saying so, and how to pick what shows.
 */
export function dailyNowMessage(got: DayParts | null, asked: readonly string[]): string {
  if (!got) return DAILY_NOW_UNREAD_REPLY;
  const blocks = DAILY_PARTS.filter((name) => asked.includes(name)).map((name) => {
    const mine = got.parts.filter((p) => p.part === name);
    if (mine.length) return mine.map(partBlock).join("\n\n");
    const title = `<b>${escapeHtml(DAILY_PART_TITLES[name])}</b>`;
    return got.unread.includes(name) ? `${title}\nCouldn't be read just now. Ask again in a few minutes.` : `${title}\nNothing yet today.`;
  });
  const when = got.asOf ? `, at ${got.asOf}` : "";
  return [`<b>PERM Tracker</b>, so far on ${escapeHtml(dayName(got.day))}${escapeHtml(when)}`, ...blocks, DAILY_NOW_FOOT].join("\n\n");
}

/**
 * /today (or /daily now) in a chat: the day's figures at once, the parts asked for. Charged already by `dailyChat`
 * (the chat's hourly share and the day's own pool), and nothing saved changes: not the parts, not on or off, not the
 * day or the bulletin the evening message last told.
 */
export const sendDailyNow = internalAction({
  // `attempt`: which try this is, when the first couldn't read the figures (DAILY_NOW_RETRY_MINUTES).
  args: { chatId: v.string(), parts: v.array(v.string()), attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const token = telegramToken();
    if (!token) return null;
    const attempt = a.attempt ?? 0;
    let got: DayParts | null = null;
    let failure: unknown = null;
    try {
      got = await dayParts(ctx);
      if (!got) failure = new Error("the site's daily figures didn't answer");
    } catch (error) {
      failure = error;
    }
    if (failure) {
      // A read that failed tries again a few times over the hour: the first failure tells the chat the figures will
      // follow, and only the last one, still failing, is an error and the "try later" reply.
      const wait = DAILY_NOW_RETRY_MINUTES[attempt];
      if (wait !== undefined) {
        if (attempt === 0) await new Run(ctx, token, "telegramSend.sendDailyNow.delivery").send(a.chatId, DAILY_NOW_RETRY_REPLY);
        await ctx.scheduler.runAfter(wait * 60_000, internal.telegramSend.sendDailyNow, { chatId: a.chatId, parts: a.parts, attempt: attempt + 1 });
        return null;
      }
      await recordError(ctx, "action", "telegramSend.sendDailyNow.read", failure).catch(() => undefined);
    }
    const text = dailyNowMessage(got, a.parts);
    await new Run(ctx, token, "telegramSend.sendDailyNow.delivery").send(a.chatId, text === DAILY_NOW_UNREAD_REPLY ? text : { text, html: true });
    return null;
  },
});

/**
 * A place looked up, as the site words it (/api/telegram-lookup, with the site's shared secret). Throws when the site
 * doesn't answer or answers something that isn't one, so a failed read is never told as "no such place".
 */
async function lookupFromSite(kind: LookupKind, words: string): Promise<LookupAnswer> {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) throw new Error("REVALIDATE_SECRET is not set");
  const res = await fetch(`${SITE_URL}/api/telegram-lookup`, {
    method: "POST",
    headers: { "x-revalidate-secret": secret, "Content-Type": "application/json" },
    body: JSON.stringify({ kind, q: words }),
  });
  if (!res.ok) throw new Error(`the site's lookup answered ${res.status}`);
  const answer = readLookupAnswer(await res.json());
  if (!answer) throw new Error("the site's lookup answered something that isn't an answer");
  return answer;
}

/**
 * /office, /nvc or /consulate in a chat: the place's figures, or the names it could be. Charged already by
 * `lookupChat`; a read that fails is recorded and told in a sentence, once (a person asks again; nothing is owed).
 */
export const sendLookup = internalAction({
  args: { chatId: v.string(), kind: lookupKind, words: v.string() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const token = telegramToken();
    if (!token) return null;
    let message: TelegramHtml | string;
    try {
      message = { text: lookupMessage(a.kind, await lookupFromSite(a.kind, a.words)), html: true };
    } catch (error) {
      await recordError(ctx, "action", "telegramSend.sendLookup.read", error).catch(() => undefined);
      message = LOOKUP_UNREAD_REPLY;
    }
    await new Run(ctx, token, "telegramSend.sendLookup.delivery").send(a.chatId, message);
    return null;
  },
});

/**
 * Each evening: the day's figures to every chat that asked with /daily, once a day, the parts each chose. A figures
 * read that fails tries again over the hour (DAILY_NOW_RETRY_MINUTES, as /today does), and only the last failure is
 * recorded: Dec 13 2026 the 7:40 PM read fell inside the site's automatic Cloudflare defense window and every chat
 * went without its message. A try sends only to chats not yet sent today.
 */
export const sweepDaily = internalAction({
  // `attempt`: which try this is, when the first couldn't read the figures. `evening`: a cron's run, which goes on
  // only in the Eastern hour EVENING_HOUR (the crons are set in UTC at both of its winter and summer times).
  args: { attempt: v.optional(v.number()), evening: v.optional(v.boolean()) },
  returns: sweepCounts,
  handler: async (ctx, a): Promise<SweepCounts> => {
    const out = { checked: 0, seeded: 0, sent: 0, closed: 0, failed: 0 };
    if (!TELEGRAM_ON || !TELEGRAM_DAILY_ON) return out;
    if (a.evening && easternHour() !== EVENING_HOUR) return out;
    type DailyRow = { id: Id<"telegramDaily">; chatId: string; parts: string[]; lastSentDay: string | null; told: Record<string, string> };
    const rows: DailyRow[] = [];
    let cursor: string | null = null;
    for (let pages = 0; pages < MAX_PAGES; pages++) {
      const page: { rows: DailyRow[]; cursor: string; isDone: boolean } = await ctx.runQuery(internal.telegramDaily.openRows, { cursor });
      rows.push(...page.rows);
      if (page.isDone) break;
      cursor = page.cursor;
    }
    out.checked = rows.length;
    if (rows.length === 0) return out;
    const got = await dayParts(ctx);
    if (!got) {
      const attempt = a.attempt ?? 0;
      const wait = DAILY_NOW_RETRY_MINUTES[attempt];
      if (wait !== undefined) {
        await ctx.scheduler.runAfter(wait * 60_000, internal.telegramSend.sweepDaily, { attempt: attempt + 1 });
        return out;
      }
      await recordError(ctx, "action", "telegramSend.sweepDaily", new Error("the site's daily figures didn't answer")).catch(() => undefined);
      return out;
    }
    const { day, parts } = got;

    let run: Run | null = null;
    let held = 0;
    for (const r of rows) {
      if (r.lastSentDay === day) continue;
      const text = dailyMessage(day, parts, r.parts, r.told);
      if (!text) continue;
      if (!run) {
        const token = await tokenReady(ctx, "telegramSend.sweepDaily");
        if (!token) return out;
        run = new Run(ctx, token, "telegramSend.sweepDaily.delivery");
      }
      if (out.sent >= TELEGRAM_SEND_CAP || run.flooded) {
        held = 1;
        break;
      }
      const told = Object.fromEntries(dailyMine(parts, r.parts, r.told).flatMap((p) => (p.key ? [[p.part, p.key]] : [])));
      const claim = await ctx.runMutation(internal.telegramDaily.claimDaily, { id: r.id, day, told });
      if (claim.spent) {
        log.error("the day's Telegram messages are spent; evening messages wait for the next run", out);
        held = 1;
        break;
      }
      if (!claim.send) continue;
      const outcome = await run.send(r.chatId, { text, html: true });
      if (outcome.outcome === "sent") {
        out.sent++;
        await ctx.runMutation(internal.telegramDaily.dailyDelivered, { id: r.id }).catch(() => undefined);
      } else if (outcome.outcome === "gone") {
        out.closed++;
      } else {
        out.failed++;
        await ctx.runMutation(internal.telegramDaily.unclaimDaily, {
          id: r.id,
          day,
          lastSentDay: r.lastSentDay,
          told: r.told,
          count: counts5(outcome),
        });
      }
    }
    log.info("daily Telegram sweep", out);
    await countRun(ctx, "telegram", { ...out, held });
    return out;
  },
});

