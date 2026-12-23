/**
 * The ETA 9089's certification day, filled from DOL's own record for a saved case DOL's live status calls CERTIFIED.
 *
 * The I-140 must be filed while the labor certification is valid, and its last day counts from the certification day
 * (the ETA 9089 expiration, convex/lib/perm). A case whose certification day is empty has that deadline nowhere: the
 * case page, the calendar, the deadline reminders and the weekly email all count from the day.
 *
 * ## Where the day comes from
 *
 * Only DOL's quarterly disclosure file (`perm_cases`): the row for that exact case number, certified, with its decision
 * date. The file's `certified` takes in DOL's "Certified" and "Certified-Expired" alike (the ingest's `norm_status`),
 * and either way the decision date is the day DOL certified the case. DOL's live service gives a status and no day.
 *
 * The day our sweep SAW the status move (`liveStatusChangedAt`, `perm_case_events`) is never used. It's the day of our
 * look, which is the day DOL acted or later (about one in five of September 2026's certifications was seen a day
 * after DOL's date, and a first look at an older case can come months after), and a certification day that's late
 * puts the I-140's last day after the real one.
 *
 * The file runs a quarter or more behind, so a case certified since the file's last quarter stays empty (the case page
 * asks for the day) until the next file is loaded. Every sweep looks again (convex/appCaseWatch.ts), so the day goes in
 * at the first sweep after the load.
 *
 * ## The same rules as any save
 *
 * A saved day that differs from the file's is never written over: the file's day is kept beside it
 * (`dolCertificationDate`), one notice says so, and the case page asks which to use (`settleCertificationDay`). Until
 * Dec 21 2026 the app itself saved the day the sweep saw, so a saved day can be later than DOL's, and with it the
 * I-140's last day.
 *
 * Only an empty day is written: never over a day the person typed, never on the sample case, a deleted case, a closed
 * one or one whose watch is switched off, and never when the day would draw a refusal the case didn't already have
 * (lib/fillGuard.ts, the rule every date filled in for the person keeps). The day goes through the save's own plan
 * (`planCaseUpdate` in convex/cases.ts): the expiration is worked out from it, and the stage follows the dates unless
 * it was set by hand. A filled day is marked `eta9089CertificationFrom: "dol"`, so the case can say where it came
 * from; a save that changes the day clears the mark.
 *
 * @module convex/certificationFromDol
 */

import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, mutation, type ActionCtx, type MutationCtx } from "./_generated/server";
import { normaliseFlagCaseNumber } from "../src/lib/flagCaseNumber";
import { isApproval } from "../src/lib/caseStatusVocabulary";
import { placeholders, query, type Statement } from "./lib/publicMirror";
import { planCaseUpdate } from "./cases";
import { verifyOwnership } from "./lib/auth";
import { raiseCaseNotice } from "./lib/caseChangeNotice";
import { longDate } from "./lib/months";
import { addsRefusals } from "./lib/fillGuard";
import { calculateI140FilingDeadline, isValidISODate } from "./lib/perm";
import { easternDay } from "./lib/time";
import { logUpdate } from "./lib/audit";
import { scheduleCalendarSync } from "./lib/calendarSyncHelpers";
import { recordError } from "./lib/errorRecording";
import { createLogger } from "./lib/logging";

const log = createLogger("certificationFromDol");

/** Case numbers per statement, as the sweep reads the status tables. */
const FILE_CHUNK = 200;

/** A saved case to look up: its id and its DOL number, normalised as the file keys its rows. */
export interface CertificationAsk {
  caseId: Id<"cases">;
  caseNumber: string;
}

/** A watched case as the sweep's read hands it over (convex/appCaseWatch.ts watchableCases). */
type WatchedRow = {
  caseId: Id<"cases">;
  caseNumber: string;
  liveStatus?: string;
  wantsCertificationDay: boolean;
};

/** What one fill did: wrote the day, left the case as it was, found the day would draw a new refusal, or kept DOL's day beside another saved one. */
const fillOutcome = v.union(v.literal("filled"), v.literal("kept"), v.literal("refused"), v.literal("differs"));
type FillOutcome = typeof fillOutcome.type;

/**
 * Whether a case may take its certification day from DOL's file now: a PERM number, DOL's live status CERTIFIED, the
 * day empty, and a case that's live, not the sample, not closed and still watching DOL.
 */
export function takesCertificationDay(c: Doc<"cases">): boolean {
  return !c.eta9089CertificationDate && readsCertificationDay(c);
}

/** Whether DOL's file is read for this case at all: the rule above, with a saved day that isn't DOL's own or settled by the person. */
export function readsCertificationDay(c: Doc<"cases">): boolean {
  if (c.deletedAt !== undefined || c.isSample === true || c.watchEnabled === false) return false;
  if (c.caseStatus === "closed") return false;
  if (c.eta9089CertificationDate && c.eta9089CertificationFrom) return false;
  if (!c.liveStatus || !isApproval(c.liveStatus)) return false;
  return normaliseFlagCaseNumber(c.caseNumber ?? "")?.program === "perm";
}

