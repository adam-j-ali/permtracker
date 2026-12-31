/**
 * A person's own USCIS account, saved to their PERM Tracker account: the one save path (`saveReads`), the consent
 * that must come first, and the switches that turn it off and delete what it saved. The rules are in
 * convex/lib/uscisAccountReads.ts.
 *
 * Two doors to the same path: the Chrome extension, by its session token's hash (convex/extensionLink.ts), and a
 * signed-in page on the site (`savePaste`), for the account reader when it saves. Neither has a second way in.
 *
 * Everything here refuses while Convex's `USCIS_ACCOUNT_READING` isn't "on".
 */
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { startReceiptAlert, accountEmail } from "./caseReceipts";
import { sessionNow } from "./lib/extensionSession";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { raiseCaseNotice } from "./lib/caseChangeNotice";
import {
  MAX_READS,
  MAX_SILENT,
  MAX_TYPED,
  OFFICE_FIELD,
  USCIS_READING_CONSENT_VERSION,
  USCIS_READING_VERSIONS,
  cleanRead,
  easternStamp,
  estimateNow,
  maskedReceipt,
  mergeEstimates,
  mergeNotices,
  mergeUpdates,
  newestStamp,
  noticesEnabled,
  officeFill,
  readingEnabled,
  silentOnFirstRead,
  silentUpdate,
  staleRead,
  typedUpdate,
  updateDays,
  type AccountEstimate,
} from "./lib/uscisAccountReads";
import { receiptsOfCase } from "./lib/caseReceipts";
import { eventFormOf, MAX_ACCOUNT_EVENTS } from "./lib/communityTimeline";
import { placeOnChosen, placeRead, type CaseLike } from "./lib/uscisAccountPlace";
import { updateLines } from "./lib/uscisAccountUpdates";
import { dropRetries } from "./lib/alertOutboxStore";
import { notificationRef } from "./lib/notificationHelpers";
import { openRoads } from "./lib/roadSwitches";
import { ACCOUNT_READING_SOURCE, stopReadingWatch } from "./lib/uscisWatchStore";
import { readUserCases } from "./lib/userCases";
import { addsRefusals, withoutDates } from "./lib/fillGuard";
import { longDate } from "./lib/months";
import { ordinal } from "./lib/format";
import { easternDay } from "./lib/time";

const result = v.object({ ok: v.boolean(), message: v.string() });
type Result = typeof result.type;

/** What a pasted save did with each receipt: the case it's on, or why it isn't on one yet. */
const placed = v.object({
  receipt: v.string(),
  form: v.union(v.string(), v.null()),
  caseId: v.union(v.id("cases"), v.null()),
  /** For a receipt the person picked a case for: that case can't take it. */
  refused: v.optional(v.union(v.literal("sample"), v.literal("form"), v.literal("taken"))),
});
type Placed = typeof placed.type;
const pasteResult = v.object({ ok: v.boolean(), message: v.string(), placed: v.optional(v.array(placed)) });

const NOT_OPEN: Result = { ok: false, message: "Reading your USCIS account isn't open yet." };
const SIGNED_OUT: Result = { ok: false, message: "This browser is signed out. Sign in again from the extension." };

const readArg = v.object({
  receipt: v.string(),
  form: v.optional(v.union(v.string(), v.null())),
  status: v.optional(v.union(v.string(), v.null())),
  receivedOn: v.optional(v.union(v.string(), v.null())),
  updates: v.array(v.object({ on: v.string(), code: v.optional(v.union(v.string(), v.null())) })),
  stamp: v.optional(v.union(v.string(), v.null())),
  notices: v.optional(v.array(v.object({ on: v.string(), title: v.string(), form: v.optional(v.union(v.string(), v.null())) }))),
  office: v.optional(v.union(v.string(), v.null())),
  estimate: v.optional(
    v.union(
      v.object({
        on: v.string(),
        days: v.optional(v.union(v.number(), v.null())),
        stepDays: v.optional(v.union(v.number(), v.null())),
        step: v.optional(v.union(v.string(), v.null())),
      }),
      v.null(),
    ),
  ),
  evidence: v.optional(v.union(v.object({ open: v.boolean(), dueOn: v.optional(v.union(v.string(), v.null())) }), v.null())),
});
type ReadArg = typeof readArg.type;

const open = () => readingEnabled(process.env.USCIS_ACCOUNT_READING);
/** Notices and the office are kept only while their own switch is on too (convex/lib/uscisAccountReads.ts). */
const noticesOn = () => open() && noticesEnabled(process.env.USCIS_ACCOUNT_NOTICES);
/** Saving a pasted account history to the person's own cases, on once its Privacy Policy line is live: PASTE_SAVE_OPEN=on. */
const pasteSaveOpen = () => process.env.PASTE_SAVE_OPEN === "on";
/**
 * The office a pasted receipt detail names, kept and filled into the case's field office like the extension's, only
 * once the Privacy Policy's line on saving a paste names it: PASTE_OFFICE_OPEN=on.
 */
