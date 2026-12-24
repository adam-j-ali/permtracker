/**
 * A case's visa status on State's page (CEAC), as the person who keeps the case saw it: one row per case, every change
 * kept. The rules are lib/visaLooks.ts; what each status means is lib/visaStatus.ts.
 *
 * Two ways in, one save (`keepLook`): the person picks the status on their case (`save`), or the Chrome extension reads
 * the result page they're looking at (`saveFromExtension`), which needs its own yes first (`consentFromExtension`).
 * State is never asked for anything from here.
 *
 * The row is apart from the case on purpose: the assistant, a case shared with a client and the public figures read the
 * case, so none of them sees it.
 *
 * Everything here answers empty or refuses while Convex's `VISA_STATUS_OPEN` isn't "on". Deleting always works.
 */
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { bumpOutcome } from "./lib/authOutcomes";
import { raiseCaseNotice } from "./lib/caseChangeNotice";
import { caseInSentence } from "./lib/caseLabel";
import { addDaysToISO } from "./lib/dateValidation";
import { sessionNow } from "./lib/extensionSession";
import { isNvcCaseNumber } from "./lib/perm/greenCard";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { MS_PER_DAY, easternDay } from "./lib/time";
import { readUserCases } from "./lib/userCases";
import { VISA_READING_CONSENT_VERSION } from "./lib/visaReadingConsent";
import { visaStatus, type VisaKind, type VisaStatusKey } from "./lib/visaStatus";
import {
  VISA_NOTES_A_DAY,
  VISA_NOTE_KINDS,
  lookRefusal,
  tightNumber,
  visaKindValidator,
  visaLookSource,
  visaLookValidator,
  visaStatusKeyValidator,
  visaStatusLabel,
  visaStatusOpen,
  withLook,
  withoutExtensionLooks,
  type VisaLook,
} from "./lib/visaLooks";

const NOT_OPEN = "Keeping a visa status isn't open yet.";
const SIGNED_OUT = "This browser is signed out. Sign in again from the extension.";
const UNKNOWN_STATUS = "State shows a status we don't know yet. Pick the closest one on your case.";
const NO_CASE = "That case isn't in this account.";
/** Cases one account's reads take, as the extension's account answer does. */
const CASES_READ = 1_000;
/** Cases offered when none holds the number on State's page. */
const CHOICES = 50;

const saved = v.object({ ok: v.boolean(), changed: v.boolean(), message: v.string() });
type Saved = typeof saved.type;
const refused = (message: string): Saved => ({ ok: false, changed: false, message });

const rowFields = {
  caseId: v.id("cases"),
  kind: visaKindValidator,
  status: visaStatusKeyValidator,
  statedOn: v.optional(v.string()),
  createdOn: v.optional(v.string()),
  checkedOn: v.string(),
  changedOn: v.string(),
  source: visaLookSource,
};

const rowOfCase = (ctx: QueryCtx, caseId: Id<"cases">) =>
  ctx.db
    .query("visaStatuses")
    .withIndex("by_case", (q) => q.eq("caseId", caseId))
    .first();

/** A live case of this account's, or null: someone else's reads exactly like a missing one. */
async function ownCase(ctx: QueryCtx, userId: Id<"users">, caseId: Id<"cases">): Promise<Doc<"cases"> | null> {
  const c = await ctx.db.get(caseId);
  return c && c.userId === userId && c.deletedAt === undefined ? c : null;
}

const summary = (r: Doc<"visaStatuses">) => ({
  caseId: r.caseId,
  kind: r.kind,
  status: r.status,
  ...(r.statedOn ? { statedOn: r.statedOn } : {}),
  ...(r.createdOn ? { createdOn: r.createdOn } : {}),
  checkedOn: r.checkedOn,
  changedOn: r.changedOn,
  source: r.source,
});

// ============================================================================
// The one save
// ============================================================================

