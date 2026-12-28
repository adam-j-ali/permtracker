"use node";

import * as webpush from "web-push";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, type ActionCtx } from "./_generated/server";
import { recordError } from "./lib/errorRecording";
import { countRun } from "./channelSends";
import { createLogger } from "./lib/logging";
import { placeholders, query, type Statement } from "./lib/publicMirror";
import { canonicalStatus } from "../src/lib/caseStatusVocabulary";
import { programOf, statusTableFor, type FlagProgram } from "../src/lib/flagCaseNumber";
import { v } from "convex/values";
import { casePush } from "./lib/casePushWords";
import { parseSubscription } from "./casePushAlerts";
import { CASE_LIFETIME, caseWatchStep, heldByCooldown } from "./lib/caseWatchRules";
import { PUSH_SEND_CAP } from "./lib/alertBudgets";
import { MATCH_CAP, matchWindowOpen } from "./lib/pipelineMatch";
import { REQUESTS_PER_RUN, matchesToTell, wageRequests } from "./lib/pipelineMatchReads";
import { matchPush } from "./lib/matchWords";
import { pushKeysReady, sendPush } from "./lib/pushDelivery";
import { easternDay } from "./lib/time";
import { MATCH_CHANNELS_ON } from "../src/lib/alertChannels";

/**
 * The browser-push sweep. In its own file because `web-push` needs the Node
 * runtime ("use node"), and a Node file may hold only actions; the table's
 * mutations and queries stay in casePushAlerts.ts. See that file for the
 * design.
 */

const log = createLogger("CasePushAlertsSweep");
const SEND_CAP = 500;
/** Pages of open subscriptions read per run (SWEEP_READ each). */
const MAX_PAGES = 20;

function readPage(ctx: ActionCtx, cursor: string | null) {
  return ctx.runQuery(internal.casePushAlerts.activeRows, { cursor });
}

function vapidReady(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails("mailto:support@permtracker.app", pub, priv);
  return true;
}

const sweepResult = v.object({ checked: v.number(), seeded: v.number(), sent: v.number(), closed: v.number(), failed: v.number() });