const pasteOfficeOpen = () => pasteSaveOpen() && process.env.PASTE_OFFICE_OPEN === "on";

/**
 * What else a paste keeps, once the Privacy Policy's line on it is live (PASTE_ESTIMATE_OPEN=on): USCIS's own estimate,
 * each notice's title and date, and whether a request for evidence is open.
 */
const pasteDetailsOpen = () => pasteSaveOpen() && process.env.PASTE_ESTIMATE_OPEN === "on";
/** The estimate the extension reads, once the Privacy Policy's line on that is live: USCIS_ACCOUNT_ESTIMATE=on. Nothing else of `pasteDetailsOpen`. */
const extensionEstimateOn = () => open() && process.env.USCIS_ACCOUNT_ESTIMATE === "on";

/**
 * Putting a pasted receipt on a client's, a spouse's or a child's case the account holder picks, once the Privacy
 * Policy's line on saving a paste names those cases: PASTE_CLIENT_OPEN=on. A case that already holds the receipt needs
 * no picking.
 */
const pasteClientOpen = () => pasteSaveOpen() && process.env.PASTE_CLIENT_OPEN === "on";
/** Typing an update in by hand, on once the Privacy Policy names what it keeps: TYPED_UPDATES_OPEN=on. */
const typedOpen = () => process.env.TYPED_UPDATES_OPEN === "on";
const isOwnCase = (c: { ownRoad?: unknown; ownCase?: unknown }) => c.ownRoad === true || c.ownCase === true;

async function activeConsent(ctx: QueryCtx, userId: Id<"users">): Promise<Doc<"uscisReadingConsents"> | null> {
  const rows = await ctx.db
    .query("uscisReadingConsents")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .order("desc")
    .take(1);
  const row = rows[0];
  return row && row.offAt === undefined && USCIS_READING_VERSIONS.includes(row.version) ? row : null;
}

export async function readsOf(ctx: QueryCtx, userId: Id<"users">): Promise<Doc<"uscisAccountReads">[]> {
  return await ctx.db
    .query("uscisAccountReads")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(MAX_READS * 5);
}

// ============================================================================
// The one save path
// ============================================================================

/** An estimate as it's kept, with what it doesn't say as null. */
const keptEstimate = (e: { on: string; days?: number; stepDays?: number; step?: string }): AccountEstimate => ({
  on: e.on,
  days: e.days ?? null,
  stepDays: e.stepDays ?? null,
  step: e.step ?? null,
});

async function receiptAlertOn(ctx: QueryCtx, email: string, receipt: string): Promise<boolean> {
  const row = await ctx.db
    .query("uscisWatches")
    .withIndex("by_email_receipt", (q) => q.eq("email", email).eq("receipt", receipt))
    .first();
  return row?.confirmedAt !== undefined;
}

/**
 * Save what was read; a status that changed on a saved case raises that case's alert. `paste`: what the person pasted
 * into the account reader and chose to save to their own case (savePaste): pressing Save is their consent, so the
 * extension's reading switch and consent aren't asked. A paste keeps its office only while `pasteOfficeOpen`, and its
 * notices, USCIS's estimate and an open request for evidence only while `pasteDetailsOpen`.
 */