/** Keep one look at a case; a status that changed since the last look raises the case's notice. */
async function keepLook(ctx: MutationCtx, caseDoc: Doc<"cases">, look: VisaLook, said: { kind?: VisaKind; createdOn?: string }): Promise<Saved> {
  const today = easternDay();
  const { createdOn } = said;
  const kept = await rowOfCase(ctx, caseDoc._id);
  const kind = said.kind ?? kept?.kind;
  if (!kind) return refused("Say which kind of visa it is: a green card or K visa, or any other.");
  const why = lookRefusal({ ...look, kind, ...(createdOn ? { createdOn } : {}) }, today, addDaysToISO(today, 1));
  if (why) return refused(why);
  if (caseDoc.isSample === true) return refused("The sample case can't keep a visa status. Add your own case first.");

  const next = withLook(kept, look);
  const row = { ...next, kind, createdOn: createdOn ?? kept?.createdOn, updatedAt: Date.now() };
  if (kept) {
    // Replaced whole, so a day the newest look doesn't have is cleared, never left from an older one.
    await ctx.db.replace(kept._id, { userId: caseDoc.userId, caseId: caseDoc._id, ...row });
  } else {
    await ctx.db.insert("visaStatuses", { userId: caseDoc.userId, caseId: caseDoc._id, ...row });
  }
  // Compared with the line before, so putting a slip right the same day is never told as a change from the slip.
  const before = next.history[next.history.length - 2];
  if (!kept || !before || kept.status === next.status || before.status === next.status) return { ok: true, changed: false, message: "Saved." };

  const from = visaStatusLabel(before.status);
  const to = visaStatusLabel(next.status);
  await raiseCaseNotice(ctx, caseDoc, {
    title: `Visa status is now ${to}`,
    message: `State's page shows ${to}. The last look on this case showed ${from}. Open the case to see what it means and what to do next.`,
    previousStatus: from,
    newStatus: to,
    isFinal: visaStatus(next.status)?.final === true,
    changeType: "progress",
    // Someone who just picked it on the case doesn't need an email saying so.
    email: look.source === "extension",
  });
  return { ok: true, changed: true, message: `Saved. It moved from ${from} to ${to}.` };
}

// ============================================================================
// The site, signed in
// ============================================================================

export const isOpen = query({ args: {}, returns: v.boolean(), handler: async () => visaStatusOpen() });

/** One case's row with its history, for the account that keeps the case. */
export const forCase = query({
  args: { caseId: v.id("cases") },
  returns: v.union(v.object({ ...rowFields, history: v.array(visaLookValidator) }), v.null()),
  handler: async (ctx, { caseId }) => {
    const userId = visaStatusOpen() ? await getCurrentUserIdOrNull(ctx) : null;
    if (!userId || !(await ownCase(ctx, userId, caseId))) return null;
    const row = await rowOfCase(ctx, caseId);
    return row ? { ...summary(row), history: row.history } : null;
  },
});

/** Every live case's row on the account, for a list. */
export const mine = query({
  args: {},
  returns: v.array(v.object(rowFields)),
  handler: async (ctx) => {
    const userId = visaStatusOpen() ? await getCurrentUserIdOrNull(ctx) : null;
    if (!userId) return [];
    const out = [];
    for await (const r of ctx.db.query("visaStatuses").withIndex("by_user", (q) => q.eq("userId", userId))) {
      if (await ownCase(ctx, userId, r.caseId)) out.push(summary(r));
    }
    return out;
  },
});

/**
 * The status the person picked on their case. `kind` is needed on a case's first save and kept after it; `checkedOn` is
 * the day they looked, today when left out.
 */
export const save = mutation({
  args: { caseId: v.id("cases"), kind: v.optional(visaKindValidator), status: visaStatusKeyValidator, statedOn: v.optional(v.string()), checkedOn: v.optional(v.string()) },
  returns: saved,
  handler: async (ctx, args): Promise<Saved> => {
    if (!visaStatusOpen()) return refused(NOT_OPEN);
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return refused("Sign in to save a visa status.");
    const c = await ownCase(ctx, userId, args.caseId);
    if (!c) return refused(NO_CASE);
    const look: VisaLook = { status: args.status, checkedOn: args.checkedOn ?? easternDay(), source: "typed", ...(args.statedOn ? { statedOn: args.statedOn } : {}) };
    return await keepLook(ctx, c, look, { kind: args.kind });
  },
});