/**
 * DOL's certification day for each of these case numbers that its quarterly file holds as certified, keyed by number.
 * Reads `perm_cases` only, never the event log. A number the file doesn't hold is absent; a failed read throws.
 */
export async function certificationDaysInFile(caseNumbers: string[]): Promise<Map<string, string>> {
  const perm = [...new Set(caseNumbers)].filter((n) => normaliseFlagCaseNumber(n)?.program === "perm");
  const statements: Statement[] = [];
  for (let i = 0; i < perm.length; i += FILE_CHUNK) {
    const part = perm.slice(i, i + FILE_CHUNK);
    const marks = placeholders(part.length);
    if (!marks) continue;
    statements.push({
      // The + keeps SQLite on the case numbers: without it, it read every certified case for a handful of them.
      sql: `SELECT case_number, decision_date FROM perm_cases WHERE case_number IN (${marks}) AND +status = 'certified'`,
      args: part,
    });
  }
  const days = new Map<string, string>();
  if (statements.length === 0) return days;
  for (const row of (await query(statements)).flat()) {
    const caseNumber = typeof row.case_number === "string" ? row.case_number : null;
    const day = typeof row.decision_date === "string" ? row.decision_date.slice(0, 10) : null;
    if (caseNumber && day && isValidISODate(day)) days.set(caseNumber, day);
  }
  return days;
}

/** Looks the cases up in DOL's file and fills each one the file holds. A failed read throws before anything is written. */
export async function fillCertificationDays(
  ctx: ActionCtx,
  asks: CertificationAsk[],
): Promise<{ asked: number; inFile: number; filled: number }> {
  if (asks.length === 0) return { asked: 0, inFile: 0, filled: 0 };
  const days = await certificationDaysInFile(asks.map((a) => a.caseNumber));
  let inFile = 0;
  let filled = 0;
  for (const a of asks) {
    const day = days.get(a.caseNumber);
    if (!day) continue;
    inFile += 1;
    const outcome: FillOutcome = await ctx.runMutation(internal.certificationFromDol.fillCertificationDay, {
      caseId: a.caseId,
      caseNumber: a.caseNumber,
      day,
    });
    if (outcome === "filled") filled += 1;
  }
  return { asked: asks.length, inFile, filled };
}

/**
 * Writes DOL's certification day into one case, by the rules above. Idempotent: a case whose day is no longer empty,
 * or that stopped qualifying between the read and the write, is left as it is. A case holding another day keeps it,
 * with DOL's beside it and one notice.
 */
export const fillCertificationDay = internalMutation({
  args: { caseId: v.id("cases"), caseNumber: v.string(), day: v.string() },
  returns: fillOutcome,
  handler: async (ctx, args): Promise<FillOutcome> => {
    const c = await ctx.db.get(args.caseId);
    if (!c || !readsCertificationDay(c)) return "kept";
    // The number the file was read for is still the case's: a number changed in between is a different DOL case.
    if (normaliseFlagCaseNumber(c.caseNumber ?? "")?.caseNumber !== args.caseNumber) return "kept";
    if (!isValidISODate(args.day)) return "refused";
    if (!c.eta9089CertificationDate) return writeDolDay(ctx, c, args.day);

    if (c.eta9089CertificationDate === args.day) {
      if (c.dolCertificationDate !== undefined) await ctx.db.patch(c._id, { dolCertificationDate: undefined });
      return "kept";
    }
    // Once the I-140 is filed, the days it had to be filed in are over: nothing left to ask.
    if (c.i140FilingDate || c.i140ReceiptDate || c.i140ApprovalDate) return "kept";
    if (c.dolCertificationDate === args.day) return "differs";
    await ctx.db.patch(c._id, { dolCertificationDate: args.day });
    await raiseCaseNotice(ctx, c, {
      title: "DOL's certification day differs from yours",
      message:
        `DOL's record says it certified this case on ${longDate(args.day)}. The case has ${longDate(c.eta9089CertificationDate)}. ` +
        "The I-140 has to be filed within 180 days of DOL's day. Open the case to pick which day to use.",
      previousStatus: c.liveStatus ?? "",
      newStatus: c.liveStatus ?? "",
      isFinal: false,
      changeType: "progress",
      email: false,
    });
    return "differs";
  },
});