export async function saveReads(
  ctx: MutationCtx,
  userId: Id<"users">,
  raw: readonly ReadArg[],
  how: { paste?: boolean; chosen?: ReadonlyMap<string, Id<"cases">> } = {},
): Promise<typeof pasteResult.type> {
  if (!how.paste) {
    if (!open()) return NOT_OPEN;
    if (!(await activeConsent(ctx, userId))) return { ok: false, message: "Turn on reading your USCIS account first." };
  }
  if (raw.length > MAX_READS) return { ok: false, message: `One save carries ${MAX_READS} receipts at most.` };
  if (raw.some((r) => r.receipt.length > 20 || r.updates.length > 400 || (r.status?.length ?? 0) > 400 || (r.notices?.length ?? 0) > 200 || (r.notices ?? []).some((n) => n.title.length > 200) || (r.office?.length ?? 0) > 20 || (r.estimate?.step?.length ?? 0) > 200)) {
    return { ok: false, message: "That's more than a USCIS account sends." };
  }
  const keepNotices = how.paste ? pasteDetailsOpen() : noticesOn();
  const keepOffice = how.paste ? pasteOfficeOpen() : noticesOn();
  const keepEstimate = how.paste ? pasteDetailsOpen() : extensionEstimateOn();
  const keepEvidence = how.paste === true && pasteDetailsOpen();
  const reads = raw.flatMap((r) => {
    const c = cleanRead(r);
    return c ? [c] : [];
  });
  const { cases } = await readUserCases(ctx, userId, 1_000);
  const email = await accountEmail(ctx, userId);
  const live = cases.map((c) => ({ ...c, _id: c._id as string })) as Array<Doc<"cases"> & Record<string, unknown>>;
  const now = Date.now();
  const roadsOpen = openRoads();
  let changed = 0;
  let silentCount = 0;
  let officesFilled = 0;
  const placedOn: Placed[] = [];

  for (const read of reads) {
    const existing = await readOf(ctx, userId, read.receipt);
    // Older than the newest USCIS timestamp kept: its updates and notices join, nothing else it says replaces what's newer.
    const stale = staleRead(existing ?? null, read);
    const pick = how.chosen?.get(read.receipt);
    const picked = pick ? live.find((c) => c._id === pick && (isOwnCase(c) || pasteClientOpen())) : undefined;
    const auto = placeRead(read, live, roadsOpen);
    // A case that already holds the receipt is its case, whatever was picked.
    const isHeld = live.some((c) => receiptsOfCase(c as Record<string, string | undefined>).some((r) => r.receipt === read.receipt));
    const chosen = !isHeld && picked ? placeOnChosen(read, picked as unknown as CaseLike) : null;
    const refused = chosen?.kind === "refused" ? chosen.why : null;
    const place = chosen && chosen.kind !== "refused" ? chosen : pick && !isHeld ? ({ kind: "none" } as const) : auto;
    let caseId = existing?.caseId;
    let filled = existing?.filled ?? [];
    if (place.kind !== "none") caseId = place.caseId as Id<"cases">;
    if (place.kind === "fill") {
      const target = live.find((c) => c._id === place.caseId)!;
      // A date that contradicts the person's own would leave their case refusing their next save (lib/fillGuard.ts):
      // the receipt numbers go in, the dates stay theirs.
      const fields = addsRefusals(target, place.fields, easternDay()) ? withoutDates(place.fields) : place.fields;
      if (Object.keys(fields).length > 0) {
        await ctx.db.patch(caseId!, { ...fields, updatedAt: now });
        filled = [...new Set([...filled, ...Object.keys(fields)])];
        // A second receipt in the same save sees what this one filled.
        Object.assign(target, fields);
      }
    }
    // An I-485's office fills the case's field office by `officeFill`: never over what the person typed.
    if (keepOffice && read.office && caseId && !stale) {
      const caseDoc = await ctx.db.get(caseId);
      if (caseDoc && caseDoc.userId === userId && caseDoc.deletedAt === undefined && caseDoc.isSample !== true) {
        const to = officeFill(read, caseDoc[OFFICE_FIELD], existing ? { office: existing.office, filled } : null);
        if (to) {
          await ctx.db.patch(caseId, { [OFFICE_FIELD]: to, updatedAt: now });
          filled = [...new Set([...filled, OFFICE_FIELD])];
          officesFilled++;
        }
      }
    }
    const notices = keepNotices
      ? mergeNotices(
          (existing?.notices ?? []).map((n) => ({ on: n.on, title: n.title, form: n.form ?? null })),
          // A paste's line names a notice's title and date, nothing more of it.
          how.paste ? read.notices.map((n) => ({ ...n, form: null })) : read.notices,
        ).map((n) => ({ on: n.on, title: n.title, ...(n.form ? { form: n.form } : {}) }))
      : null;
    // A stale read's own values fill only what nothing newer has said.
    const newer = <T>(mine: T | null | undefined, kept: T | undefined): T | undefined => (stale ? kept ?? mine ?? undefined : mine ?? kept);
    const office = keepOffice ? newer(read.office, existing?.office) ?? null : null;

    const statusChanged = !stale && !!existing?.status && !!read.status && existing.status !== read.status;
    // A row holding typed updates alone hasn't been read yet.
    const readBefore = existing?.readAt ? existing : null;
    const silent = readBefore && !stale ? silentUpdate(readBefore, read) : null;
    // One that was already there when the person first saved the case: kept with the rest, never raised as news.
    const alreadySilent = silentOnFirstRead(readBefore, read);
    const updates = mergeUpdates(
      (existing?.updates ?? []).map((u) => ({ on: u.on, code: u.code ?? null })),
      read.updates,
    ).map((u) => ({ on: u.on, ...(u.code ? { code: u.code } : {}) }));
    const form = newer(read.form, existing?.form);
    const status = newer(read.status, existing?.status);
    const receivedOn = newer(read.receivedOn, existing?.receivedOn);
    const stamp = newestStamp(existing?.stamp, read.stamp);
    const estimates = keepEstimate && read.estimate ? mergeEstimates((existing?.estimates ?? []).map(keptEstimate), read.estimate) : null;
    const evidence = keepEvidence && read.evidence && !stale ? { open: read.evidence.open, ...(read.evidence.dueOn ? { dueOn: read.evidence.dueOn } : {}), on: easternDay(now) } : null;
    const row = {
      ...(form ? { form } : {}),
      ...(status ? { status } : {}),
      ...(receivedOn ? { receivedOn } : {}),
      updates,
      ...(caseId ? { caseId } : {}),
      ...(filled.length > 0 ? { filled } : {}),
      readAt: now,
      ...(how.paste ? {} : { extensionAt: now }),
      ...(statusChanged ? { previousStatus: existing!.status, changedAt: now } : {}),
      ...(stamp ? { stamp } : {}),
      ...(silent || alreadySilent ? { silentAt: [...(existing?.silentAt ?? []), (silent ?? alreadySilent)!].slice(-MAX_SILENT) } : {}),
      ...(notices && notices.length > 0 ? { notices } : {}),
      ...(office ? { office } : {}),
      ...(estimates
        ? {
            estimates: estimates.map((e) => ({
              on: e.on,
              ...(e.days !== null ? { days: e.days } : {}),
              ...(e.stepDays !== null ? { stepDays: e.stepDays } : {}),
              ...(e.step ? { step: e.step } : {}),
            })),
          }
        : {}),
      ...(evidence ? { evidence } : {}),
    };
    if (existing) await ctx.db.patch(existing._id, row);
    else await ctx.db.insert("uscisAccountReads", { userId, receipt: read.receipt, firstReadAt: now, ...row });
    placedOn.push({ receipt: read.receipt, form: read.form, caseId: caseId ?? null, ...(refused ? { refused } : {}) });
    // A receipt seen for the first time starts its receipt alert, the way a saved case's "Watch it" does: from then
    // on its changes come from our own checks of USCIS's public status page, with no account involved.
    if (!readBefore && email) await startReceiptAlert(ctx, userId, email, read.receipt, ACCOUNT_READING_SOURCE);

    if (statusChanged && caseId) {
      const caseDoc = await ctx.db.get(caseId);
      if (caseDoc && caseDoc.deletedAt === undefined && caseDoc.isSample !== true) {
        await raiseCaseNotice(ctx, caseDoc, {
          title: "Your USCIS account shows a change",
          message: `${ACCOUNT_NOTE_LEAD}${read.form ?? "the case"} ${maskedReceipt(read.receipt)} moved from ${existing!.status} to ${read.status}.`,
          previousStatus: existing!.status!,
          newStatus: read.status!,
          isFinal: false,
          changeType: "progress",
          // A receipt alert already emails this receipt's changes; the account's word then shows in the app only.
          email: !(email && (await receiptAlertOn(ctx, email, read.receipt))),
          ...(evidence?.open && evidence.dueOn ? { answerBy: evidence.dueOn } : {}),
        });
      }
      changed++;
    }
    if (silent && caseId) {
      const caseDoc = await ctx.db.get(caseId);
      if (caseDoc && caseDoc.deletedAt === undefined && caseDoc.isSample !== true) {
        await raiseCaseNotice(ctx, caseDoc, {
          title: "USCIS updated your case without a new notice",
          message: `${ACCOUNT_NOTE_LEAD}${read.form ?? "the case"} ${maskedReceipt(read.receipt)} was updated on ${how.paste ? longDate(easternDay(Date.parse(silent))) : easternStamp(silent)} with no new notice or status. It's the ${ordinal(silentNth(row, existing?.typed, silent))} silent update saved on this receipt. USCIS doesn't say what changed.`,
          opensAt: "updates",
          previousStatus: read.status ?? existing!.status ?? "",
          newStatus: read.status ?? existing!.status ?? "",
          isFinal: false,
          changeType: "progress",
          // Somebody pasting is looking at it now: the note stays in the app.
          email: !how.paste && !(email && (await receiptAlertOn(ctx, email, read.receipt))),
        });
      }
      silentCount++;
    }
  }
  const saved = reads.length === 1 ? "Saved 1 receipt to your account." : `Saved ${reads.length} receipts to your account.`;
  const moved = changed === 0 ? "" : ` ${changed === 1 ? "1 status" : `${changed} statuses`} changed.`;
  const quiet = silentCount === 0 ? "" : ` ${silentCount === 1 ? "1 silent update" : `${silentCount} silent updates`} found.`;
  const filledOffice = officesFilled === 0 ? "" : " Filled in your I-485's field office.";
  return { ok: true, message: `${saved}${moved}${quiet}${filledOffice}`, ...(how.paste ? { placed: placedOn } : {}) };
}