/** Delete a case's visa status and its history. */
export const clear = mutation({
  args: { caseId: v.id("cases") },
  returns: v.null(),
  handler: async (ctx, { caseId }) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    const row = userId ? await rowOfCase(ctx, caseId) : null;
    if (row && row.userId === userId) await ctx.db.delete(row._id);
    return null;
  },
});

// ============================================================================
// The extension's reading: the yes, the read, and turning it off
// ============================================================================

async function activeConsent(ctx: QueryCtx, userId: Id<"users">): Promise<Doc<"visaReadingConsents"> | null> {
  const row = await ctx.db
    .query("visaReadingConsents")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .order("desc")
    .first();
  return row && row.offAt === undefined && row.version === VISA_READING_CONSENT_VERSION ? row : null;
}

async function turnOff(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  const now = Date.now();
  for await (const r of ctx.db.query("visaReadingConsents").withIndex("by_user", (q) => q.eq("userId", userId))) {
    if (r.offAt === undefined) await ctx.db.patch(r._id, { offAt: now });
  }
}

/** Take back what the extension read: its looks go, and what the person picked themselves stays. */
async function deleteReads(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  for await (const r of ctx.db.query("visaStatuses").withIndex("by_user", (q) => q.eq("userId", userId))) {
    if (!r.history.some((l) => l.source === "extension")) continue;
    const left = withoutExtensionLooks(r.history);
    // State's "case created" day only ever comes from the extension, so it goes too.
    if (left) await ctx.db.replace(r._id, { userId, caseId: r.caseId, kind: r.kind, ...left, updatedAt: Date.now() });
    else await ctx.db.delete(r._id);
  }
}

const offResult = v.object({ ok: v.boolean(), message: v.string() });

async function off(ctx: MutationCtx, userId: Id<"users">, deleteSaved: boolean): Promise<typeof offResult.type> {
  await turnOff(ctx, userId);
  if (deleteSaved) await deleteReads(ctx, userId);
  return { ok: true, message: deleteSaved ? "Turned off, and deleted what it saved." : "Turned off." };
}

export const readingValidator = v.object({
  open: v.boolean(),
  on: v.boolean(),
  consentVersion: v.string(),
  consentedAt: v.union(v.number(), v.null()),
});

/** Whether the extension may read State's result page for this account, for its popup and Settings. */
export async function visaReadingFor(ctx: QueryCtx, userId: Id<"users">): Promise<typeof readingValidator.type> {
  const consent = await activeConsent(ctx, userId);
  return { open: visaStatusOpen(), on: visaStatusOpen() && consent !== null, consentVersion: VISA_READING_CONSENT_VERSION, consentedAt: consent?.consentedAt ?? null };
}

/** The yes: the consent line ticked in the extension, recorded with its version. */
export const consentFromExtension = mutation({
  args: { tokenHash: v.string(), version: v.string() },
  returns: offResult,
  handler: async (ctx, args) => {
    if (!visaStatusOpen()) return { ok: false, message: NOT_OPEN };
    const session = await sessionNow(ctx, args.tokenHash);
    if (!session) return { ok: false, message: SIGNED_OUT };
    if (args.version !== VISA_READING_CONSENT_VERSION) return { ok: false, message: "This extension asks with old wording. Update it and try again." };
    if (!(await activeConsent(ctx, session.userId))) {
      await turnOff(ctx, session.userId);
      await ctx.db.insert("visaReadingConsents", { userId: session.userId, version: args.version, consentedAt: Date.now() });
    }
    return { ok: true, message: "Reading your visa status is on in this browser." };
  },
});

/**
 * One result page the person was looking at. It goes to the case they picked (`caseId`), else to the one case that
 * holds the number State's page printed; with none, or several (a family shares one number), nothing is saved and the
 * answer lists the cases to pick from. The number is only compared, never kept.
 */
