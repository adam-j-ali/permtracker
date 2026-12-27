/**
 * After DOL issues a PERM job's prevailing wage, look for the PERM.
 *
 * Someone watching a `P-100-` wage request hears from us when DOL issues the
 * wage; the step after it is the PERM application, which gets a number of its
 * own that nobody tells them. Once a day this looks, for every such watched
 * request, at the PERM applications DOL's record holds from the same employer
 * filed since the wage was issued, and tells the subscriber about any with the
 * same job title: once per PERM, three at most, and nothing at all when the
 * employer has filed more than three for that title (convex/lib/pipelineMatch.ts
 * has the rules and the measurement behind them). An H-2B or CW-1 wage request and an H-2A job order are looked
 * after the same way, for the application that follows each (src/lib/stepAfter.ts), while SEASONAL_MATCHES_OPEN: a job
 * order from its filing, since its application can go in before DOL approves it.
 *
 * ## Where the data comes from
 *
 * The public mirror, read only, like every alert sweep here, through
 * convex/lib/pipelineMatchReads.ts, which the browser notifications and the
 * Telegram messages read too (each channel's own sweep tells the same PERMs
 * by the same rules).
 *
 * ## Sending
 *
 * One email per wage request per run, listing what's new, through
 * `deliverAlert` as kind "match", so the one-email-a-day bundling applies. Its
 * stop link (and the preference page) turns off that wage request's alerts and
 * nothing else the address watches. Each
 * email claims one unit of the `pipelineMatch` pool before it's built. Each
 * PERM is reserved in `permMatchNotices` before the email goes (`reserveTold`)
 * and recorded as told once it's sent or queued (`recordTold`); a failed send
 * frees it (`releaseTold`) and tries again tomorrow. A reservation holds for
 * SEND_CLAIM_MS, so a second run inside that time doesn't tell the same PERM.
 * A later run that finds it lapsed looks in the outbox (`deliveredSince`): if
 * the email went, the PERM is recorded as told; if not, the run takes it over.
 *
 * @module convex/pipelineMatches
 */

import { v } from "convex/values";
import type { ReactElement } from "react";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { claimHolds, deliverAlert, deliveredSince } from "./lib/alertDelivery";
import { BUDGETS, noteRefusal, windowFor } from "./lib/alertBudgets";
import { createLogger } from "./lib/logging";
import { recordError } from "./lib/errorRecording";
import { longDate } from "./lib/months";
import { oneClickUnsubscribeUrl, prefsLink } from "./lib/prefsLink";
import { checkRateLimit, recordRateLimitAttempt } from "./lib/rateLimit";
import { makeUnsubscribeToken } from "./lib/unsubscribeToken";
import { MATCH_CAP, matchWindowOpen, type NextFiling } from "./lib/pipelineMatch";
import { easternDay } from "./lib/time";
import { matchCaseUrl, matchCaveat, matchLead, matchTitle } from "./lib/matchWords";
import { REQUESTS_PER_RUN, matchesToTell, wageRequests, type WageRequest } from "./lib/pipelineMatchReads";
import { MAX_CASES_PER_ADDRESS } from "./caseAlerts";
import { looksForNext, stepOf } from "../src/lib/stepAfter";
import { nextFilingCovered } from "./lib/alertUses";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";

const log = createLogger("PipelineMatches");

/** Watched wage requests one run looks at. Far above how many exist. */
const SUBSCRIPTIONS_READ = 2000;

function unsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return secret;
}

/** The case page, and the same page at its alert form: one link for every channel (convex/lib/matchWords.ts). */
export const casePageUrl = matchCaseUrl;

/** Confirmed, live subscriptions to a filing whose next step is looked for now (src/lib/stepAfter.ts). */
export const issuedWageWatches = internalQuery({
  args: { limit: v.number() },
  returns: v.array(
    v.object({ _id: v.id("caseStatusAlerts"), email: v.string(), caseNumber: v.string() }),
  ),
  handler: async (ctx, args) => {
    const out: { _id: Id<"caseStatusAlerts">; email: string; caseNumber: string }[] = [];
    let read = 0;
    for await (const row of ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_alert_sweep", (q) => q.eq("unsubscribedAt", undefined).eq("caseClosedAt", undefined))) {
      if (++read > SUBSCRIPTIONS_READ) break;
      if (!row.confirmedAt || !row.lastSeenStatus || !looksForNext(row.caseNumber, row.lastSeenStatus)) continue;
      // A seasonal follow from before the policy named this waits for its owner's yes (convex/lib/alertUses.ts).
      if (!(await nextFilingCovered(ctx, row))) continue;
      out.push({ _id: row._id, email: row.email, caseNumber: row.caseNumber });
      if (out.length >= args.limit) break;
    }
    return out;
  },
});