/** Which silent update on its receipt this one is, counting each one saved up to its day. */
function silentNth(
  row: { updates: { on: string; code?: string }[]; silentAt?: string[] },
  typed: { on: string; code?: string }[] | undefined,
  stamp: string,
): number {
  const day = easternDay(Date.parse(stamp));
  return updateLines({ updates: row.updates, silentAt: row.silentAt, typed }).filter((l) => l.silent && l.on <= day).length;
}

/** How every in-app note reading raises begins; what a delete finds them by. */
const ACCOUNT_NOTE_LEAD = "Your USCIS account shows ";

/**
 * The in-app notes reading raised for this account, with their emails: one not yet sent finds its note gone and stops
 * (notifications.isNotificationValid), one waiting to be retried is dropped here.
 */
async function deleteAccountNotes(ctx: MutationCtx, userId: Id<"users">, email: string | null): Promise<void> {
  const refs = new Set<string>();
  for await (const n of ctx.db.query("notifications").withIndex("by_user_id", (q) => q.eq("userId", userId))) {
    if (n.type !== "status_change" || !n.message.startsWith(ACCOUNT_NOTE_LEAD)) continue;
    refs.add(notificationRef(n._id));
    await ctx.db.delete(n._id);
  }
  if (email && refs.size > 0) await dropRetries(ctx, email, (r) => (r.refs ?? []).some((ref) => refs.has(ref)));
}