/** Read every open subscription's case against the status tables and notify the ones that moved. */
export const sweep = internalAction({
  args: {},
  returns: sweepResult,
  handler: async (ctx): Promise<{ checked: number; seeded: number; sent: number; closed: number; failed: number }> => {
    const rows: Awaited<ReturnType<typeof readPage>>["rows"] = [];
    let cursor: string | null = null;
    for (let pages = 0; pages < MAX_PAGES; pages++) {
      const page = await readPage(ctx, cursor);
      rows.push(...page.rows);
      if (page.isDone) break;
      cursor = page.cursor;
      if (pages === MAX_PAGES - 1) log.error("push sweep read its page limit; the rest wait for the next run", { read: rows.length });
    }
    const out = { checked: rows.length, seeded: 0, sent: 0, closed: 0, failed: 0 };
    if (rows.length === 0) return out;

    const byProgram = new Map<FlagProgram, Set<string>>();
    for (const r of rows) {
      const p = programOf(r.caseNumber);
      const set = byProgram.get(p) ?? new Set<string>();
      set.add(r.caseNumber);
      byProgram.set(p, set);
    }
    const statements: Statement[] = [];
    for (const [program, numbers] of byProgram) {
      const list = [...numbers];
      const marks = placeholders(list.length);
      if (!marks) continue;
      statements.push({ sql: `SELECT case_number, current_status, is_final FROM ${statusTableFor(program)} WHERE case_number IN (${marks})`, args: list });
    }
    const now = new Map<string, { status: string; isFinal: boolean }>();
    for (const row of (await query(statements)).flat()) {
      const n = row.case_number == null ? "" : String(row.case_number);
      const s = row.current_status == null ? "" : String(row.current_status);
      if (!n || !s) continue;
      now.set(n, { status: canonicalStatus(s), isFinal: Number(row.is_final) === 1 });
    }

    if (!vapidReady()) {
      log.error("VAPID keys not configured; push sweep sent nothing", { rows: rows.length });
      // Every run sends nothing until the keys are set: the owner hears of it once a day.
      if (await ctx.runMutation(internal.systemErrors.claimDailyAlarm, { key: "push.vapidMissing" })) {
        await recordError(ctx, "action", "casePushAlerts.sweep", new Error("VAPID keys are not set, so no browser notification goes out"));
      }
      return out;
    }

    let held = 0;
    /** Browsers whose push service ended them; `out.closed` also counts rows a decision ended, which the report doesn't. */
    let gone = 0;
    for (const r of rows) {
      const cur = now.get(r.caseNumber);
      if (!cur) continue;
      // The same rule as the email alert and the Telegram message (convex/lib/caseWatchRules.ts).
      const step = caseWatchStep(r, cur, Date.now(), CASE_LIFETIME.push);
      if (step === "seed" || step === "lapse") {
        // A year starts only on a channel that watches one (CASE_LIFETIME).
        await ctx.runMutation(internal.casePushAlerts.seed, { id: r._id, status: cur.status, isFinal: cur.isFinal && CASE_LIFETIME.push === "year" });
        if (step === "seed") out.seeded++;
        continue;
      }
      if (step === "decide") {
        await ctx.runMutation(internal.casePushAlerts.startYear, { id: r._id });
        continue;
      }
      if (step === "retire") {
        await ctx.runMutation(internal.casePushAlerts.close, { id: r._id });
        out.closed++;
        continue;
      }
      // "match": an issued wage request, whose status alerts are over; `sweepMatches` below has it.
      if (step === "same" || step === "match") continue;
      // "tell": the row holds a status (a row without one was seeded above).
      const previous = r.lastSeenStatus;
      if (previous === undefined) continue;
      if (heldByCooldown(r.lastToldAt, Date.now())) continue;
      if (out.sent >= SEND_CAP) {
        held = 1;
        break;
      }
      // Another sweep may be sending this one: whoever claims the new status sends.
      if (!(await ctx.runMutation(internal.casePushAlerts.claimPush, { id: r._id, status: cur.status }))) continue;
      // The email's words, in one sentence (convex/lib/casePushWords.ts).
      const payload = JSON.stringify(casePush(r.caseNumber, previous, cur.status));
      // Rows stored before the push-host check are held to it here too.
      if (!parseSubscription(r.subscription)) {
        await ctx.runMutation(internal.casePushAlerts.close, { id: r._id });
        out.closed++;
        gone++;
        continue;
      }
      try {
        await webpush.sendNotification(JSON.parse(r.subscription), payload, { TTL: 24 * 60 * 60 });
      } catch (e: unknown) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          await ctx.runMutation(internal.casePushAlerts.close, { id: r._id });
          out.closed++;
          gone++;
        } else {
          out.failed++;
          await ctx.runMutation(internal.casePushAlerts.unclaimPush, { id: r._id, claimed: cur.status, previous });
          await ctx.runMutation(internal.casePushAlerts.bumpFailure, { id: r._id });
          await recordError(ctx, "action", "casePushAlerts.sweep.delivery", e).catch(() => undefined);
        }
        continue;
      }
      // The push went. The claim already moved the row to the new status, so a failed record below leaves it
      // there: the next run doesn't send it again.
      out.sent++;
      try {
        await ctx.runMutation(internal.casePushAlerts.markSeen, { id: r._id as Id<"caseStatusPushAlerts">, status: cur.status, isFinal: cur.isFinal });
      } catch (e: unknown) {
        await recordError(ctx, "action", "casePushAlerts.sweep.markSeen", e).catch(() => undefined);
      }
    }
    log.info("push sweep", out);
    await countRun(ctx, "push", { sent: out.sent, failed: out.failed, closed: gone, held });
    return out;
  },
});

const matchResult = v.object({ looked: v.number(), sent: v.number(), ended: v.number(), closed: v.number(), failed: v.number() });
type MatchCounts = { looked: number; sent: number; ended: number; closed: number; failed: number };