/** DOL's day written into the case through the save's own plan, or "refused" when it would draw a refusal the case didn't have. */
async function writeDolDay(ctx: MutationCtx, c: Doc<"cases">, day: string): Promise<"filled" | "refused"> {
  const plan = planCaseUpdate(c, { id: c._id, eta9089CertificationDate: day });
  // An expiration entered by hand stays unless DOL's day ends the 180 days sooner: the earlier last day is the safe one.
  const last = calculateI140FilingDeadline(day);
  const held = plan.fullCaseData.eta9089ExpirationDate;
  const dates = { eta9089CertificationDate: day, eta9089ExpirationDate: held && held < last ? held : last };
  if (addsRefusals(c, dates, easternDay())) {
    // The person's own dates stand; the case page still asks for the day.
    log.info("DOL's certification day would draw a refusal; left as it was", { resourceId: c._id });
    return "refused";
  }

  await ctx.db.patch(c._id, {
    ...dates,
    eta9089CertificationFrom: "dol" as const,
    dolCertificationDate: undefined,
    ...(plan.isOverridden
      ? {}
      : { caseStatus: plan.autoStatus.caseStatus, progressStatus: plan.autoStatus.progressStatus }),
    updatedAt: Date.now(),
  });

  const after = await ctx.db.get(c._id);
  if (after) {
    await logUpdate(ctx, "cases", c._id, c as Record<string, unknown>, after as Record<string, unknown>, undefined, c.userId);
  }
  // The I-140's last day is a deadline: the calendar follows it as it follows a saved one.
  if (c.calendarSyncEnabled !== false) {
    try {
      await scheduleCalendarSync(ctx, c.userId, c._id);
    } catch (error) {
      log.error("calendar sync not scheduled after DOL's certification day", {
        resourceId: c._id,
        error: error instanceof Error ? error.message : String(error),
      });
      await recordError(ctx, "mutation", "certificationFromDol.calendar", error, {
        userId: c.userId,
        resourceId: c._id.toString(),
      });
    }
  }
  return "filled";
}

/** The person's answer on the case page when DOL's day and theirs differ: take DOL's, or keep their own for good. */
export const settleCertificationDay = mutation({
  args: { id: v.id("cases"), use: v.union(v.literal("dol"), v.literal("own")) },
  returns: v.union(v.literal("filled"), v.literal("refused"), v.literal("kept")),
  handler: async (ctx, args): Promise<"filled" | "refused" | "kept"> => {
    const c = await ctx.db.get(args.id);
    await verifyOwnership(ctx, c, "case");
    const day = c!.dolCertificationDate;
    if (!day) return "kept";
    if (args.use === "dol") return writeDolDay(ctx, c!, day);
    await ctx.db.patch(args.id, { dolCertificationDate: undefined, eta9089CertificationFrom: "own" as const, updatedAt: Date.now() });
    return "kept";
  },
});

/** One case's ask, when it may take the day now; null otherwise. */
export const certificationAsk = internalQuery({
  args: { caseId: v.id("cases") },
  returns: v.union(v.null(), v.object({ caseNumber: v.string() })),
  handler: async (ctx, { caseId }) => {
    const c = await ctx.db.get(caseId);
    if (!c || !readsCertificationDay(c)) return null;
    const ref = normaliseFlagCaseNumber(c.caseNumber ?? "");
    return ref ? { caseNumber: ref.caseNumber } : null;
  },
});

/** One case, right after its status was noted as CERTIFIED (convex/myRoad.ts noteDolStatus). */
export const fillCaseFromDol = internalAction({
  args: { caseId: v.id("cases") },
  returns: v.union(fillOutcome, v.literal("not-in-file")),
  handler: async (ctx, { caseId }): Promise<FillOutcome | "not-in-file"> => {
    const ask = await ctx.runQuery(internal.certificationFromDol.certificationAsk, { caseId });
    if (!ask) return "kept";
    const { filled, inFile } = await fillCertificationDays(ctx, [{ caseId, caseNumber: ask.caseNumber }]);
    if (inFile === 0) return "not-in-file";
    return filled === 1 ? "filled" : "kept";
  },
});

/**
 * The pass over the cases already saved, run by hand once:
 * `npx convex run --prod certificationFromDol:backfillCertificationDays`.
 *
 * The same cases and the same step every sweep runs (convex/appCaseWatch.ts), so it can run any number of times: a
 * filled day is no longer empty, and nothing else is written. It reads the watched cases (capped as the watch is, and
 * says so), asks DOL's file 200 numbers a statement, and fills each case in its own transaction.
 */
export const backfillCertificationDays = internalAction({
  args: {},
  returns: v.object({
    watched: v.number(),
    asked: v.number(),
    inFile: v.number(),
    filled: v.number(),
    capped: v.boolean(),
  }),
  handler: async (
    ctx,
  ): Promise<{ watched: number; asked: number; inFile: number; filled: number; capped: boolean }> => {
    const { rows, capped }: { rows: WatchedRow[]; capped: boolean } = await ctx.runQuery(
      internal.appCaseWatch.watchableCases,
      {},
    );
    const asks = rows
      .filter((r) => r.wantsCertificationDay && r.liveStatus !== undefined && isApproval(r.liveStatus))
      .map((r) => ({ caseId: r.caseId, caseNumber: r.caseNumber }));
    const done = await fillCertificationDays(ctx, asks);
    return { watched: rows.length, ...done, capped };
  },
});