/**
 * Take back what reading saved: its rows, each saved-case field it filled that still holds what it put there, the
 * in-app notes it raised, and each receipt alert it started, with whatever was still waiting to go about either. An alert the person asked for themselves,
 * before or since, keeps going (convex/lib/uscisWatchStore.ts `stopReadingWatch`).
 */
async function deleteReads(ctx: MutationCtx, userId: Id<"users">): Promise<{ receipts: number; stopped: number; kept: number }> {
  // Every row, never a page of them: a delete that stops at a cap leaves saved receipts behind while saying it's done.
  const rows: Doc<"uscisAccountReads">[] = [];
  for await (const r of ctx.db.query("uscisAccountReads").withIndex("by_user", (q) => q.eq("userId", userId))) rows.push(r);
  const email = await accountEmail(ctx, userId);
  await deleteAccountNotes(ctx, userId, email);
  let stopped = 0;
  let kept = 0;
  for (const r of rows) {
    const alert = email ? await stopReadingWatch(ctx, email, r.receipt) : "none";
    if (alert === "stopped") stopped++;
    if (alert === "kept") kept++;
    if (r.caseId && r.filled && r.filled.length > 0) {
      const c = await ctx.db.get(r.caseId);
      if (c && c.userId === userId) {
        const back: Record<string, undefined> = {};
        for (const f of r.filled) {
          const now = (c as Record<string, unknown>)[f];
          // A receipt field goes back only while it still holds this receipt; a date only alongside it; the field
          // office only while it still holds the office this reading put there.
          const ours = f.endsWith("ReceiptNumber") ? r.receipt : f === OFFICE_FIELD ? r.office : r.receivedOn;
          if (ours !== undefined && now === ours) back[f] = undefined;
        }
        if (Object.keys(back).length > 0) await ctx.db.patch(c._id, back);
      }
    }
    // What the person typed in themselves isn't what reading saved: it stays.
    if (r.typed?.length) await ctx.db.replace(r._id, { userId, receipt: r.receipt, ...(r.form ? { form: r.form } : {}), updates: [], typed: r.typed, ...(r.caseId ? { caseId: r.caseId } : {}), firstReadAt: r.firstReadAt });
    else await ctx.db.delete(r._id);
  }
  return { receipts: rows.filter((r) => r.readAt !== undefined).length, stopped, kept };
}

/** What turning reading off says, with what a delete took and what it left running. */
async function offMessage(ctx: MutationCtx, userId: Id<"users">, deleteSaved: boolean): Promise<string> {
  if (!deleteSaved) return "Turned off.";
  const { receipts, stopped, kept } = await deleteReads(ctx, userId);
  const alerts = stopped === 0 ? "" : ` and ${stopped === 1 ? "1 email alert" : `${stopped} email alerts`} it started`;
  const theirs = kept === 0 ? "" : kept === 1 ? " The alert you turned on yourself keeps going." : ` The ${kept} alerts you turned on yourself keep going.`;
  return `Turned off, and deleted ${receipts === 1 ? "1 receipt" : `${receipts} receipts`} it saved${alerts}.${theirs}`;
}

async function turnOff(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  // Every yes still on, however long the history: the newest is the one that counts (activeConsent), and a page read
  // from the oldest end never reached it after enough turns on and off.
  const now = Date.now();
  for await (const r of ctx.db.query("uscisReadingConsents").withIndex("by_user", (q) => q.eq("userId", userId)).order("desc")) {
    if (r.offAt === undefined) await ctx.db.patch(r._id, { offAt: now });
  }
}

// ============================================================================
// What a person sees of it
// ============================================================================

export const readsValidator = v.object({
  open: v.boolean(),
  on: v.boolean(),
  consentVersion: v.string(),
  consentedAt: v.union(v.number(), v.null()),
  /** Reading while the tab is closed: on or off, and whether USCIS said signed in at its last check, and when. */
  background: v.boolean(),
  signedIn: v.union(v.boolean(), v.null()),
  sessionCheckedAt: v.union(v.number(), v.null()),
  reads: v.array(
    v.object({
      receipt: v.string(),
      form: v.union(v.string(), v.null()),
      status: v.union(v.string(), v.null()),
      previousStatus: v.union(v.string(), v.null()),
      lastUpdate: v.union(v.object({ on: v.string(), code: v.union(v.string(), v.null()) }), v.null()),
      updates: v.number(),
      readAt: v.number(),
      onCase: v.boolean(),
      caseId: v.union(v.id("cases"), v.null()),
    }),
  ),
});

