/**
 * The DOL live-status watch for a SAVED case in the signed-in app.
 *
 * ## Why this exists beside caseAlerts.ts
 *
 * `caseAlerts.ts` is the PUBLIC, account-free path: a person types a case
 * number and an email, double-opts-in, and gets an alert email. It is keyed by
 * `(email, caseNumber)` and knows nothing about a saved case or a user.
 *
 * An attorney who saves a case in the app should not have to re-enter its
 * number on the public site to hear when DOL moves it. So a saved case with a
 * valid DOL number watches itself: the account is the consent, so there is no
 * double opt-in, and the signal lands as an in-app notification first and an
 * email only by the user's own preference.
 *
 * ## The one rule that cannot bend
 *
 * The sweep writes `liveStatus` / `liveStatusSeenAt` / `liveStatusIsFinal` on
 * the case and NEVER touches `caseStatus` or `progressStatus`. Those are the
 * firm's own bookkeeping; silently overwriting them with DOL's word would
 * destroy the attorney's record. DOL's live status sits BESIDE the firm's
 * stage, and a mismatch between the two is itself a useful signal. A
 * beneficiary's own-case account, which keeps no stage of its own, can read
 * `liveStatus` as the status.
 *
 * ## How it joins the existing machinery
 *
 * The server pulls every watched case number through `GET /watched-cases`
 * (`convex/watchedCases.ts`), asks DOL, writes any change into the public
 * mirror, then calls `POST /watched-cases/sweep`. That route already schedules
 * the email, push and webhook sweeps; it now also schedules
 * `sweepAppCaseStatuses`, which reads the SAME mirror (no DOL call here) and
 * writes `liveStatus` back to the matching cases. `watchedCaseNumbers` unions
 * these cases' numbers in, so a case the app watches and a separate email
 * subscription on the same number coalesce to one DOL request.
 *
 * ## The first sighting is silent
 *
 * As in `caseAlerts.ts`: the first time the sweep sees a case it records the
 * baseline and notifies no one. Our first sight cannot tell "it just arrived"
 * from "it has sat in this status for months"; mailing the second as news is a
 * false alarm.
 *
 * @module convex/appCaseWatch
 */

import { v } from "convex/values";

import {
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  normaliseFlagCaseNumber,
  programOf,
  statusTableFor,
  type FlagProgram,
} from "../src/lib/flagCaseNumber";
import { canonicalStatus, isApproval } from "../src/lib/caseStatusVocabulary";
import { placeholders, query, type Row, type Statement } from "./lib/publicMirror";
import { dayDolActed, filingDayOnRecord } from "./lib/alertNextSteps";
import { recordError } from "./lib/errorRecording";
import { raiseCaseNotice } from "./lib/caseChangeNotice";
import { queueSavedCaseNote } from "./congratsNotes";
import { watchedNumberOf } from "./lib/watchedNumber";
import { isLapse } from "./lib/caseWatchRules";
import { createLogger } from "./lib/logging";
import { fillCertificationDays } from "./certificationFromDol";

const log = createLogger("appCaseWatch");

/**
 * The most cases one sweep will carry, matched to `watchedCaseNumbers`' own
 * WATCHED_CAP. A flood of saved cases cannot turn the 5-minute job into a full
 * sweep; the overflow is dropped and logged, exactly as the email path drops
 * its overflow.
 */
export const APP_WATCH_CAP = 2_000;

/**
 * The most live numbered cases one read walks, qualifying or not (sample, switched off, a number that isn't
 * DOL's). Twice the cap: room for every watched case and as many skipped ones, without reading without end.
 */
export const APP_WATCH_READ_CAP = 4_000;

/** How often the read checks its byte budget; a case document can hold a 50,000-character job description. */
const READ_CHECK_EVERY = 100;

/** Bytes kept back for the rest of the query that calls the read (the alert rows, the reply). */
const READ_RESERVE_BYTES = 4 * 1024 * 1024;