/**
 * What this address has already been told about, and which cases it already watches. A PERM a run is still
 * sending (a reservation younger than SEND_CLAIM_MS) counts as told; an older one was a run that died before it
 * recorded, and reserveTold settles it (told if that run's email reached the outbox, free again if not). `now` is
 * passed in: a query doesn't read the clock.
 */
export const toldAndWatched = internalQuery({
  args: { id: v.id("caseStatusAlerts"), email: v.string(), now: v.number() },
  returns: v.object({ toldForRequest: v.number(), told: v.array(v.string()), watched: v.array(v.string()) }),
  handler: async (ctx, args) => {
    const counts = (r: { sendingAt?: number }) => r.sendingAt === undefined || claimHolds(r.sendingAt, args.now);
    const forRequest = (
      await ctx.db
        .query("permMatchNotices")
        .withIndex("by_subscription", (q) => q.eq("subscriptionId", args.id))
        .take(MATCH_CAP * 4)
    ).filter(counts);
    const forAddress = (
      await ctx.db
        .query("permMatchNotices")
        .withIndex("by_email_perm", (q) => q.eq("email", args.email))
        .take(MAX_CASES_PER_ADDRESS * MATCH_CAP)
    ).filter(counts);
    const watched = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .take(MAX_CASES_PER_ADDRESS);
    return {
      toldForRequest: forRequest.length,
      told: [...new Set(forAddress.map((r) => r.permCaseNumber))],
      watched: watched.filter((r) => r.unsubscribedAt === undefined).map((r) => r.caseNumber),
    };
  },
});

/** Claim up to `want` sends against the pool, as `claimAlertBudget` does for case alerts. */
export const claimMatchBudget = internalMutation({
  args: { want: v.number() },
  returns: v.number(),
  handler: async (ctx, args) => {
    if (args.want <= 0) return 0;
    const pool = windowFor("pipelineMatch");
    const state = await checkRateLimit(ctx, "all", BUDGETS.pipelineMatch.key, pool);
    if (!state.allowed) {
      await noteRefusal(ctx, "pipelineMatch", args.want);
      return 0;
    }
    const granted = Math.min(args.want, state.remaining + 1);
    await noteRefusal(ctx, "pipelineMatch", args.want - granted);
    for (let i = 0; i < granted; i++) {
      await recordRateLimitAttempt(ctx, "all", BUDGETS.pipelineMatch.key);
    }
    return granted;
  },
});

const toldCases = v.array(v.object({ caseNumber: v.string(), filingDate: v.string() }));

/**
 * Reserve the PERMs an email is about to tell, before it is sent: a row per PERM with `sendingAt` set. Returns the
 * PERMs reserved; one already told, or reserved by a run whose claim still holds, is left out (that run may have
 * sent it). One a dead run left, once its claim lapses (SEND_CLAIM_MS), is recorded as told when that run's email
 * reached the outbox, and taken over when it didn't.
 */
export const reserveTold = internalMutation({
  args: { id: v.id("caseStatusAlerts"), email: v.string(), pwdCaseNumber: v.string(), cases: toldCases },
  returns: v.array(v.string()),
  handler: async (ctx, args) => {
    const now = Date.now();
    const reserved: string[] = [];
    for (const c of args.cases) {
      const held = await ctx.db
        .query("permMatchNotices")
        .withIndex("by_email_perm", (q) => q.eq("email", args.email).eq("permCaseNumber", c.caseNumber))
        .first();
      if (held && (held.sendingAt === undefined || claimHolds(held.sendingAt, now))) continue;
      if (held && held.sendingAt !== undefined && (await deliveredSince(ctx, `match:${held.subscriptionId}`, held.sendingAt))) {
        // recordTold's own write: the email that reserved it went.
        await ctx.db.patch(held._id, { sendingAt: undefined, toldAt: now });
        continue;
      }
      const row = {
        subscriptionId: args.id,
        email: args.email,
        pwdCaseNumber: args.pwdCaseNumber,
        permCaseNumber: c.caseNumber,
        filingDate: c.filingDate,
        toldAt: now,
        sendingAt: now,
      };
      if (held) await ctx.db.replace(held._id, row);
      else await ctx.db.insert("permMatchNotices", row);
      reserved.push(c.caseNumber);
    }
    return reserved;
  },
});