/** When a receipt's account was last read, or its first update typed in. */
const savedAt = (r: Doc<"uscisAccountReads">): number => r.readAt ?? r.firstReadAt;

/** The person's reading state and what it saved, for the extension's popup and Settings. */
export async function readingFor(ctx: QueryCtx, userId: Id<"users">): Promise<typeof readsValidator.type> {
  const [consent, rows] = await Promise.all([activeConsent(ctx, userId), readsOf(ctx, userId)]);
  // The case each receipt is on now: a number added to a case after it was saved, or a case since deleted, counts.
  const cases = rows.length > 0 ? (await readUserCases(ctx, userId, 1_000)).cases : [];
  const holder = new Map<string, Id<"cases">>();
  for (const c of cases) for (const { receipt } of receiptsOfCase(c as unknown as Record<string, string | undefined>)) holder.set(receipt, c._id);
  const liveIds = new Set(cases.map((c) => c._id));
  const caseOf = (r: Doc<"uscisAccountReads">) => holder.get(r.receipt) ?? (r.caseId && liveIds.has(r.caseId) ? r.caseId : null);
  return {
    open: open(),
    on: open() && consent !== null,
    consentVersion: USCIS_READING_CONSENT_VERSION,
    consentedAt: consent?.consentedAt ?? null,
    background: consent?.background === true,
    signedIn: consent?.signedIn ?? null,
    sessionCheckedAt: consent?.sessionCheckedAt ?? null,
    reads: rows
      .sort((a, b) => savedAt(b) - savedAt(a))
      .map((r) => {
        const last = r.updates[r.updates.length - 1];
        return {
          receipt: r.receipt,
          form: r.form ?? null,
          status: r.status ?? null,
          previousStatus: r.previousStatus ?? null,
          lastUpdate: last ? { on: last.on, code: last.code ?? null } : null,
          updates: r.updates.length + (r.typed?.length ?? 0),
          readAt: savedAt(r),
          onCase: caseOf(r) !== null,
          caseId: caseOf(r),
        };
      }),
  };
}

// ============================================================================
// The extension's door, by its session token's hash
// ============================================================================

/** The yes: the consent line ticked in the extension, recorded with its version. */
export const consentFromExtension = mutation({
  args: { tokenHash: v.string(), version: v.string() },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    if (!open()) return NOT_OPEN;
    const session = await sessionNow(ctx, args.tokenHash);
    if (!session) return SIGNED_OUT;
    if (!USCIS_READING_VERSIONS.includes(args.version)) {
      return { ok: false, message: "This extension asks with old wording. Update it and try again." };
    }
    if (!(await activeConsent(ctx, session.userId))) {
      await turnOff(ctx, session.userId);
      await ctx.db.insert("uscisReadingConsents", { userId: session.userId, version: args.version, consentedAt: Date.now() });
    }
    return { ok: true, message: "Reading your USCIS account is on in this browser." };
  },
});

export const saveFromExtension = mutation({
  args: { tokenHash: v.string(), reads: v.array(readArg) },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    if (!open()) return NOT_OPEN;
    const session = await sessionNow(ctx, args.tokenHash);
    if (!session) return SIGNED_OUT;
    return await saveReads(ctx, session.userId, args.reads);
  },
});

/** Same answer within this long is not written again: a check every 10 minutes would otherwise write each time. */
const SESSION_REWRITE_MS = 60 * 60 * 1000;

/**
 * Reading while the tab is closed: the extension says whether it's on and whether USCIS said the person was signed in
 * at its last check, so Settings can show it. Kept on the active consent only; nothing when reading isn't on.
 */
export const sessionFromExtension = mutation({
  args: { tokenHash: v.string(), background: v.boolean(), signedIn: v.union(v.boolean(), v.null()) },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    if (!open()) return NOT_OPEN;
    const session = await sessionNow(ctx, args.tokenHash);
    if (!session) return SIGNED_OUT;
    const consent = await activeConsent(ctx, session.userId);
    if (!consent) return { ok: true, message: "Reading isn't on in this browser." };
    const now = Date.now();
    const same = consent.background === args.background && (consent.signedIn ?? null) === args.signedIn;
    if (!same || now - (consent.sessionCheckedAt ?? 0) >= SESSION_REWRITE_MS) {
      await ctx.db.patch(consent._id, { background: args.background, signedIn: args.signedIn, sessionCheckedAt: now });
    }
    return { ok: true, message: "Noted." };
  },
});

export const turnOffFromExtension = mutation({
  args: { tokenHash: v.string(), deleteSaved: v.boolean() },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    const session = await sessionNow(ctx, args.tokenHash);
    if (!session) return SIGNED_OUT;
    await turnOff(ctx, session.userId);
    return { ok: true, message: await offMessage(ctx, session.userId, args.deleteSaved) };
  },
});

// ============================================================================
// The site's door, signed in: Settings, and the account reader when it saves
// ============================================================================

export const mine = query({
  args: {},
  returns: v.union(readsValidator, v.null()),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    return userId ? await readingFor(ctx, userId) : null;
  },
});