/** The IN-list size per mirror statement, so a single round trip stays bounded. */
const MIRROR_CHUNK = 200;

/**
 * A case saved from this day on (Dec 25 2026, midnight Eastern) takes DOL's filing day at the first sweep that finds it.
 * An older one takes it when its status next moves.
 */
export const FILED_DAY_FROM = Date.parse("2026-12-25T05:00:00Z");

/** One watchable saved case, reduced to what the sweep and the union need. */
export interface AppWatchRow {
  caseId: Id<"cases">;
  userId: Id<"users">;
  /** The normalised DOL case number, as the mirror keys its rows. */
  caseNumber: string;
  /** DOL's status as last recorded on the case, or undefined if never seen. */
  liveStatus: string | undefined;
  /**
   * A PERM case, not closed, with no certification day: once DOL certifies it, the day comes from DOL's file
   * (convex/certificationFromDol.ts).
   */
  wantsCertificationDay: boolean;
  /** A PERM or wage request saved since FILED_DAY_FROM with no filing day from DOL's record yet. */
  wantsFiledDay: boolean;
}

/**
 * Every saved case that should be watching DOL right now, across all accounts.
 *
 * A case qualifies when it is not deleted, is not the onboarding sample, is not
 * switched off at the case (`watchEnabled === false`) or the account
 * (`userProfiles.watchSavedCases === false`), and carries a case number that
 * normalises to a real DOL serial: its own, its LCA's or its H-2 or CW-1
 * certification's (convex/lib/watchedNumber.ts). A number that does not normalise (an
 * internal reference, a half-typed number) is simply not watchable.
 *
 * Read through `by_deletedAt_caseNumber`: `eq("deletedAt", undefined)` then a
 * `gte("caseNumber", "")` range returns the live cases that carry a number, and
 * never touches a deleted case or a draft without one (undefined sorts before
 * ""). Until Nov 4 2026 it walked `by_case_number` and dropped deleted cases in
 * JS, so every deleted case was read whole (a job description runs to 50,000
 * characters) every 5 minutes. Shared by the server union and the sweep so the
 * two can never disagree about which cases are watched.
 *
 * Bounded twice: `APP_WATCH_CAP` qualifying cases, and APP_WATCH_READ_CAP rows
 * read or a read budget running low (a run of sample, switched-off or
 * non-DOL cases still costs a read each). Either stop reports `capped`.
 */
export async function collectWatchableCases(
  ctx: QueryCtx,
): Promise<{ rows: AppWatchRow[]; capped: boolean }> {
  const rows: AppWatchRow[] = [];
  const accountOn = new Map<string, boolean>();

  // Cases with a DOL case number first, then the H-1Bs by their LCA and the H-2 and CW-1 cases by their certification.
  // A case found twice is watched once, by the number watchedNumberOf names.
  const seen = new Set<string>();
  async function* live() {
    yield* ctx.db
      .query("cases")
      .withIndex("by_deletedAt_caseNumber", (q) => q.eq("deletedAt", undefined).gte("caseNumber", ""));
    yield* ctx.db
      .query("cases")
      .withIndex("by_deletedAt_lcaCaseNumber", (q) => q.eq("deletedAt", undefined).gte("lcaCaseNumber", ""));
    yield* ctx.db
      .query("cases")
      .withIndex("by_deletedAt_h2CaseNumber", (q) => q.eq("deletedAt", undefined).gte("h2CaseNumber", ""));
  }

  let read = 0;
  for await (const c of live()) {
    read += 1;
    if (read > APP_WATCH_READ_CAP) return { rows, capped: true };
    if (read % READ_CHECK_EVERY === 0) {
      const metrics = await ctx.meta.getTransactionMetrics();
      if (metrics.bytesRead.remaining < READ_RESERVE_BYTES) return { rows, capped: true };
    }
    if (seen.has(c._id)) continue;
    seen.add(c._id);
    if (c.deletedAt !== undefined) continue; // the index range excludes these too
    if (c.isSample === true) continue;
    if (c.watchEnabled === false) continue;

    const caseNumber = watchedNumberOf(c);
    if (!caseNumber) continue;

    // The account's global switch, read once per account.
    const key = c.userId as unknown as string;
    let on = accountOn.get(key);
    if (on === undefined) {
      // first(), never unique(): a second profile row would throw here and stop the watch for every account.
      const profile = await ctx.db
        .query("userProfiles")
        .withIndex("by_user_id", (q) => q.eq("userId", c.userId))
        .first();
      on = profile?.watchSavedCases !== false; // absent = on
      accountOn.set(key, on);
    }
    if (!on) continue;

    rows.push({
      caseId: c._id,
      userId: c.userId,
      caseNumber,
      liveStatus: c.liveStatus,
      wantsCertificationDay: programOf(caseNumber) === "perm" && !(c.eta9089CertificationDate && c.eta9089CertificationFrom) && c.caseStatus !== "closed",
      wantsFiledDay: c.dolFiledOn === undefined && c._creationTime >= FILED_DAY_FROM && ["perm", "pwd"].includes(programOf(caseNumber)),
    });
    if (rows.length >= APP_WATCH_CAP) return { rows, capped: true };
  }

  return { rows, capped: false };
}

