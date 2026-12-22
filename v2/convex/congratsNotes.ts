/**
 * The founder's congratulations notes: who is due one, and what happened to each.
 *
 * Nothing here sends. Zoho's usage policy (Oct 13 2026) bars automated mail from Zoho Mail, and the owner wants
 * every note read before it goes, so a script on the owner's Mac asks `due` each weekday morning, a person reads
 * every note, sends the good ones from the press mailbox (scheduled about an hour out, so the owner can still
 * cancel one from Zoho's Outbox) and records each with `markScheduled`; `markSent` or `skip` close it. The rules
 * and the words are in convex/lib/congratsNote.ts.
 *
 *   npx convex run congratsNotes:due '{"now": <ms>}' --prod     who is due today, with each note's text
 *   npx convex run congratsNotes:status '{"today": "YYYY-MM-DD"}' --prod
 *
 * @module convex/congratsNotes
 */

import { sideOf } from "./lib/audience";
import { isOwnCaseMarked } from "./lib/clientCaseLinks";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { isEmailBlocked, isOwnTestAddress } from "./lib/emailBlocklist";
import { easternDay } from "./lib/time";
import {
  LOOK_BACK_MS,
  NOTES_FROM_MS,
  RECORDED_STATUS,
  composeNotes,
  dueOn,
  earnsNote,
  lateAfter,
  noteProgram,
  receiptGoodNews,
  recordedApprovals,
  stillRecorded,
} from "./lib/congratsNote";
import { watchedNumberOf } from "./lib/watchedNumber";

/** Live case alerts one run reads. Far above how many exist (436 rows on Oct 22 2026). */
const ALERTS_READ = 5000;
/** Notes one run hands back. */
const DUE_READ = 200;
function norm(email: string): string {
  return email.trim().toLowerCase();
}

/** True when the address already has a note for this case number, from any of the places a note comes from. */
async function noteForCase(ctx: MutationCtx, email: string, caseNumber: string): Promise<boolean> {
  const mine = await ctx.db
    .query("congratsNotes")
    .withIndex("by_email", (q) => q.eq("email", email))
    .take(50);
  return mine.some((n) => n.caseNumber === caseNumber);
}