/**
 * The notices the person's USCIS account lists, by the saved case each receipt sits on, for that case's road and
 * timeline (src/lib/uscis/accountNotices.ts places them). A notice that names no form of its own takes its receipt's.
 * Nothing while both doors' switches are off, and nothing of a receipt on no case.
 */
export const noticesMine = query({
  args: {},
  returns: v.array(
    v.object({
      caseId: v.id("cases"),
      notices: v.array(v.object({ on: v.string(), title: v.string(), form: v.union(v.string(), v.null()) })),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId || !(noticesOn() || pasteDetailsOpen())) return [];
    const byCase = new Map<Id<"cases">, { on: string; title: string; form: string | null }[]>();
    for (const r of await readsOf(ctx, userId)) {
      if (!r.caseId || !r.notices?.length) continue;
      const list = byCase.get(r.caseId) ?? [];
      list.push(...r.notices.map((n) => ({ on: n.on, title: n.title, form: n.form ?? r.form ?? null })));
      byCase.set(r.caseId, list);
    }
    return [...byCase].map(([caseId, notices]) => ({
      caseId,
      notices: notices.sort((a, b) => a.on.localeCompare(b.on) || a.title.localeCompare(b.title)),
    }));
  },
});

const updateLine = v.object({
  on: v.string(),
  code: v.union(v.string(), v.null()),
  meaning: v.string(),
  silent: v.boolean(),
  typed: v.optional(v.boolean()),
  todo: v.optional(v.string()),
});
/** USCIS's newest estimate for a receipt and how it moved since the one before (convex/lib/uscisAccountReads.ts `estimateNow`). */
const estimateLine = v.object({
  on: v.string(),
  days: v.union(v.number(), v.null()),
  stepDays: v.union(v.number(), v.null()),
  step: v.union(v.string(), v.null()),
  decisionOn: v.union(v.string(), v.null()),
  moved: v.union(v.object({ days: v.number(), since: v.string() }), v.null()),
});
/** A request for evidence open on the day it was read. */
const evidenceLine = v.object({ on: v.string(), dueOn: v.union(v.string(), v.null()) });

/**
 * Every receipt the person saved updates for, each as lines newest first (convex/lib/uscisAccountUpdates.ts), and
 * which ways in are open to add more. The case page and the timeline place each receipt's lines under the case field
 * that holds it (src/lib/uscis/accountUpdates.ts). What was saved shows whichever way it came in; nothing at all
 * signed out.
 */
export const updatesMine = query({
  args: {},
  returns: v.object({
    doors: v.object({ extension: v.boolean(), paste: v.boolean(), typed: v.boolean() }),
    receipts: v.array(
      v.object({ receipt: v.string(), lines: v.array(updateLine), readAt: v.optional(v.number()), estimate: v.optional(estimateLine), evidence: v.optional(evidenceLine) }),
    ),
  }),
  handler: async (ctx) => {
    const doors = { extension: open(), paste: pasteSaveOpen(), typed: typedOpen() };
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return { doors, receipts: [] };
    const receipts = (await readsOf(ctx, userId)).flatMap((r) => {
      const lines = updateLines(r);
      const estimate = estimateNow((r.estimates ?? []).map(keptEstimate));
      const evidence = r.evidence?.open ? { on: r.evidence.on, dueOn: r.evidence.dueOn ?? null } : null;
      if (lines.length === 0 && !estimate && !evidence) return [];
      return [{ receipt: r.receipt, lines, ...(r.readAt ? { readAt: r.readAt } : {}), ...(estimate ? { estimate } : {}), ...(evidence ? { evidence } : {}) }];
    });
    return { doors, receipts };
  },
});

/** The person's row for one receipt. */
const readOf = async (ctx: QueryCtx, userId: Id<"users">, receipt: string) =>
  await ctx.db
    .query("uscisAccountReads")
    .withIndex("by_user_receipt", (q) => q.eq("userId", userId).eq("receipt", receipt))
    .first();

/** An update the person saw in their USCIS account and types in: the day, and its code when it had one. It goes on a receipt their own case holds. */
export const addUpdate = mutation({
  args: { caseId: v.id("cases"), receipt: v.string(), on: v.string(), code: v.optional(v.string()) },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    if (!typedOpen()) return NOT_OPEN;
    const userId = await getCurrentUserIdOrNull(ctx);
    const c = userId ? await ctx.db.get(args.caseId) : null;
    if (!userId || !c || c.userId !== userId || c.deletedAt !== undefined || c.isSample === true) return { ok: false, message: "That case isn't in your account." };
    const held = receiptsOfCase(c).find((r) => r.receipt === args.receipt);
    if (!held) return { ok: false, message: "Save the receipt number on the case first." };
    const update = typedUpdate(args, easternDay());
    if ("problem" in update) return { ok: false, message: update.problem };
    const row = await readOf(ctx, userId, args.receipt);
    if (updateLines(row ?? { updates: [] }).some((l) => l.on === update.on && l.code === update.code)) return { ok: false, message: "That update is already here." };
    const kept = row?.typed ?? [];
    if (kept.length >= MAX_TYPED) return { ok: false, message: `That's ${MAX_TYPED} typed updates, the most one receipt keeps.` };
    const typed = [...kept, { on: update.on, ...(update.code ? { code: update.code } : {}) }].sort((a, b) => a.on.localeCompare(b.on));
    if (row) await ctx.db.patch(row._id, { typed });
    else await ctx.db.insert("uscisAccountReads", { userId, receipt: args.receipt, form: held.form, updates: [], typed, caseId: c._id, firstReadAt: Date.now() });
    return { ok: true, message: "Added." };
  },
});