/** The sweep's view of the watchable cases. Internal; the action is its only caller. */
export const watchableCases = internalQuery({
  args: {},
  returns: v.object({
    rows: v.array(
      v.object({
        caseId: v.id("cases"),
        userId: v.id("users"),
        caseNumber: v.string(),
        liveStatus: v.optional(v.string()),
        wantsCertificationDay: v.boolean(),
        wantsFiledDay: v.boolean(),
      }),
    ),
    capped: v.boolean(),
  }),
  handler: async (ctx) => {
    const { rows, capped } = await collectWatchableCases(ctx);
    return {
      rows: rows.map((r) => ({
        caseId: r.caseId,
        userId: r.userId,
        caseNumber: r.caseNumber,
        liveStatus: r.liveStatus,
        wantsCertificationDay: r.wantsCertificationDay,
        wantsFiledDay: r.wantsFiledDay,
      })),
      capped,
    };
  },
});

/** `str`: a value that is a non-empty string, else null. */
function str(value: string | number | null | undefined): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** `is_final` as a boolean. `Number(x) === 1` handles the string "1" and the integer 1 alike. */
function isFinalFlag(value: string | number | null | undefined): boolean {
  return Number(value) === 1;
}

/** Case numbers bucketed by the program table that holds them. */
function groupByProgram(caseNumbers: string[]): Map<FlagProgram, string[]> {
  const out = new Map<FlagProgram, string[]>();
  for (const n of caseNumbers) {
    const program = programOf(n);
    const held = out.get(program);
    if (held) held.push(n);
    else out.set(program, [n]);
  }
  return out;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Read the mirror for a saved case and write DOL's live status back onto it.
 *
 * No DOL call: the server has already refreshed the mirror for these numbers
 * before calling the sweep route. This reads what the mirror holds and records
 * it on the case, raising an in-app notification (and an email by preference)
 * on a real change. The first sighting of a case is silent.
 */
export const sweepAppCaseStatuses = internalAction({
  args: {},
  returns: v.object({
    checked: v.number(),
    seeded: v.number(),
    changed: v.number(),
    notified: v.number(),
    emailed: v.number(),
    /** Certification days filled from DOL's file this run (convex/certificationFromDol.ts). */
    certificationDays: v.number(),
    capped: v.boolean(),
  }),
  handler: async (
    ctx,
  ): Promise<{
    checked: number;
    seeded: number;
    changed: number;
    notified: number;
    emailed: number;
    certificationDays: number;
    capped: boolean;
  }> => {
    const { rows, capped } = await ctx.runQuery(internal.appCaseWatch.watchableCases, {});
    if (capped) {
      log.error("app watch over cap; overflow not swept this run", {
        cap: APP_WATCH_CAP,
      });
      // The read starts at the same place every run, so the same cases are left out every time: the owner hears
      // of it, once a day, rather than a console line nobody reads.
      if (await ctx.runMutation(internal.systemErrors.claimDailyAlarm, { key: "appCaseWatch.capped" })) {
        await recordError(
          ctx,
          "action",
          "appCaseWatch.sweepAppCaseStatuses",
          new Error(
            `The saved-case watch stopped at its cap (${APP_WATCH_CAP} cases, ${APP_WATCH_READ_CAP} read, or the ` +
              `read budget), so the saved cases past it get no live status, and the same ones are left out every run.`,
          ),
        );
      }
    }
    if (rows.length === 0) {
      return { checked: 0, seeded: 0, changed: 0, notified: 0, emailed: 0, certificationDays: 0, capped };
    }

    // One round trip for the whole batch: one statement per program per chunk.
    // De-duplicated because the same number can be saved by several accounts.
    const uniqueCases = Array.from(new Set(rows.map((r) => r.caseNumber)));
    const statements: Statement[] = [];
    for (const [program, numbers] of groupByProgram(uniqueCases)) {
      for (const part of chunk(numbers, MIRROR_CHUNK)) {
        const marks = placeholders(part.length);
        if (!marks) continue;
        statements.push({
          sql: `SELECT case_number, current_status, is_final, submitted_date, filing_date
                  FROM ${statusTableFor(program)} WHERE case_number IN (${marks})`,
          args: part,
        });
      }
    }
    if (statements.length === 0) {
      return { checked: 0, seeded: 0, changed: 0, notified: 0, emailed: 0, certificationDays: 0, capped };
    }

    const mirror: Row[] = (await query(statements)).flat();
    const nowByCase = new Map<string, { status: string; isFinal: boolean; filedOn: string | null }>();
    for (const row of mirror) {
      const numKey = str(row.case_number);
      const status = str(row.current_status);
      if (!numKey || !status) continue;
      nowByCase.set(numKey, {
        status: canonicalStatus(status),
        isFinal: isFinalFlag(row.is_final),
        // Only a PERM's or a wage request's: an H-2A's number carries its job order's day, never its own.
        filedOn: ["perm", "pwd"].includes(programOf(numKey)) ? filingDayOnRecord(str(row.submitted_date), str(row.filing_date)) : null,
      });
    }

    let seeded = 0;
    let changed = 0;
    let notified = 0;
    let emailed = 0;

    for (const r of rows) {
      const current = nowByCase.get(r.caseNumber);
      // Not in the mirror: a recent filing legitimately sits outside it for
      // weeks. Not an error and not a change.
      if (!current) continue;

      // First sighting: establish the baseline, notify no one.
      if (r.liveStatus === undefined) {
        await ctx.runMutation(internal.appCaseWatch.seedLiveStatus, {
          caseId: r.caseId,
          status: current.status,
          isFinal: current.isFinal,
          ...(current.filedOn ? { filedOn: current.filedOn } : {}),
        });
        seeded += 1;
        continue;
      }

      // No change since we last recorded DOL's word on this case. One whose status was noted as it was added (myRoad's
      // noteDolStatus) still has its filing day to take.
      if (r.liveStatus === current.status) {
        if (r.wantsFiledDay && current.filedOn) {
          await ctx.runMutation(internal.appCaseWatch.recordFiledDay, { caseId: r.caseId, caseNumber: r.caseNumber, filedOn: current.filedOn });
        }
        continue;
      }

      const res = await ctx.runMutation(internal.appCaseWatch.recordLiveChange, {
        caseId: r.caseId,
        previousStatus: r.liveStatus,
        status: current.status,
        isFinal: current.isFinal,
        ...(current.filedOn ? { filedOn: current.filedOn } : {}),
        // A certification running out on its own clock is recorded and told to no one, as every case alert does
        // (convex/lib/caseWatchRules.ts).
        ...(isLapse(r.liveStatus, current.status) ? { quiet: true } : {}),
      });
      if (res.changed) changed += 1;
      if (res.notified) notified += 1;
      if (res.emailed) emailed += 1;
    }

    // A certified case with no certification day takes DOL's from its quarterly file, never the day this sweep saw
    // the move (convex/certificationFromDol.ts). Asked every run: the file lands a quarter late, and the day goes in at
    // the first run after it does. A failed read leaves the days empty, as they were, and tells the owner once a day.
    let certificationDays = 0;
    const asks = rows
      .filter((r) => r.wantsCertificationDay && isApproval(nowByCase.get(r.caseNumber)?.status ?? r.liveStatus ?? ""))
      .map((r) => ({ caseId: r.caseId, caseNumber: r.caseNumber }));
    if (asks.length > 0) {
      try {
        certificationDays = (await fillCertificationDays(ctx, asks)).filled;
      } catch (error) {
        log.error("DOL's certification days couldn't be read; left empty this run", {
          error: error instanceof Error ? error.message : String(error),
        });
        if (await ctx.runMutation(internal.systemErrors.claimDailyAlarm, { key: "appCaseWatch.certificationDays" })) {
          await recordError(ctx, "action", "appCaseWatch.certificationDays", error);
        }
      }
    }

    return { checked: rows.length, seeded, changed, notified, emailed, certificationDays, capped };
  },
});

/** Does this case still qualify for the watch? Guards every write against a race. */
function stillWatchable(caseDoc: Doc<"cases"> | null): caseDoc is Doc<"cases"> {
  return (
    caseDoc !== null &&
    caseDoc.deletedAt === undefined &&
    caseDoc.isSample !== true &&
    caseDoc.watchEnabled !== false
  );
}

/**
 * Record DOL's live status on a case as the baseline, silently.
 *
 * Idempotent: if a racing sweep already set this status, or the case stopped
 * qualifying between the read and the write, it does nothing. It never touches
 * `caseStatus` or `progressStatus`.
 */
export const seedLiveStatus = internalMutation({
  args: {
    caseId: v.id("cases"),
    status: v.string(),
    isFinal: v.boolean(),
    /** The day DOL's record says it was filed, when it holds one. */
    filedOn: v.optional(v.string()),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const caseDoc = await ctx.db.get(args.caseId);
    if (!stillWatchable(caseDoc)) return false;
    if (caseDoc.liveStatus === args.status) return false;
    // The baseline is invisible to the user, so it does NOT bump `updatedAt`:
    // that field drives "recent activity" and last-updated sorts, and the first
    // sweep would otherwise float every watched case to the top for no event.
    // A first look isn't a move: no change time, and none kept from a status the case no longer holds.
    await ctx.db.patch(args.caseId, {
      liveStatus: args.status,
      liveStatusSeenAt: Date.now(),
      liveStatusChangedAt: undefined,
      liveStatusIsFinal: args.isFinal,
      ...(args.filedOn ? { dolFiledOn: args.filedOn } : {}),
    });
    return true;
  },
});

/**
 * Record the day DOL's record says a watched number was filed, silently: no `updatedAt`, no notice. Nothing when the
 * case stopped qualifying, already holds a day, or has taken another number since the read.
 */
export const recordFiledDay = internalMutation({
  args: { caseId: v.id("cases"), caseNumber: v.string(), filedOn: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const caseDoc = await ctx.db.get(args.caseId);
    if (!stillWatchable(caseDoc) || caseDoc.dolFiledOn !== undefined || watchedNumberOf(caseDoc) !== args.caseNumber) return false;
    await ctx.db.patch(args.caseId, { dolFiledOn: args.filedOn });
    return true;
  },
});

/**
 * Record a real DOL status change: write it, raise an in-app notification, and
 * schedule an email by the user's preference.
 *
 * The write is conditional on the case still holding the old status (so two
 * sweeps racing notify once, keyed on the case's own field, which is the
 * dedup the plan asks for). The email is suppressed when the owner is ALSO a
 * confirmed public email subscriber on this same number — that path owns the
 * email, and the in-app notification still fires here. `caseStatus` and
 * `progressStatus` are never touched.
 */
export const recordLiveChange = internalMutation({
  args: {
    caseId: v.id("cases"),
    previousStatus: v.string(),
    status: v.string(),
    isFinal: v.boolean(),
    /** The day DOL's record says it was filed, when it holds one. */
    filedOn: v.optional(v.string()),
    /** Record the change and tell no one: a certification lapsing on its own clock. */
    quiet: v.optional(v.boolean()),
  },
  returns: v.object({
    changed: v.boolean(),
    notified: v.boolean(),
    emailed: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const caseDoc = await ctx.db.get(args.caseId);
    if (!stillWatchable(caseDoc)) return { changed: false, notified: false, emailed: false };
    // A racing sweep already recorded this status: do not notify twice.
    if (caseDoc.liveStatus === args.status) {
      return { changed: false, notified: false, emailed: false };
    }
    // The case no longer holds the status this change was read from: another run recorded a different move in
    // between. Announcing "X to Z" after "X to Y" would name a status the case had already left; the next sweep
    // reads the case afresh and reports "Y to Z" if DOL's status is still Z.
    if (caseDoc.liveStatus !== args.previousStatus) {
      return { changed: false, notified: false, emailed: false };
    }

    const now = Date.now();
    await ctx.db.patch(args.caseId, {
      liveStatus: args.status,
      liveStatusSeenAt: now,
      // A real move: for a case now at RFI ISSUED, the day its RFI clock starts (caseStepInputOf).
      liveStatusChangedAt: now,
      liveStatusIsFinal: args.isFinal,
      ...(args.filedOn ? { dolFiledOn: args.filedOn } : {}),
      updatedAt: now,
    });

    if (args.quiet === true) return { changed: true, notified: false, emailed: false };

    const watched = watchedNumberOf(caseDoc) ?? undefined;
    const ownerEmail = (await ctx.db.get(caseDoc.userId))?.email;
    const { emailed } = await raiseCaseNotice(ctx, caseDoc, {
      title: "DOL updated this case",
      message: `DOL's live status for ${caseDoc.employerName.trim() || "your case"} moved from ${args.previousStatus} to ${args.status}.`,
      previousStatus: args.previousStatus,
      newStatus: args.status,
      isFinal: args.isFinal,
      changeType: "stage",
      caseNumber: watched,
      // A public alert on the same number already mails this change.
      email: !ownerEmail || !(await hasPublicSubscription(ctx, ownerEmail, watched)),
      ...(args.isFinal ? { dolDecision: { decidedOn: dayDolActed(now) } } : {}),
    });
    // A decision DOL made well while the account watched earns the founder's note (convex/congratsNotes.ts).
    if (args.isFinal) {
      await queueSavedCaseNote(ctx, {
        caseId: caseDoc._id,
        userId: caseDoc.userId,
        caseNumber: watched,
        status: args.status,
        decidedAt: now,
      });
    }

    return { changed: true, notified: true, emailed };
  },
});

/**
 * Is this address already a confirmed, live public email subscriber on this
 * case number? Read by `by_email` (a handful of rows) and matched on the
 * normalised number, so the index key's own normalisation cannot cause a miss.
 */
async function hasPublicSubscription(
  ctx: MutationCtx,
  email: string,
  caseNumber: string | undefined,
): Promise<boolean> {
  if (!caseNumber) return false;
  const want = normaliseFlagCaseNumber(caseNumber)?.caseNumber;
  if (!want) return false;
  const subs = await ctx.db
    .query("caseStatusAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  return subs.some(
    (s) =>
      s.confirmedAt !== undefined &&
      s.unsubscribedAt === undefined &&
      s.caseClosedAt === undefined &&
      normaliseFlagCaseNumber(s.caseNumber)?.caseNumber === want,
  );
}