/** Why this address gets no note for this case, or null when it may. */
async function addressBlocked(ctx: MutationCtx, row: { email: string }): Promise<string | null> {
  const email = norm(row.email);
  if (isOwnTestAddress(email)) return "the site's own address";
  if (isEmailBlocked(email)) return "on the blocklist";
  const optedOut = await ctx.db
    .query("congratsNoteOptOuts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();
  if (optedOut) return "asked not to be written to again";
  // A note still waiting doesn't block: this case joins it in the same email. One already scheduled or sent does.
  const before = await ctx.db
    .query("congratsNotes")
    .withIndex("by_email", (q) => q.eq("email", email))
    .take(20);
  if (before.some((n) => n.state === "scheduled" || n.state === "sent")) {
    return "already had a note (one per address)";
  }
  // The rounds sent by hand covered every good decision our alerts told before NOTES_FROM_MS.
  const watched = await ctx.db
    .query("caseStatusAlerts")
    .withIndex("by_email", (q) => q.eq("email", row.email))
    .take(100);
  const handRound = watched.some(
    (w) =>
      w.decidedAt !== undefined &&
      w.decidedAt < NOTES_FROM_MS &&
      w.lastAlertSentAt === w.decidedAt &&
      noteProgram(w.caseNumber, w.lastSeenStatus) !== null,
  );
  if (handRound) return "written to by hand in an earlier round";
  return null;
}

/**
 * A note for each receipt our alert told good news about: confirmed before the change, the status it told still the
 * receipt's newest and in the good group, inside the look-back. One per receipt; one per address across every kind
 * (addressBlocked).
 */
async function enqueueReceipts(ctx: MutationCtx, now: number): Promise<number> {
  let added = 0;
  let read = 0;
  for await (const w of ctx.db.query("uscisWatches")) {
    if (++read > ALERTS_READ) break;
    const toldAt = w.lastAlertedAt;
    if (w.confirmedAt === undefined || toldAt === undefined || !w.lastAlertedStatus) continue;
    if (toldAt < NOTES_FROM_MS || toldAt < now - LOOK_BACK_MS || w.confirmedAt >= toldAt) continue;
    const rec = await ctx.db.query("uscisReceipts").withIndex("by_receipt", (q) => q.eq("receipt", w.receipt)).first();
    if (!rec || rec.status !== w.lastAlertedStatus || !receiptGoodNews(rec.group, rec.status)) continue;
    const existing = await ctx.db
      .query("congratsNotes")
      .withIndex("by_watch", (q) => q.eq("watchId", w._id))
      .first();
    if (existing) continue;
    // The person typed this approval onto their saved case first: one note names the receipt once.
    if (await noteForCase(ctx, norm(w.email), w.receipt)) continue;
    const reason = await addressBlocked(ctx, w);
    await ctx.db.insert("congratsNotes", {
      watchId: w._id,
      email: norm(w.email),
      caseNumber: w.receipt,
      program: "receipt",
      ...(rec.form ? { form: rec.form } : {}),
      status: w.lastAlertedStatus,
      decidedAt: toldAt,
      dueOn: dueOn(toldAt),
      state: reason ? "skipped" : "due",
      ...(reason ? { reason } : {}),
      createdAt: now,
    });
    added += 1;
  }
  return added;
}

/** Record a row for every decided case that earned a note and has none yet. */
async function enqueue(ctx: MutationCtx, now: number): Promise<number> {
  let added = 0;
  let read = 0;
  for await (const row of ctx.db
    .query("caseStatusAlerts")
    .withIndex("by_alert_sweep", (q) => q.eq("unsubscribedAt", undefined).eq("caseClosedAt", undefined))) {
    if (++read > ALERTS_READ) break;
    const program = earnsNote(row, now);
    if (!program || row.decidedAt === undefined || !row.lastSeenStatus) continue;
    const decidedAt = row.decidedAt;
    const existing = await ctx.db
      .query("congratsNotes")
      .withIndex("by_alert", (q) => q.eq("alertId", row._id))
      .take(10);
    if (existing.some((n) => n.decidedAt === decidedAt)) continue;
    // The same case saved in the account told this decision first: one note names it once.
    if (await noteForCase(ctx, norm(row.email), row.caseNumber)) continue;
    const reason = await addressBlocked(ctx, row);
    await ctx.db.insert("congratsNotes", {
      alertId: row._id,
      email: norm(row.email),
      caseNumber: row.caseNumber,
      program,
      status: row.lastSeenStatus,
      decidedAt,
      dueOn: dueOn(decidedAt),
      state: reason ? "skipped" : "due",
      ...(reason ? { reason } : {}),
      createdAt: now,
    });
    added += 1;
  }
  return added;
}

/** Why a waiting note shouldn't go now, or null when it should. */
async function stale(ctx: MutationCtx, note: Doc<"congratsNotes">, today: string): Promise<string | null> {
  if (today > lateAfter(note.dueOn)) return "more than five business days late";
  if (note.source === "recorded") {
    const saved = note.caseId === undefined ? null : await ctx.db.get(note.caseId);
    if (!saved || saved.deletedAt !== undefined || saved.isSample === true) return "the saved case is gone";
    if (!stillRecorded(saved, note.caseNumber, note.decidedAt)) return "the approval was taken off the case";
    const out = await ctx.db
      .query("congratsNoteOptOuts")
      .withIndex("by_email", (q) => q.eq("email", note.email))
      .first();
    return out ? "asked not to be written to again" : null;
  }
  if (note.watchId !== undefined) {
    const w = await ctx.db.get(note.watchId);
    if (!w) return "the alert is gone";
    const rec = await ctx.db.query("uscisReceipts").withIndex("by_receipt", (q) => q.eq("receipt", w.receipt)).first();
    if (!rec || !receiptGoodNews(rec.group, rec.status)) return "the case moved again";
    const out = await ctx.db
      .query("congratsNoteOptOuts")
      .withIndex("by_email", (q) => q.eq("email", note.email))
      .first();
    return out ? "asked not to be written to again" : null;
  }
  if (note.caseId !== undefined) {
    const saved = await ctx.db.get(note.caseId);
    if (!saved || saved.deletedAt !== undefined || saved.isSample === true) return "the saved case is gone";
    if (saved.liveStatusSeenAt !== note.decidedAt) return "the case moved again";
    if (noteProgram(watchedNumberOf(saved) ?? "", saved.liveStatus) !== note.program) return "the status changed";
    const out = await ctx.db
      .query("congratsNoteOptOuts")
      .withIndex("by_email", (q) => q.eq("email", note.email))
      .first();
    return out ? "asked not to be written to again" : null;
  }
  if (note.alertId === undefined) return "the alert is gone";
  const alert = await ctx.db.get(note.alertId);
  if (!alert) return "the alert is gone";
  if (alert.unsubscribedAt !== undefined) return "unsubscribed from the alert";
  if (alert.decidedAt !== note.decidedAt) return "the case moved again";
  if (noteProgram(alert.caseNumber, alert.lastSeenStatus) !== note.program) return "the status changed";
  const optedOut = await ctx.db
    .query("congratsNoteOptOuts")
    .withIndex("by_email", (q) => q.eq("email", note.email))
    .first();
  if (optedOut) return "asked not to be written to again";
  return null;
}

/**
 * A note for a case saved in an account, the moment the saved-case watch records DOL deciding it well
 * (`appCaseWatch.recordLiveChange`, which only ever sees a change from a status it already held, so the account was
 * watching before DOL decided). Any account, however many cases it holds, and once per address across every kind of
 * note, as the alerts' notes are.
 */
export async function queueSavedCaseNote(
  ctx: MutationCtx,
  c: { caseId: Id<"cases">; userId: Id<"users">; caseNumber: string | undefined; status: string; decidedAt: number },
): Promise<boolean> {
  if (!c.caseNumber || c.decidedAt < NOTES_FROM_MS) return false;
  const program = noteProgram(c.caseNumber, c.status);
  if (!program) return false;
  const user = await ctx.db.get(c.userId);
  if (!user || user.deletedAt !== undefined || !user.email) return false;
  const email = norm(user.email);
  const had = await ctx.db
    .query("congratsNotes")
    .withIndex("by_case", (q) => q.eq("caseId", c.caseId))
    .take(10);
  if (had.some((n) => n.decidedAt === c.decidedAt)) return false;
  // The same number's public alert told this decision first: one note names it once.
  if (await noteForCase(ctx, email, c.caseNumber)) return false;
  const reason = await addressBlocked(ctx, { email });
  await ctx.db.insert("congratsNotes", {
    caseId: c.caseId,
    email,
    caseNumber: c.caseNumber,
    program,
    status: c.status,
    decidedAt: c.decidedAt,
    dueOn: dueOn(c.decidedAt),
    state: reason ? "skipped" : "due",
    ...(reason ? { reason } : {}),
    createdAt: c.decidedAt,
  });
  return reason === null;
}

/**
 * A note for each USCIS approval a save typed onto a saved case (`recordedApprovals`: an approval date that was empty
 * and now holds a day inside the look-back, beside the step's receipt number). A receipt whose alert is off is never
 * checked, so this is how we hear of its approval at all. Never the sample case. One note names a receipt once at an
 * address, whichever way it came first, and one per address across every kind (addressBlocked). Due two business days
 * after the person told us, so an approval typed in a week late isn't already past its day; `decidedAt` keeps the
 * approval's own day.
 */
export async function queueRecordedApprovals(
  ctx: MutationCtx,
  before: Doc<"cases"> | null,
  after: Doc<"cases">,
  now: number,
): Promise<number> {
  if (after.isSample === true || after.deletedAt !== undefined) return 0;
  const approvals = recordedApprovals(before, after, now);
  if (approvals.length === 0) return 0;
  const user = await ctx.db.get(after.userId);
  if (!user || user.deletedAt !== undefined || !user.email) return 0;
  // The note says "your I-485": only a case the account holder waits on (the waiting side, or a case marked as their
  // own road or household's), never a client's case typed in by the person managing it.
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", after.userId))
    .first();
  if (sideOf(profile) !== "waiting" && !isOwnCaseMarked(after)) return 0;
  const email = norm(user.email);
  let queued = 0;
  for (const a of approvals) {
    if (await noteForCase(ctx, email, a.receipt)) continue;
    const reason = await addressBlocked(ctx, { email });
    await ctx.db.insert("congratsNotes", {
      caseId: after._id,
      source: "recorded",
      email,
      caseNumber: a.receipt,
      program: "receipt",
      form: a.form,
      status: RECORDED_STATUS,
      decidedAt: a.decidedAt,
      dueOn: dueOn(now),
      state: reason ? "skipped" : "due",
      ...(reason ? { reason } : {}),
      createdAt: now,
    });
    if (!reason) queued += 1;
  }
  return queued;
}

const program = v.union(v.literal("perm"), v.literal("lca"), v.literal("pwd"), v.literal("receipt"));

/**
 * One email: every case this address is owed a note for. `id`, `caseNumber`, `program` and `status` describe the
 * first case; `ids` and `cases` hold all of them, and every id is recorded when the email is scheduled.
 */
const dueNote = v.object({
  id: v.id("congratsNotes"),
  ids: v.array(v.id("congratsNotes")),
  email: v.string(),
  caseNumber: v.string(),
  program,
  status: v.string(),
  cases: v.array(v.object({ caseNumber: v.string(), program, status: v.string(), form: v.optional(v.string()) })),
  decidedOn: v.string(),
  dueOn: v.string(),
  subject: v.string(),
  body: v.string(),
});

/**
 * Today's notes: records any newly earned ones, closes the ones that went stale, and hands back one email per
 * address with a note due today or earlier, naming every case that address is still owed a note for (a later
 * case's note rides along rather than wait for a day that would come after this email). A mutation because it
 * writes the record; `now` is passed in so a run can be repeated and tested.
 */
export const due = internalMutation({
  args: { now: v.number() },
  returns: v.object({ added: v.number(), dropped: v.number(), notes: v.array(dueNote) }),
  handler: async (ctx, args) => {
    const added = (await enqueue(ctx, args.now)) + (await enqueueReceipts(ctx, args.now));
    const today = easternDay(args.now);
    const waiting = await ctx.db
      .query("congratsNotes")
      .withIndex("by_state_due", (q) => q.eq("state", "due").lte("dueOn", today))
      .take(DUE_READ);
    let dropped = 0;
    const byEmail = new Map<string, Array<Doc<"congratsNotes">>>();
    const keep = async (note: Doc<"congratsNotes">): Promise<boolean> => {
      const why = await stale(ctx, note, today);
      if (!why) return true;
      await ctx.db.patch(note._id, { state: "skipped", reason: why });
      dropped += 1;
      return false;
    };
    for (const note of waiting) {
      if (!(await keep(note))) continue;
      const group = byEmail.get(note.email) ?? [];
      group.push(note);
      byEmail.set(note.email, group);
    }
    for (const [email, group] of byEmail) {
      const later = await ctx.db
        .query("congratsNotes")
        .withIndex("by_email", (q) => q.eq("email", email))
        .take(20);
      for (const note of later) {
        if (note.state === "due" && note.dueOn > today && (await keep(note))) group.push(note);
      }
      group.sort((a, b) => a.decidedAt - b.decidedAt || a.caseNumber.localeCompare(b.caseNumber));
    }
    const notes = [...byEmail.values()].map((group) => {
      const firstNote = group[0]!;
      const { subject, body } = composeNotes(
        group.map((n) => ({
          program: n.program,
          caseNumber: n.caseNumber,
          form: n.form,
          status: n.status,
          ...(n.source === "recorded" ? { recorded: true } : {}),
        })),
      );
      return {
        id: firstNote._id,
        ids: group.map((n) => n._id),
        email: firstNote.email,
        caseNumber: firstNote.caseNumber,
        program: firstNote.program,
        status: firstNote.status,
        cases: group.map((n) => ({ caseNumber: n.caseNumber, program: n.program, status: n.status, ...(n.form ? { form: n.form } : {}) })),
        decidedOn: easternDay(firstNote.decidedAt),
        dueOn: group.reduce((d, n) => (n.dueOn < d ? n.dueOn : d), firstNote.dueOn),
        subject,
        body,
      };
    });
    return { added, dropped, notes };
  },
});

/** The note is in Zoho's Outbox. Only a waiting note can be scheduled, so a second run can't record it twice. */
export const markScheduled = internalMutation({
  args: { id: v.id("congratsNotes"), zohoMessageId: v.string(), scheduledFor: v.string(), now: v.number() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const note = await ctx.db.get(args.id);
    if (!note || note.state !== "due") return false;
    await ctx.db.patch(args.id, {
      state: "scheduled",
      zohoMessageId: args.zohoMessageId,
      scheduledFor: args.scheduledFor,
      scheduledAt: args.now,
    });
    return true;
  },
});

/** Zoho sent it (it's in Sent, gone from the Outbox). */
export const markSent = internalMutation({
  args: { id: v.id("congratsNotes"), now: v.number() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const note = await ctx.db.get(args.id);
    if (!note || note.state !== "scheduled") return false;
    await ctx.db.patch(args.id, { state: "sent", sentAt: args.now });
    return true;
  },
});

/** Not sending this one: held by the person reading it, or cancelled from the Outbox. */
export const skip = internalMutation({
  args: { id: v.id("congratsNotes"), reason: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const note = await ctx.db.get(args.id);
    if (!note || note.state === "sent" || note.state === "skipped") return false;
    await ctx.db.patch(args.id, { state: "skipped", reason: args.reason.slice(0, 300) });
    return true;
  },
});

/**
 * Let a held note go: back to waiting, or, when it was already put in Zoho's Outbox by hand (the Zoho message id
 * given), recorded as scheduled so the sent check finds it. Refused for a note that isn't held, for an address that
 * opted out, and for an address that already has a note scheduled or sent, so nobody is written to twice.
 */
export const unhold = internalMutation({
  args: {
    id: v.id("congratsNotes"),
    zohoMessageId: v.optional(v.string()),
    scheduledFor: v.optional(v.string()),
    now: v.number(),
  },
  returns: v.union(
    v.literal("due"),
    v.literal("scheduled"),
    v.literal("refused: not held"),
    v.literal("refused: opted out"),
    v.literal("refused: already written to"),
  ),
  handler: async (ctx, args) => {
    const note = await ctx.db.get(args.id);
    if (!note || note.state !== "skipped") return "refused: not held";
    const email = norm(note.email);
    const optedOut = await ctx.db
      .query("congratsNoteOptOuts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (optedOut) return "refused: opted out";
    const others = await ctx.db
      .query("congratsNotes")
      .withIndex("by_email", (q) => q.eq("email", email))
      .take(50);
    if (others.some((n) => n._id !== note._id && (n.state === "scheduled" || n.state === "sent"))) {
      return "refused: already written to";
    }
    if (args.zohoMessageId && args.scheduledFor) {
      await ctx.db.patch(args.id, {
        state: "scheduled",
        reason: undefined,
        zohoMessageId: args.zohoMessageId,
        scheduledFor: args.scheduledFor,
        scheduledAt: args.now,
      });
      return "scheduled";
    }
    await ctx.db.patch(args.id, { state: "due", reason: undefined });
    return "due";
  },
});

/** "If you'd rather I didn't write again": never another note to this address, and none still waiting. */
export const optOut = internalMutation({
  args: { email: v.string(), note: v.optional(v.string()), now: v.number() },
  returns: v.object({ recorded: v.boolean(), dropped: v.number() }),
  handler: async (ctx, args) => {
    const email = norm(args.email);
    const existing = await ctx.db
      .query("congratsNoteOptOuts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (!existing) {
      await ctx.db.insert("congratsNoteOptOuts", {
        email,
        at: args.now,
        ...(args.note ? { note: args.note.slice(0, 300) } : {}),
      });
    }
    let dropped = 0;
    for (const n of await ctx.db
      .query("congratsNotes")
      .withIndex("by_email", (q) => q.eq("email", email))
      .take(50)) {
      if (n.state === "due") {
        await ctx.db.patch(n._id, { state: "skipped", reason: "asked not to be written to again" });
        dropped += 1;
      }
    }
    return { recorded: !existing, dropped };
  },
});

/** Counts by state, the notes waiting in Zoho (for the sent check), and what falls due next. No addresses. */
export const status = internalQuery({
  args: { today: v.string() },
  returns: v.object({
    counts: v.record(v.string(), v.number()),
    scheduled: v.array(
      v.object({ id: v.id("congratsNotes"), zohoMessageId: v.string(), scheduledFor: v.string() }),
    ),
    upcoming: v.array(v.object({ dueOn: v.string(), program: v.string() })),
  }),
  handler: async (ctx, args) => {
    const counts: Record<string, number> = {};
    for (const state of ["due", "scheduled", "sent", "skipped"] as const) {
      const rows = await ctx.db
        .query("congratsNotes")
        .withIndex("by_state_due", (q) => q.eq("state", state))
        .take(2000);
      counts[state] = rows.length;
    }
    const scheduled = (
      await ctx.db
        .query("congratsNotes")
        .withIndex("by_state_due", (q) => q.eq("state", "scheduled"))
        .take(500)
    ).map((n) => ({ id: n._id, zohoMessageId: n.zohoMessageId ?? "", scheduledFor: n.scheduledFor ?? "" }));
    const upcoming = (
      await ctx.db
        .query("congratsNotes")
        .withIndex("by_state_due", (q) => q.eq("state", "due").gt("dueOn", args.today))
        .take(200)
    ).map((n) => ({ dueOn: n.dueOn, program: n.program }));
    return { counts, scheduled, upcoming };
  },
});