/** Take back an update the person typed. One their account showed stays; a receipt left with nothing goes with it. */
export const removeUpdate = mutation({
  args: { receipt: v.string(), on: v.string(), code: v.optional(v.string()) },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    const userId = await getCurrentUserIdOrNull(ctx);
    const row = userId ? await readOf(ctx, userId, args.receipt) : null;
    if (!row) return { ok: false, message: "That update isn't here any more." };
    const typed = (row.typed ?? []).filter((u) => u.on !== args.on || (u.code ?? null) !== (args.code ?? null));
    if (typed.length === 0 && !row.readAt) await ctx.db.delete(row._id);
    else await ctx.db.patch(row._id, { typed: typed.length > 0 ? typed : undefined });
    return { ok: true, message: "Removed." };
  },
});

/**
 * The updates the Chrome extension saved for the receipts on the person's own case, for the timeline they share: each
 * one's day, form and code and nothing else, never the receipt number. The share form offers them behind a box that
 * starts unticked (src/components/community/ShareTimeline.tsx). Left out: what came from a paste (it has its own box and
 * its own line) and one on a form a timeline doesn't record. A silent update goes with its day and no code.
 *
 * Empty until the Privacy Policy names it: ACCOUNT_TIMELINE_OPEN=on.
 */
export const forTimeline = query({
  args: { caseId: v.id("cases") },
  returns: v.array(v.object({ on: v.string(), form: v.string(), code: v.optional(v.string()) })),
  handler: async (ctx, args) => {
    if (process.env.ACCOUNT_TIMELINE_OPEN !== "on") return [];
    const userId = await getCurrentUserIdOrNull(ctx);
    const c = userId ? await ctx.db.get(args.caseId) : null;
    if (!userId || !c || c.userId !== userId || c.deletedAt !== undefined || c.isSample === true || !isOwnCase(c)) return [];
    const held = new Set(receiptsOfCase(c).map((r) => r.receipt));
    return (await readsOf(ctx, userId))
      .flatMap((r) => {
        const form = eventFormOf(r.form);
        // The extension reads an account's whole list, so what's dated after its last reading came some other way.
        const until = r.extensionAt === undefined ? null : easternDay(r.extensionAt);
        if (!held.has(r.receipt) || !form || !until) return [];
        return updateDays({ updates: r.updates, silentAt: r.silentAt })
          .filter((u) => u.on <= until)
          .map((u) => ({ on: u.on, form, ...(u.code ? { code: u.code } : {}) }));
      })
      .sort((a, b) => a.on.localeCompare(b.on))
      .slice(-MAX_ACCOUNT_EVENTS);
  },
});

/** Whether the account reader may offer Save to my case. */
export const pasteSaveIsOpen = query({ args: {}, returns: v.boolean(), handler: async () => pasteSaveOpen() });

/** Whether a pasted receipt may be put on a client's case the account holder picks. */
export const pasteClientIsOpen = query({ args: {}, returns: v.boolean(), handler: async () => pasteClientOpen() });

/**
 * The account reader's Save to my case, signed in: each receipt's updates go to the case that holds it, or to the one
 * the person picked for it (`on`), and `placed` says where each one went.
 */
export const savePaste = mutation({
  args: { reads: v.array(readArg), on: v.optional(v.array(v.object({ receipt: v.string(), caseId: v.id("cases") }))) },
  returns: pasteResult,
  handler: async (ctx, args): Promise<typeof pasteResult.type> => {
    if (!pasteSaveOpen()) return { ok: false, message: "Saving a pasted history to your case isn't open yet." };
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return { ok: false, message: "Sign in to save these updates to your case." };
    if ((args.on?.length ?? 0) > MAX_READS) return { ok: false, message: `One save carries ${MAX_READS} receipts at most.` };
    return await saveReads(ctx, userId, args.reads, { paste: true, chosen: new Map((args.on ?? []).map((o) => [o.receipt, o.caseId])) });
  },
});

/** Settings: turn it off, and delete what it saved when asked. */
export const turnOffMine = mutation({
  args: { deleteSaved: v.boolean() },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return { ok: false, message: "Sign in first." };
    await turnOff(ctx, userId);
    return { ok: true, message: await offMessage(ctx, userId, args.deleteSaved) };
  },
});