/**
 * After DOL issues a PERM job's wage, the PERM case that may follow it, for each browser following that wage request:
 * the email's rules (convex/lib/pipelineMatch.ts) read the same way (convex/lib/pipelineMatchReads.ts), one
 * notification a PERM, each claimed on the row before it goes. A row whose wage determination has expired ends here,
 * which is the only way such a row ends besides the browser's own stop (convex/lib/caseWatchRules.ts). Once a day,
 * after the email's run.
 */
export const sweepMatches = internalAction({
  args: {},
  returns: matchResult,
  handler: async (ctx): Promise<MatchCounts> => {
    const out = { looked: 0, sent: 0, ended: 0, closed: 0, failed: 0 };
    if (!MATCH_CHANNELS_ON) return out;
    const rows: Awaited<ReturnType<typeof readMatchPage>>["rows"] = [];
    let cursor: string | null = null;
    for (let pages = 0; pages < MAX_PAGES; pages++) {
      const page = await readMatchPage(ctx, cursor);
      rows.push(...page.rows);
      if (page.isDone) break;
      cursor = page.cursor;
    }
    const numbers = [...new Set(rows.map((r) => r.caseNumber))].slice(0, REQUESTS_PER_RUN);
    if (numbers.length === 0) return out;
    const requests = await wageRequests(numbers);
    const today = easternDay();
    let ready: boolean | null = null;
    let held = 0;
    for (const r of rows) {
      const request = requests.get(r.caseNumber);
      // Not in the mirror yet, or past this run's share: the next run.
      if (!request) continue;
      out.looked++;
      if (!matchWindowOpen(request.since, today, r.caseNumber)) {
        // A job order DOL hasn't approved still has its status to tell.
        if (!r.statusOver) continue;
        await ctx.runMutation(internal.casePushAlerts.close, { id: r._id });
        out.ended++;
        continue;
      }
      if (r.toldPerms.length >= MATCH_CAP) continue;
      const state = await ctx.runQuery(internal.casePushAlerts.matchState, { id: r._id });
      const send = await matchesToTell(request, { told: new Set(state.told), watched: new Set(state.watched), toldCount: r.toldPerms.length });
      if (send.length === 0) continue;
      if (ready === null) ready = await pushKeysReady(ctx, "casePushAlerts.sweepMatches");
      if (!ready) return out;
      if (out.sent >= PUSH_SEND_CAP) {
        held = 1;
        break;
      }
      const claimed = new Set(await ctx.runMutation(internal.casePushAlerts.claimMatch, { id: r._id, perms: send.map((c) => c.caseNumber) }));
      const mine = send.filter((c) => claimed.has(c.caseNumber));
      for (const [i, candidate] of mine.entries()) {
        const outcome = await sendPush(
          r.subscription,
          matchPush({ ...request, pwdCaseNumber: r.caseNumber, candidate }),
        );
        if (outcome.outcome === "sent") {
          out.sent++;
          await ctx.runMutation(internal.casePushAlerts.matchDelivered, { id: r._id }).catch(() => undefined);
          continue;
        }
        // Nothing after a failure goes this run: the rest are freed with it, for the next one.
        const rest = mine.slice(i).map((c) => c.caseNumber);
        if (outcome.outcome === "gone") {
          await ctx.runMutation(internal.casePushAlerts.close, { id: r._id });
          out.closed++;
        } else {
          out.failed++;
          await ctx.runMutation(internal.casePushAlerts.unclaimMatch, { id: r._id, perms: rest });
          await ctx.runMutation(internal.casePushAlerts.bumpFailure, { id: r._id });
          await recordError(ctx, "action", "casePushAlerts.sweepMatches.delivery", outcome.error).catch(() => undefined);
        }
        break;
      }
    }
    log.info("push match sweep", out);
    await countRun(ctx, "push", { sent: out.sent, failed: out.failed, closed: out.closed, held });
    return out;
  },
});

function readMatchPage(ctx: ActionCtx, cursor: string | null) {
  return ctx.runQuery(internal.casePushAlerts.matchRows, { cursor });
}