/** The email went (or waits in the outbox): the reserved PERMs are told. */
export const recordTold = internalMutation({
  args: { id: v.id("caseStatusAlerts"), email: v.string(), pwdCaseNumber: v.string(), cases: toldCases },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    for (const c of args.cases) {
      const held = await ctx.db
        .query("permMatchNotices")
        .withIndex("by_email_perm", (q) => q.eq("email", args.email).eq("permCaseNumber", c.caseNumber))
        .first();
      if (held) {
        // Patching undefined deletes the reservation.
        if (held.sendingAt !== undefined) await ctx.db.patch(held._id, { sendingAt: undefined, toldAt: now });
        continue;
      }
      await ctx.db.insert("permMatchNotices", {
        subscriptionId: args.id,
        email: args.email,
        pwdCaseNumber: args.pwdCaseNumber,
        permCaseNumber: c.caseNumber,
        filingDate: c.filingDate,
        toldAt: now,
      });
    }
    return null;
  },
});

/** The email didn't go: free the PERMs it reserved, so a later run can tell them. Told rows are never touched. */
export const releaseTold = internalMutation({
  args: { email: v.string(), caseNumbers: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    for (const caseNumber of args.caseNumbers) {
      const held = await ctx.db
        .query("permMatchNotices")
        .withIndex("by_email_perm", (q) => q.eq("email", args.email).eq("permCaseNumber", caseNumber))
        .first();
      if (held && held.sendingAt !== undefined) await ctx.db.delete(held._id);
    }
    return null;
  },
});

async function renderHtml(build: () => Promise<ReactElement>): Promise<string | undefined> {
  try {
    const { render } = await import("react-email");
    return await render(await build());
  } catch (error) {
    log.error("match email render failed, sending text only", { error });
    return undefined;
  }
}