export const saveFromExtension = mutation({
  args: {
    tokenHash: v.string(),
    status: v.string(),
    kind: v.optional(visaKindValidator),
    statedOn: v.optional(v.string()),
    createdOn: v.optional(v.string()),
    caseNumber: v.optional(v.string()),
    caseId: v.optional(v.string()),
  },
  returns: v.object({
    ok: v.boolean(),
    changed: v.boolean(),
    message: v.string(),
    choose: v.optional(v.array(v.object({ id: v.string(), label: v.string() }))),
  }),
  handler: async (ctx, args): Promise<Saved & { choose?: { id: string; label: string }[] }> => {
    if (!visaStatusOpen()) return refused(NOT_OPEN);
    const session = await sessionNow(ctx, args.tokenHash);
    if (!session) return refused(SIGNED_OUT);
    if (!(await activeConsent(ctx, session.userId))) return refused("Turn on reading your visa status first.");
    const status = visaStatus(args.status);
    if (!status) return refused(UNKNOWN_STATUS);
    const look: VisaLook = { status: status.key as VisaStatusKey, checkedOn: easternDay(), source: "extension", ...(args.statedOn ? { statedOn: args.statedOn } : {}) };

    if (args.caseId !== undefined) {
      const id = ctx.db.normalizeId("cases", args.caseId);
      const c = id ? await ownCase(ctx, session.userId, id) : null;
      return c ? await keepLook(ctx, c, look, { kind: args.kind, createdOn: args.createdOn }) : refused(NO_CASE);
    }
    const { cases } = await readUserCases(ctx, session.userId, CASES_READ);
    const live = cases.filter((c) => c.isSample !== true);
    const number = tightNumber(args.caseNumber);
    const holders = isNvcCaseNumber(number) ? live.filter((c) => tightNumber(c.nvcCaseNumber) === number) : [];
    if (holders.length === 1) {
      const c = await ownCase(ctx, session.userId, holders[0]!._id);
      return c ? await keepLook(ctx, c, look, { kind: args.kind, createdOn: args.createdOn }) : refused(NO_CASE);
    }
    const from = holders.length > 1 ? holders : live.filter((c) => c.caseStatus !== "closed");
    if (from.length === 0) return refused("Add your case on PERM Tracker first, then look again.");
    return {
      ok: true,
      changed: false,
      message: holders.length > 1 ? "More than one of your cases holds that number. Pick the one this is for." : "None of your cases holds that number. Pick the one this is for.",
      choose: from.slice(0, CHOICES).map((c) => ({ id: c._id as string, label: caseInSentence(c, "Your case") })),
    };
  },
});

/**
 * State's page wasn't what the extension reads (lib/visaLooks.ts VISA_PAGE_NOTES): one more in the day's count, a few a
 * day at most from one account. Past that it still answers ok, since the person has nothing to do about it.
 */
export const noteFromExtension = mutation({
  args: { tokenHash: v.string(), what: v.union(v.literal("unknown-status"), v.literal("layout")) },
  returns: offResult,
  handler: async (ctx, { tokenHash, what }) => {
    if (!visaStatusOpen()) return { ok: false, message: NOT_OPEN };
    const session = await sessionNow(ctx, tokenHash);
    if (!session) return { ok: false, message: SIGNED_OUT };
    if (!(await activeConsent(ctx, session.userId))) return { ok: false, message: "Turn on reading your visa status first." };
    const room = await checkAndRecordRateLimit(ctx, session.userId, "visa_page_note", { limit: VISA_NOTES_A_DAY, windowMs: MS_PER_DAY });
    if (room.allowed) await bumpOutcome(ctx, VISA_NOTE_KINDS[what]);
    return { ok: true, message: "Noted." };
  },
});

export const turnOffFromExtension = mutation({
  args: { tokenHash: v.string(), deleteSaved: v.boolean() },
  returns: offResult,
  handler: async (ctx, args) => {
    const session = await sessionNow(ctx, args.tokenHash);
    return session ? await off(ctx, session.userId, args.deleteSaved) : { ok: false, message: SIGNED_OUT };
  },
});

/** Settings: whether the extension's reading is on. */
export const readingMine = query({
  args: {},
  returns: v.union(readingValidator, v.null()),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    return userId ? await visaReadingFor(ctx, userId) : null;
  },
});

/** Settings: turn it off, and delete what it saved when asked. */
export const turnOffMine = mutation({
  args: { deleteSaved: v.boolean() },
  returns: offResult,
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    return userId ? await off(ctx, userId, args.deleteSaved) : { ok: false, message: "Sign in first." };
  },
});