export const sweep = internalAction({
  args: {},
  returns: v.object({ looked: v.number(), sent: v.number(), queued: v.number(), failed: v.number() }),
  handler: async (ctx): Promise<{ looked: number; sent: number; queued: number; failed: number }> => {
    const watches = await ctx.runQuery(internal.pipelineMatches.issuedWageWatches, { limit: REQUESTS_PER_RUN });
    if (watches.length === 0) return { looked: 0, sent: 0, queued: 0, failed: 0 };

    const requests = await wageRequests([...new Set(watches.map((w) => w.caseNumber))]);
    const due: {
      watch: (typeof watches)[number];
      request: WageRequest;
      send: NextFiling[];
    }[] = [];
    for (const watch of watches) {
      const request = requests.get(watch.caseNumber);
      if (!request) continue;
      // A seasonal follow looks for as long as its form says (`windowDays`, src/lib/stepAfter.ts).
      if (stepOf(watch.caseNumber)!.id !== "perm" && !matchWindowOpen(request.since, easternDay(), watch.caseNumber)) continue;
      const state = await ctx.runQuery(internal.pipelineMatches.toldAndWatched, {
        id: watch._id,
        email: watch.email,
        now: Date.now(),
      });
      if (state.toldForRequest >= MATCH_CAP) continue;
      const send = await matchesToTell(request, {
        told: new Set(state.told),
        watched: new Set(state.watched),
        toldCount: state.toldForRequest,
      });
      if (send.length > 0) due.push({ watch, request, send });
    }
    if (due.length === 0) return { looked: watches.length, sent: 0, queued: 0, failed: 0 };

    const granted = await ctx.runMutation(internal.pipelineMatches.claimMatchBudget, { want: due.length });
    let sent = 0;
    let queued = 0;
    let failed = 0;
    for (const { watch, request, send: picked } of due.slice(0, granted)) {
      // Reserved before the email is built or sent, recorded after: a run inside SEND_CLAIM_MS of one that died
      // in between doesn't tell these PERMs again. One another run holds is that run's.
      const toldRef = { id: watch._id, email: watch.email, pwdCaseNumber: watch.caseNumber };
      const reserved = new Set(
        await ctx.runMutation(internal.pipelineMatches.reserveTold, {
          ...toldRef,
          cases: picked.map((c) => ({ caseNumber: c.caseNumber, filingDate: c.filingDate })),
        }),
      );
      const send = picked.filter((c) => reserved.has(c.caseNumber));
      if (send.length === 0) continue;
      const release = () =>
        ctx.runMutation(internal.pipelineMatches.releaseTold, {
          email: watch.email,
          caseNumbers: send.map((c) => c.caseNumber),
        });
      let delivered = false;
      try {
        const secret = unsubscribeSecret();
        // The stop link turns off this wage request's alerts and nothing else. The case
        // alerts' own link stops every case the address watches, which is more than someone
        // who wants no more "may be yours" emails asked for.
        const token = await makeUnsubscribeToken(watch.email, secret, "prefs");
        const unsubscribeUrl = oneClickUnsubscribeUrl(token, "case", watch._id);
        const prefsUrl = await prefsLink(watch.email, secret, `case:${watch._id}`);
        const employerName = request.employerName ?? send[0]!.employerName ?? "The employer";
        const jobTitle = request.jobTitle ?? send[0]!.jobTitle ?? "the same job";
        const from = { since: longDate(request.since) ?? request.since, acted: request.acted };
        const candidates = send.map((c) => ({
          caseNumber: c.caseNumber,
          employerName: c.employerName ?? employerName,
          jobTitle: c.jobTitle ?? jobTitle,
          filedOn: longDate(c.filingDate) ?? c.filingDate,
          caseUrl: casePageUrl(c.caseNumber),
          watchUrl: `${casePageUrl(c.caseNumber)}#watch`,
        }));
        // DOL's feed names the number on all of them or none (pickCandidates).
        const named = send.every((c) => c.named === true);
        const html = await renderHtml(async () => {
          const { PossiblePermMatch } = await import("../src/emails/PossiblePermMatch");
          return PossiblePermMatch({
            pwdCaseNumber: watch.caseNumber,
            employerName,
            jobTitle,
            ...from,
            candidates,
            named,
            unsubscribeUrl,
            prefsUrl,
          });
        });
        const one = candidates.length === 1;
        const { first, tie, application, applicationNoun } = stepOf(watch.caseNumber)!;
        const how = { named, count: candidates.length };
        const result = await deliverAlert(ctx, {
          email: watch.email,
          kind: "match",
          ref: `match:${watch._id}`,
          subject: matchTitle(watch.caseNumber, how),
          html,
          listUnsubscribe: unsubscribeUrl,
          summary: {
            title: candidates.map((c) => c.caseNumber).join(", "),
            line: `${employerName} filed ${one ? application : `${candidates.length} ${applicationNoun}s`} for ${jobTitle} ${tie}`,
            url: candidates[0]!.caseUrl,
            tone: "neutral",
          },
          text: [
            `${matchLead({ pwdCaseNumber: watch.caseNumber, ...from, employerName, ...how })}:`,
            "",
            ...candidates.flatMap((c) => [
              `  ${c.caseNumber}, filed ${c.filedOn}`,
              `  ${c.employerName}, ${c.jobTitle}`,
              `  Open it: ${c.caseUrl}`,
              `  Watch it: ${c.watchUrl}`,
              "",
            ]),
            matchCaveat(watch.caseNumber, { named }),
            "",
            `Email preferences: ${prefsUrl}`,
            `Stop emails about this ${first}: ${unsubscribeUrl}`,
            "",
            "PERM Tracker",
            TEXT_LEGAL_LINE,
          ].join("\n"),
        });
        if (result.status === "failed") {
          failed += 1;
          log.error("match send failed", { resourceId: watch._id, error: result.error });
          // A refusal no retry fixes (a 422, a full day the queue couldn't keep) reaches the owner, as the case
          // and queue alert sweeps report theirs; a console line alone is read by nobody.
          await recordError(ctx, "action", "pipelineMatches.sweep", new Error(`Resend: ${result.error}`));
          await release();
          continue;
        }
        delivered = true;
        await ctx.runMutation(internal.pipelineMatches.recordTold, {
          ...toldRef,
          cases: send.map((c) => ({ caseNumber: c.caseNumber, filingDate: c.filingDate })),
        });
        if (result.status === "sent") sent += 1;
        else queued += 1;
      } catch (error) {
        failed += 1;
        log.error("match send threw", { resourceId: watch._id, error });
        await recordError(ctx, "action", "pipelineMatches.sweep", error);
        // Free the PERMs only if nothing went out. After a delivery the reservation stays, so a run inside
        // SEND_CLAIM_MS doesn't tell them again, and a later one finds this email in the outbox and records them.
        if (!delivered) await release().catch(() => undefined);
      }
    }
    if (granted < due.length) {
      log.error("match budget held some back; they go tomorrow", { due: due.length, granted });
    }
    return { looked: watches.length, sent, queued, failed };
  },
});
