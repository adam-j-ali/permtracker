/**
 * A case one account keeps for a client, shared with the client's own account to read. There's no firm account type:
 * any account may share a case it keeps. The Privacy Policy's section 2 describes it (CLIENT_LINK_OPEN,
 * policy-covers-switches.test.ts).
 *
 * INVITING. The owner types the client's address on the case (`invite`, an action: the key needs real randomness,
 * which queries and mutations don't have). Checks run in this order in `admitInvite`, and nothing is written or sent
 * until all pass, except the charge in step 6 (v2/CLAUDE.md, "Charge a budget before the side effect it guards"):
 *
 * 1. the switch, and the address's shape (length first, then the pattern: normaliseRecipientEmail);
 * 2. the case is the caller's, live, and not the sample case; and when it's the person's own (an account on the waiting
 *    side, or a case marked as their road or their household's: isOwnCaseMarked), OWN_CASE_SHARING_OPEN is on and the
 *    case is one they may share (ownShareRefusal);
 * 3. the address isn't the account's own, and the account's own address is confirmed;
 * 4. the case holds fewer than LIVE_LINKS_PER_CASE links invited or accepted, none of them to this address;
 * 5. (the action) the key is made and only its hash is passed on;
 * 6. the account's daily cap (CLIENT_INVITES_PER_ACCOUNT), CHARGED for this try whatever comes next, so the blocklist
 *    can't be read by trying addresses;
 * 7. the shared daily pool (BUDGETS.clientInvite) and the day's public ceiling, read without charging, so a full pool
 *    answers before the address is looked at; a refusal is counted for the admin panel and nothing is queued;
 * 8. the address isn't blocked (CANT_INVITE);
 * 9. then the pool is charged and the row written as "invited", with the key's hash and an expiry INVITE_DAYS on.
 *
 * Then the action sends the one email itself, through sendOrQueue with `noQueue`, so the key never waits in the retry
 * queue: a send that fails marks the row, and the owner's card offers to send it again. Sending again (`resend`) makes a
 * new key, so the first link stops working, and is allowed once (SENDS_PER_INVITATION), under the same cap and pool.
 *
 * A PERSON'S OWN CASE. The same invitation, from the person whose case it is to someone they choose (their attorney, a
 * family member), behind its own switch (OWN_CASE_SHARING_OPEN, lib/clientCaseLinks.ts) until the Privacy Policy
 * describes it. Its row is marked `ownShare`; every check above and below holds for it unchanged, its email says the
 * case is the sender's own, and while the switch is off its link opens nothing and a second send is refused.
 *
 * ACCEPTING. The email's link opens /cases/shared/accept with the key after the `#`, which no browser sends to a
 * server. The page is signed-in (sign-up first, for someone without an account; the sign-in pages carry the key back).
 * Opening it reads the invitation (`invitation`, a query: it changes nothing); only its Accept button accepts
 * (`accept`). Refused: a key that isn't one, an expired or ended invitation, one another account accepted, and the
 * owner's own account. Decline (`decline`) ends it with one click.
 *
 * WHAT THE CLIENT READS. `sharedWithMe` lists the accepted links; `sharedCase` reads one case through its link,
 * checking the link names the caller as its client, never the owner's id. It returns only clientCaseView's fields. The
 * case's own functions (cases.get, cases.update and the rest) check the case's owner, so they refuse the client: the
 * view is read-only by construction. The client may turn on the case's DOL status alert (`setAlerts`), the one a
 * signed-in person gets for their own case (watchCaseForUser), sent to their own address.
 *
 * WHAT THE OWNER SEES. `forCase` gives each link's state: the address it typed, when it was sent, and whether and when
 * it was accepted or ended. Never the client's account, name or address. One thing more once the client chooses it, while
 * FIRM_SEES_ACCOUNT_OPEN is on: what their USCIS account shows for this case's own receipts (lib/accountBesideFirm.ts).
 * And a date the client suggests for a step the case has none for, while CLIENT_SUGGESTS_OPEN is on (suggestedDates.ts).
 *
 * ENDING. The owner's `end` deletes the row. The client's `leave` (or `decline`) erases the address, the key and the
 * client from it, and the row stays ENDED_KEEP_DAYS so the owner's card says it ended. Either way the case leaves the
 * client's account at once, and the alert the client turned on through the link stops (lib/clientCaseLinkStore.ts). An
 * invitation nobody accepted ends INVITE_DAYS on (`expireLinks`, the daily retention run). Deleting the case or either
 * account ends every link (lib/deletion.ts).
 *
 * @module
 */
import { ConvexError, v, type Infer } from "convex/values";
import { openIdentity, signedInNow } from "./lib/accountLock";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { casesTable } from "./lib/casesTable";
import { watchCaseForUser } from "./caseAlerts";
import { admitConfirmation, confirmationWouldWait } from "./confirmationQueue";
import { disableForEmail } from "./emailPrefs";
import { inviterFor } from "./reminderRecipients";
import { CLIENT_INVITES_PER_ACCOUNT, noteRefusal } from "./lib/alertBudgets";
import { accountBesideFirm } from "./lib/accountBesideFirm";
import { sideOf } from "./lib/audience";
import { FIRM_ROAD_NOT_SHARED } from "./lib/firmRoads";
import { isCaseBasis, PERSONAL_ONLY_BASES, petitionFormOf } from "./lib/perm/greenCard";
import { extractUserIdFromAction, getCurrentUserId, getCurrentUserIdOrNull, getUserIdForLastingAccess, isEmailVerified } from "./lib/auth";
import { canonicalAddress } from "./lib/canonicalAddress";
import { caseTitle } from "./lib/caseLabel";
import { receiptsOfCase } from "./lib/caseReceipts";
import {
  clientFirmNameOpen,
  CLIENT_INVITE_KIND,
  CLIENT_LINK_OPEN,
  ENDED_KEEP_MS,
  INVITE_MS,
  LIVE_LINKS_PER_CASE,
  OWN_SHARING_CLOSED,
  SENDS_PER_INVITATION,
  SHARED_CASES_MAX,
  clientAcceptUrl,
  clientCaseView,
  clientInviteSubject,
  clientInviterLabel,
  firmSeesAccountOpen,
  hashClientLinkKey,
  inviteText,
  isClientLinkKey,
  newClientLinkKey,
  ownCaseSharingOpen,
  ownShareRefusal,
  sharedCasePath,
  sharedCaseLine,
  sharedDatesOpen,
  sharedVisaStepOpen,
  CLIENT_CASE_FIELDS,
} from "./lib/clientCaseLinks";
import { isOwnCaseMarked } from "./lib/caseWhose";
import { ROWS_PER_CASE, accountAlertAddress, casesSharedIn, deleteLink, endLinkByClient, linkedCase } from "./lib/clientCaseLinkStore";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { isEmailBlocked } from "./lib/emailBlocklist";
import { recordError } from "./lib/errorRecording";
import { createLogger } from "./lib/logging";
import { longDate } from "./lib/months";
import { accountFirm } from "./lib/accountFirm";
import { allowsUse } from "./lib/savedFactUses";
import { readWithMainFacts } from "./lib/derivativeRead";
import { finalActionValidator, parseFinalActionChart, readFinalActionJson } from "./lib/road/finalActionRead";
import { finalActionCurrent } from "./lib/road/visaFinalAction";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { clientSuggestsOpen } from "./lib/suggestedDates";
import { RECIPIENT_EMAIL_MAX, normaliseRecipientEmail } from "./lib/reminderRecipients";
import { easternDay } from "./lib/time";
import { normaliseFlagCaseNumber } from "../src/lib/flagCaseNumber";

const log = createLogger("ClientCaseLinks");

/** The per-account cap's key in the rate-limit table. */
const ACCOUNT_LIMIT_ACTION = "client_invite_account";

/** Invitations one expiry run ends, and ended rows it deletes; a longer backlog reschedules itself. */
const EXPIRE_BATCH = 200;

// ============================================================================
// WORDS
// ============================================================================

/** The one answer for an address we won't email: blocked. */
export const CANT_INVITE = "We can't send an invitation to that address.";
const BAD_ADDRESS = "That email address doesn't look right.";
const NO_CASE = "We couldn't find that case.";
const SIGN_IN_TO_INVITE = "Sign in to invite someone.";
const SIGN_IN_TO_RESEND = "Sign in to send it again.";
const NOT_OPEN = "Sharing a case with a client isn't available yet.";
const DAY_SPENT = `You've sent ${CLIENT_INVITES_PER_ACCOUNT.limit} invitations today. You can send more tomorrow.`;
const POOL_FULL = "We've sent as many invitations as we can today. Please try again tomorrow.";
export const NOT_VALID = "This invitation isn't valid anymore. It may have been ended, or sent again with a new link.";
export const EXPIRED = "This invitation has expired. Ask whoever sent it to invite you again.";
export const OWN_CASE = "This is your own case, so it's already in your account.";
export const USED = "This invitation was already accepted by another account.";
/** The invitation belongs to the address it went to (Dec 7 2026): a forwarded link opens nothing for another account. */
export const OTHER_ADDRESS =
  "This invitation went to another email address. Sign in with that address, or ask whoever sent it to invite the address you use here.";
const NOT_SHARED = "That case isn't shared with you.";

// ============================================================================
// VALIDATORS
// ============================================================================

const caseTable = casesTable.validator;

const requestEntryV = v.object({
  id: v.string(),
  receivedDate: v.string(),
  responseDueDate: v.string(),
  responseSubmittedDate: v.optional(v.string()),
  createdAt: v.number(),
  // The form an RFE is on (the table's own validator); an RFI names none.
  form: caseTable.fields.rfeEntries.element.fields.form,
  notice: caseTable.fields.rfeEntries.element.fields.notice,
});
const recruitmentMethodV = v.object({
  method: v.string(),
  date: v.string(),
  startDate: v.optional(v.string()),
  endDate: v.optional(v.string()),
  subEntries: v.optional(v.array(v.object({ date: v.string() }))),
});

/** The case as the client reads it: clientCaseView's fields, checked again on the way out by this validator. */
const clientCaseV = v.object({
  ...caseTable.pick(...CLIENT_CASE_FIELDS).partial().fields,
  employerName: caseTable.fields.employerName,
  positionTitle: caseTable.fields.positionTitle,
  caseStatus: caseTable.fields.caseStatus,
  progressStatus: caseTable.fields.progressStatus,
  isProfessionalOccupation: caseTable.fields.isProfessionalOccupation,
  updatedAt: caseTable.fields.updatedAt,
  rfiEntries: v.array(requestEntryV),
  rfeEntries: v.array(requestEntryV),
  additionalRecruitmentMethods: v.array(recruitmentMethodV),
});

const ownerLinkV = v.object({
  linkId: v.id("clientCaseLinks"),
  status: v.union(v.literal("invited"), v.literal("accepted"), v.literal("ended")),
  /** The address the owner typed; null once the link ended. */
  email: v.union(v.string(), v.null()),
  invitedAt: v.number(),
  lastSentAt: v.number(),
  expiresAt: v.number(),
  canResend: v.boolean(),
  inviteFailed: v.boolean(),
  acceptedAt: v.union(v.number(), v.null()),
  endedAt: v.union(v.number(), v.null()),
  endedHow: v.union(v.literal("declined"), v.literal("left"), v.literal("expired"), v.null()),
});

const answerV = v.union(
  v.object({ ok: v.literal(true), sent: v.boolean() }),
  v.object({ ok: v.literal(false), message: v.string() }),
);
type Answer = { ok: true; sent: boolean } | { ok: false; message: string };

const admittedV = v.union(
  v.object({
    ok: v.literal(true),
    linkId: v.id("clientCaseLinks"),
    email: v.string(),
    inviter: v.string(),
    caseLine: v.string(),
    expiresAt: v.number(),
    tokenHash: v.string(),
    /** The person's own case, shared by them: the email says so. */
    own: v.boolean(),
  }),
  v.object({ ok: v.literal(false), message: v.string() }),
);
type Admitted =
  | {
      ok: true;
      linkId: Id<"clientCaseLinks">;
      email: string;
      inviter: string;
      caseLine: string;
      expiresAt: number;
      tokenHash: string;
      own: boolean;
    }
  | { ok: false; message: string };

// ============================================================================
// SHARED READS
// ============================================================================

async function rowsOf(ctx: QueryCtx | MutationCtx, caseId: Id<"cases">): Promise<Doc<"clientCaseLinks">[]> {
  return await ctx.db
    .query("clientCaseLinks")
    .withIndex("by_caseId", (q) => q.eq("caseId", caseId))
    .take(ROWS_PER_CASE);
}

const isLive = (r: Doc<"clientCaseLinks">) => r.status === "invited" || r.status === "accepted";

/** Whether a link may open its case: a person's own case only while OWN_CASE_SHARING_OPEN is on. */
const opens = (r: Doc<"clientCaseLinks">) => r.ownShare !== true || ownCaseSharingOpen();

/** The row a key names, by its hash; null for anything that isn't a key. */
async function rowByKey(ctx: QueryCtx | MutationCtx, key: string): Promise<Doc<"clientCaseLinks"> | null> {
  if (!isClientLinkKey(key)) return null;
  const tokenHash = await hashClientLinkKey(key);
  return await ctx.db
    .query("clientCaseLinks")
    .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
    .first();
}

/** The accepted link `linkId` names, when the caller is its client and its case is still there. */
export async function myLink(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  linkId: string,
): Promise<{ row: Doc<"clientCaseLinks">; caseDoc: Doc<"cases"> } | null> {
  if (linkId.length > 64) return null;
  const id = ctx.db.normalizeId("clientCaseLinks", linkId);
  const row = id ? await ctx.db.get("clientCaseLinks", id) : null;
  if (!row || row.status !== "accepted" || row.clientId !== userId || !opens(row)) return null;
  const caseDoc = await linkedCase(ctx, row);
  return caseDoc ? { row, caseDoc } : null;
}

/**
 * The firm to name on a client's shared case: the one firm whose page the sharing account's own confirmed address holds
 * a verified claim on, read now, so a claim taken back stops naming it. Null for a person's own shared case, for an
 * address with claims on more than one firm, and while CLIENT_FIRM_NAME_OPEN is off.
 */
async function sharingFirm(ctx: QueryCtx, row: Doc<"clientCaseLinks">): Promise<{ name: string; slug: string } | null> {
  if (!clientFirmNameOpen() || row.ownShare) return null;
  const owner = await ctx.db.get("users", row.ownerId);
  return owner && allowsUse(owner, "firmName") ? await accountFirm(ctx, owner) : null;
}

/** A case's DOL number as the case alerts key it, or null when it has none that's one. */
function alertNumberOf(caseNumber: string | undefined): string | null {
  if (!caseNumber || caseNumber.length > 64) return null;
  return normaliseFlagCaseNumber(caseNumber)?.caseNumber ?? null;
}

// ============================================================================
// THE OWNER'S SIDE
// ============================================================================

function ownerView(r: Doc<"clientCaseLinks">) {
  const endedHow =
    r.status !== "ended" ? null : r.endedBy === "expired" ? ("expired" as const) : r.acceptedAt !== undefined ? ("left" as const) : ("declined" as const);
  return {
    linkId: r._id,
    status: r.status,
    email: r.email ?? null,
    invitedAt: r.invitedAt,
    lastSentAt: r.lastSentAt,
    expiresAt: r.expiresAt,
    canResend: r.status === "invited" && r.sentCount < SENDS_PER_INVITATION,
    inviteFailed: r.inviteFailedAt !== undefined,
    acceptedAt: r.acceptedAt ?? null,
    endedAt: r.endedAt ?? null,
    endedHow,
  };
}

/**
 * For the pages: whether a person may share their own case yet (OWN_CASE_SHARING_OPEN, lib/clientCaseLinks.ts). False
 * until the switch is on, so the card on their own case page hides while it's off.
 */
export const ownSharingOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => CLIENT_LINK_OPEN && ownCaseSharingOpen(),
});

/**
 * The case's links as its own account sees them: the address it typed and where each stands. Never the client's
 * account. Empty for a case that isn't the caller's.
 */
export const forCase = query({
  args: { caseId: v.id("cases") },
  returns: v.array(ownerLinkV),
  handler: async (ctx, { caseId }) => {
    if (!CLIENT_LINK_OPEN) return [];
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];
    const caseDoc = await ctx.db.get("cases", caseId);
    if (!caseDoc || caseDoc.userId !== userId || caseDoc.deletedAt !== undefined) return [];
    // Live links first, in the order they were sent; then ended ones, newest first.
    const rows = (await rowsOf(ctx, caseId)).filter((r) => r.ownerId === userId);
    const live = rows.filter(isLive);
    const ended = rows.filter((r) => !isLive(r)).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
    return [...live, ...ended].map(ownerView);
  },
});

/** A full pool or the day's public ceiling: counted for the admin panel, nothing queued. */
async function poolFull(ctx: MutationCtx): Promise<{ ok: false; message: string }> {
  await noteRefusal(ctx, "clientInvite");
  log.warn("client invitation refused: the day's pool or public ceiling is full");
  return { ok: false, message: POOL_FULL };
}

/** The charges every send makes, in order: the account's day, then the pool (read first, charged last). */
async function chargeSend(ctx: MutationCtx, userId: Id<"users">, email: string): Promise<{ ok: false; message: string } | null> {
  // Every try from here is charged to the account's day, whatever the address, so the blocklist can't be read by
  // trying addresses: a returned refusal still commits this charge.
  const perAccount = await checkAndRecordRateLimit(ctx, userId, ACCOUNT_LIMIT_ACTION, CLIENT_INVITES_PER_ACCOUNT);
  if (!perAccount.allowed) return { ok: false, message: DAY_SPENT };
  // A full pool answers before the address is looked at, so it answers every address alike.
  if (await confirmationWouldWait(ctx, "clientInvite")) return await poolFull(ctx);
  if (isEmailBlocked(email)) return { ok: false, message: CANT_INVITE };
  const pool = await admitConfirmation(ctx, "clientInvite");
  if (!pool.allowed) return await poolFull(ctx);
  return null;
}

/** Steps 1 to 4 and 6 to 9 of the module's order, for `invite`. */
export const admitInvite = internalMutation({
  args: { userId: v.id("users"), caseId: v.id("cases"), email: v.string(), tokenHash: v.string() },
  returns: admittedV,
  handler: async (ctx, args): Promise<Admitted> => {
    if (!CLIENT_LINK_OPEN) return { ok: false, message: NOT_OPEN };
    if ((await signedInNow(ctx)) !== args.userId) return { ok: false, message: SIGN_IN_TO_INVITE };
    const email = normaliseRecipientEmail(args.email);
    if (!email) return { ok: false, message: BAD_ADDRESS };

    const caseDoc = await ctx.db.get("cases", args.caseId);
    if (!caseDoc || caseDoc.userId !== args.userId || caseDoc.deletedAt !== undefined) return { ok: false, message: NO_CASE };
    if (caseDoc.isSample === true) return { ok: false, message: "The sample case can't be shared." };

    // A person's own case (an account on the waiting side, or a case marked as their road or their household's) goes
    // out only while its own switch is on, and only when it's one they may share.
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .first();
    const own = sideOf(profile) === "waiting" || isOwnCaseMarked(caseDoc);
    if (own) {
      if (!ownCaseSharingOpen()) return { ok: false, message: OWN_SHARING_CLOSED };
      const refusal = ownShareRefusal(caseDoc);
      if (refusal) return { ok: false, message: refusal };
    } else if (isCaseBasis(caseDoc.caseBasis) && PERSONAL_ONLY_BASES.has(caseDoc.caseBasis)) {
      // The client's page never shows these kinds' details, so it would hold nothing.
      return { ok: false, message: FIRM_ROAD_NOT_SHARED };
    }

    const user = await ctx.db.get("users", args.userId);
    if (!user || user.deletedAt !== undefined) return { ok: false, message: NO_CASE };
    if (user.email && canonicalAddress(user.email) === canonicalAddress(email)) {
      return { ok: false, message: "That's your own address. This case is already in your account." };
    }
    if (!(await isEmailVerified(ctx, args.userId))) {
      return { ok: false, message: "Confirm your own email address first, then you can invite someone." };
    }

    const rows = await rowsOf(ctx, args.caseId);
    const live = rows.filter(isLive);
    if (live.some((r) => r.email !== undefined && canonicalAddress(r.email) === canonicalAddress(email))) {
      return { ok: false, message: "You've already invited that address to this case." };
    }
    if (live.length >= LIVE_LINKS_PER_CASE) {
      return {
        ok: false,
        message: `This case is shared with ${LIVE_LINKS_PER_CASE} people already, the most a case holds. End a link to invite someone else.`,
      };
    }

    const refused = await chargeSend(ctx, args.userId, email);
    if (refused) return refused;

    // A case holds at most ROWS_PER_CASE rows, so every read of them is whole: the oldest ended ones (each due to be
    // deleted ENDED_KEEP_DAYS after it ended anyway) make room for the new one. Live rows are fewer than that by far.
    let excess = rows.length + 1 - ROWS_PER_CASE;
    for (const r of rows) {
      if (excess <= 0) break;
      if (r.status !== "ended") continue;
      await ctx.db.delete("clientCaseLinks", r._id);
      excess -= 1;
    }

    const now = Date.now();
    const inviter = clientInviterLabel(await inviterFor(ctx, args.userId), user.email);
    const expiresAt = now + INVITE_MS;
    const linkId = await ctx.db.insert("clientCaseLinks", {
      ownerId: args.userId,
      caseId: args.caseId,
      email,
      sharedBy: inviter,
      tokenHash: args.tokenHash,
      status: "invited",
      invitedAt: now,
      lastSentAt: now,
      sentCount: 1,
      expiresAt,
      ...(own ? { ownShare: true as const } : {}),
    });
    return {
      ok: true,
      linkId,
      email,
      inviter,
      // A title or employer that isn't plain text (a link, an address, a phone number) never reaches this address.
      caseLine: sharedCaseLine(caseDoc, own),
      expiresAt,
      tokenHash: args.tokenHash,
      own,
    };
  },
});

/** The second and last send of an invitation, with a new key: the first link stops working. */
export const admitResend = internalMutation({
  args: { userId: v.id("users"), linkId: v.id("clientCaseLinks"), tokenHash: v.string() },
  returns: admittedV,
  handler: async (ctx, args): Promise<Admitted> => {
    if (!CLIENT_LINK_OPEN) return { ok: false, message: NOT_OPEN };
    if ((await signedInNow(ctx)) !== args.userId) return { ok: false, message: SIGN_IN_TO_RESEND };
    const row = await ctx.db.get("clientCaseLinks", args.linkId);
    if (!row || row.ownerId !== args.userId || row.status !== "invited" || !row.email) {
      return { ok: false, message: "That invitation isn't waiting anymore." };
    }
    const caseDoc = await linkedCase(ctx, row);
    if (!caseDoc) return { ok: false, message: NO_CASE };
    if (row.sentCount >= SENDS_PER_INVITATION) {
      return { ok: false, message: "This invitation was sent twice already, the most one invitation sends." };
    }
    if (!opens(row)) return { ok: false, message: OWN_SHARING_CLOSED };

    const refused = await chargeSend(ctx, args.userId, row.email);
    if (refused) return refused;

    const now = Date.now();
    const expiresAt = now + INVITE_MS;
    await ctx.db.patch("clientCaseLinks", row._id, {
      tokenHash: args.tokenHash,
      lastSentAt: now,
      sentCount: row.sentCount + 1,
      expiresAt,
      inviteFailedAt: undefined,
    });
    return {
      ok: true,
      linkId: row._id,
      email: row.email,
      inviter: row.sharedBy,
      caseLine: sharedCaseLine(caseDoc, row.ownShare === true),
      expiresAt,
      tokenHash: args.tokenHash,
      own: row.ownShare === true,
    };
  },
});

/** The newest invitation email couldn't be sent: the owner's card says so and offers to send it again. */
export const markInviteFailed = internalMutation({
  args: { linkId: v.id("clientCaseLinks"), tokenHash: v.string() },
  returns: v.null(),
  handler: async (ctx, { linkId, tokenHash }) => {
    const row = await ctx.db.get("clientCaseLinks", linkId);
    // Only the send this key went out in: a newer send's key isn't marked by an older one's failure.
    if (row && row.status === "invited" && row.tokenHash === tokenHash) {
      await ctx.db.patch("clientCaseLinks", linkId, { inviteFailedAt: Date.now() });
    }
    return null;
  },
});

/**
 * Send one invitation with its key, now, never through the retry queue (so the key is never stored): a failure marks
 * the row for the owner's card. The pool was charged when the row was admitted. True when it went.
 */
async function sendInvitation(ctx: ActionCtx, admitted: Extract<Admitted, { ok: true }>, key: string): Promise<boolean> {
  const link = clientAcceptUrl(key);
  const worksUntil = longDate(easternDay(admitted.expiresAt)) ?? "";
  try {
    let html: string | undefined;
    try {
      const { render } = await import("react-email");
      const { ClientCaseInvite } = await import("../src/emails/ClientCaseInvite");
      html = await render(
        ClientCaseInvite({ inviter: admitted.inviter, caseLine: admitted.caseLine, acceptUrl: link, worksUntil, own: admitted.own, mayShow: !admitted.own && firmSeesAccountOpen(), maySuggest: !admitted.own && clientSuggestsOpen(), showsDates: !admitted.own && sharedDatesOpen() }),
      );
    } catch (error) {
      await recordError(ctx, "action", "clientCaseLinks.sendInvitation.render", error);
    }
    const result = await sendOrQueue(
      ctx,
      CLIENT_INVITE_KIND,
      getResend(),
      {
        from: FROM_EMAIL,
        to: admitted.email,
        subject: clientInviteSubject(admitted.inviter, admitted.own),
        html,
        text: inviteText(admitted.inviter, admitted.caseLine, link, worksUntil, admitted.own),
      },
      { priority: "public", noQueue: true },
    );
    if (!result.error) return true;
    await recordError(ctx, "action", "clientCaseLinks.sendInvitation", new Error(`Resend: ${result.error.name}: ${result.error.message}`));
  } catch (error) {
    await recordError(ctx, "action", "clientCaseLinks.sendInvitation", error);
  }
  await ctx.runMutation(internal.clientCaseLinks.markInviteFailed, { linkId: admitted.linkId, tokenHash: admitted.tokenHash });
  return false;
}

/** The signed-in caller of an action, or null. */
async function actionUser(ctx: ActionCtx): Promise<Id<"users"> | null> {
  const identity = await openIdentity(ctx);
  return identity ? extractUserIdFromAction(identity.subject) : null;
}

/** A new key and its hash. The key leaves this function only in the email. */
async function freshKey(): Promise<{ key: string; tokenHash: string }> {
  const key = newClientLinkKey((n) => crypto.getRandomValues(new Uint8Array(n)));
  return { key, tokenHash: await hashClientLinkKey(key) };
}

/** Invite a client to see the case. See the module's order of checks. */
export const invite = action({
  args: { caseId: v.id("cases"), email: v.string() },
  returns: answerV,
  handler: async (ctx, args): Promise<Answer> => {
    if (!CLIENT_LINK_OPEN) return { ok: false, message: NOT_OPEN };
    const userId = await actionUser(ctx);
    if (!userId) return { ok: false, message: SIGN_IN_TO_INVITE };
    // The cheap guard first: v.string() takes about a megabyte.
    if (args.email.length > RECIPIENT_EMAIL_MAX + 64) return { ok: false, message: BAD_ADDRESS };
    const { key, tokenHash } = await freshKey();
    const admitted: Admitted = await ctx.runMutation(internal.clientCaseLinks.admitInvite, {
      userId,
      caseId: args.caseId,
      email: args.email,
      tokenHash,
    });
    if (!admitted.ok) return admitted;
    return { ok: true, sent: await sendInvitation(ctx, admitted, key) };
  },
});

/** Send a waiting invitation once more, with a new link. */
export const resend = action({
  args: { linkId: v.id("clientCaseLinks") },
  returns: answerV,
  handler: async (ctx, args): Promise<Answer> => {
    if (!CLIENT_LINK_OPEN) return { ok: false, message: NOT_OPEN };
    const userId = await actionUser(ctx);
    if (!userId) return { ok: false, message: SIGN_IN_TO_RESEND };
    const { key, tokenHash } = await freshKey();
    const admitted: Admitted = await ctx.runMutation(internal.clientCaseLinks.admitResend, {
      userId,
      linkId: args.linkId,
      tokenHash,
    });
    if (!admitted.ok) return admitted;
    return { ok: true, sent: await sendInvitation(ctx, admitted, key) };
  },
});

/**
 * The owner ends a link, or clears an ended one from the card: the row is deleted, the case leaves the client's
 * account at once, and the alert the client turned on through the link stops.
 */
export const end = mutation({
  args: { linkId: v.id("clientCaseLinks") },
  returns: v.null(),
  handler: async (ctx, { linkId }) => {
    const userId = await getCurrentUserId(ctx);
    const row = await ctx.db.get("clientCaseLinks", linkId);
    if (!row || row.ownerId !== userId) throw new ConvexError("That link isn't one of yours.");
    await deleteLink(ctx, row);
    return null;
  },
});

// ============================================================================
// THE CLIENT'S SIDE: THE INVITATION
// ============================================================================

const invitationV = v.union(
  v.object({ state: v.literal("invalid") }),
  /** The caller is the case's own account. */
  v.object({ state: v.literal("own"), caseId: v.id("cases") }),
  /** The caller accepted it already. */
  v.object({ state: v.literal("yours"), linkId: v.id("clientCaseLinks") }),
  /** Another account accepted it. */
  v.object({ state: v.literal("used") }),
  /** Waiting for an answer. Past `expiresAt`, the page says it expired and `accept` refuses it. */
  v.object({ state: v.literal("open"), inviter: v.string(), caseLine: v.string(), expiresAt: v.number(), mayShowAccount: v.boolean(), showsDates: v.boolean(), maySuggest: v.boolean() }),
);

/**
 * What the invitation page shows, read by the key. It changes nothing: only the page's Accept button accepts. It names
 * the case the way the email did, and nothing more until the invitation is accepted.
 */
export const invitation = query({
  args: { key: v.string() },
  returns: invitationV,
  handler: async (ctx, { key }) => {
    if (!CLIENT_LINK_OPEN) return { state: "invalid" as const };
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return { state: "invalid" as const };
    const row = await rowByKey(ctx, key);
    if (!row || !opens(row)) return { state: "invalid" as const };
    const caseDoc = await linkedCase(ctx, row);
    if (!caseDoc) return { state: "invalid" as const };
    if (row.ownerId === userId) return { state: "own" as const, caseId: row.caseId };
    if (row.status === "accepted") {
      return row.clientId === userId ? { state: "yours" as const, linkId: row._id } : { state: "used" as const };
    }
    if (row.status !== "invited") return { state: "invalid" as const };
    return {
      state: "open" as const,
      inviter: row.sharedBy,
      caseLine: sharedCaseLine(caseDoc, row.ownShare === true),
      expiresAt: row.expiresAt,
      mayShowAccount: row.ownShare !== true && firmSeesAccountOpen(),
      maySuggest: row.ownShare !== true && clientSuggestsOpen(),
      showsDates: row.ownShare !== true && sharedDatesOpen(),
    };
  },
});

const acceptV = v.union(
  v.object({ ok: v.literal(true), linkId: v.id("clientCaseLinks") }),
  v.object({ ok: v.literal(false), message: v.string() }),
);

/**
 * One inbox, strictly, for deciding who may take an invitation: trimmed and lowercased, and only on Gmail its dots and
 * a "+tag" dropped (Gmail delivers those to one inbox). Elsewhere a "+tag" or a dot can be another person's mailbox, so
 * nothing more is folded: canonicalAddress folds a "+tag" on every domain, which is the safe side for a refusal list
 * and the unsafe side for handing over a case.
 */
export function strictInbox(email: string): string {
  const lower = email.trim().toLowerCase();
  const at = lower.lastIndexOf("@");
  if (at < 0) return lower;
  const domain = lower.slice(at + 1);
  if (domain !== "gmail.com" && domain !== "googlemail.com") return lower;
  let local = lower.slice(0, at);
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  return `${local.replace(/\./g, "") || local}@gmail.com`;
}

/** The addresses a sign-in confirmed for an account: a password sign-in's confirmed address, and for a Google sign-in
 * the account's address, which Google confirms. Never the profile's address alone. */
async function confirmedAddresses(ctx: QueryCtx, userId: Id<"users">): Promise<string[]> {
  const user = await ctx.db.get("users", userId);
  const out: string[] = [];
  for await (const a of ctx.db.query("authAccounts").withIndex("userIdAndProvider", (q) => q.eq("userId", userId))) {
    if (a.provider === "password" && typeof a.emailVerified === "string" && a.emailVerified) out.push(a.emailVerified);
    if (a.provider === "google" && user?.email) out.push(user.email);
  }
  return out;
}

/** The page's Accept button: the case joins the caller's account, read-only. */
export const accept = mutation({
  args: { key: v.string() },
  returns: acceptV,
  handler: async (ctx, { key }) => {
    if (!CLIENT_LINK_OPEN) return { ok: false as const, message: NOT_OPEN };
    const userId = await getUserIdForLastingAccess(ctx);
    const row = await rowByKey(ctx, key);
    if (!row || !opens(row)) return { ok: false as const, message: NOT_VALID };
    if (!(await linkedCase(ctx, row))) return { ok: false as const, message: NOT_VALID };
    if (row.ownerId === userId) return { ok: false as const, message: OWN_CASE };
    if (row.status === "accepted") {
      return row.clientId === userId ? { ok: true as const, linkId: row._id } : { ok: false as const, message: USED };
    }
    if (row.status !== "invited") return { ok: false as const, message: NOT_VALID };
    if (Date.now() > row.expiresAt) return { ok: false as const, message: EXPIRED };
    // Only the account the invitation went to, with that address confirmed, can take the case: a forwarded or leaked
    // link otherwise hands a firm's client record to whoever opens it first.
    const invited = row.email ? strictInbox(row.email) : null;
    if (!invited || !(await confirmedAddresses(ctx, userId)).some((a) => strictInbox(a) === invited)) {
      return { ok: false as const, message: OTHER_ADDRESS };
    }

    const mine = await ctx.db
      .query("clientCaseLinks")
      .withIndex("by_clientId", (q) => q.eq("clientId", userId))
      .take(SHARED_CASES_MAX);
    // The same case through an earlier invitation: the caller already reads it there.
    const already = mine.find((r) => r.caseId === row.caseId && r.status === "accepted");
    if (already) return { ok: true as const, linkId: already._id };
    if (mine.length >= SHARED_CASES_MAX) {
      return {
        ok: false as const,
        message: `${SHARED_CASES_MAX} cases are shared with your account, the most it holds. Leave one first.`,
      };
    }

    await ctx.db.patch("clientCaseLinks", row._id, { status: "accepted", clientId: userId, acceptedAt: Date.now() });
    return { ok: true as const, linkId: row._id };
  },
});

/** The page's Decline button: the invitation ends, and its address and key are erased. */
export const decline = mutation({
  args: { key: v.string() },
  returns: v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() })),
  handler: async (ctx, { key }) => {
    const userId = await getCurrentUserId(ctx);
    const row = await rowByKey(ctx, key);
    if (!row || row.status !== "invited") return { ok: false as const, message: NOT_VALID };
    if (row.ownerId === userId) return { ok: false as const, message: OWN_CASE };
    await endLinkByClient(ctx, row, Date.now());
    return { ok: true as const };
  },
});

// ============================================================================
// THE CLIENT'S SIDE: THE CASE
// ============================================================================

const sharedListItemV = v.object({
  linkId: v.id("clientCaseLinks"),
  title: v.string(),
  positionTitle: v.string(),
  caseStatus: caseTable.fields.caseStatus,
  petitionForm: v.optional(v.string()),
  liveStatus: v.union(v.string(), v.null()),
  sharedBy: v.string(),
  acceptedAt: v.number(),
});

/** The cases shared with the caller's account, newest first. */
export const sharedWithMe = query({
  args: {},
  returns: v.array(sharedListItemV),
  handler: async (ctx) => {
    if (!CLIENT_LINK_OPEN) return [];
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("clientCaseLinks")
      .withIndex("by_clientId", (q) => q.eq("clientId", userId))
      .order("desc")
      .take(SHARED_CASES_MAX);
    const out: Infer<typeof sharedListItemV>[] = [];
    for (const row of rows) {
      if (row.status !== "accepted" || !opens(row)) continue;
      const c = await linkedCase(ctx, row);
      if (!c) continue;
      out.push({
        linkId: row._id,
        // Named without the beneficiary identifier, which stays with the account that keeps the case.
        title: caseTitle({ employerName: c.employerName, caseNumber: c.caseNumber }),
        positionTitle: c.positionTitle,
        caseStatus: c.caseStatus,
        petitionForm: petitionFormOf(c),
        liveStatus: c.liveStatus ?? null,
        sharedBy: row.sharedBy,
        acceptedAt: row.acceptedAt ?? row.invitedAt,
      });
    }
    return out;
  },
});

/**
 * The cases a firm shares with the caller, as their page reads them (clientCaseView), for the caller's own calendar and
 * search box. Empty while SHARED_DATES_OPEN is off (casesSharedIn).
 */
export const sharedDates = query({
  args: {},
  returns: v.array(v.object({ linkId: v.id("clientCaseLinks"), title: v.string(), sharedBy: v.string(), acceptedAt: v.number(), case: clientCaseV })),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];
    return (await casesSharedIn(ctx, userId)).map(({ row, caseDoc }) => ({
      linkId: row._id,
      title: caseTitle({ employerName: caseDoc.employerName, caseNumber: caseDoc.caseNumber }),
      sharedBy: row.sharedBy,
      acceptedAt: row.acceptedAt ?? row.invitedAt,
      case: clientCaseView(caseDoc),
    }));
  },
});

/** The shared cases the Monday email may still name for `userId`, by their pages: read again just before it goes. */
export const sharedPagesOf = internalQuery({
  args: { userId: v.id("users") },
  returns: v.array(v.string()),
  handler: async (ctx, { userId }) => (await casesSharedIn(ctx, userId)).map(({ row }) => sharedCasePath(row._id)),
});

const alertsV = v.object({
  /** The case's DOL number as the alerts key it, or null when it has none yet. */
  caseNumber: v.union(v.string(), v.null()),
  state: v.union(v.literal("on"), v.literal("waiting"), v.literal("off")),
});

/** Whether the caller's own address watches this DOL number: on, waiting for its confirmation, or off. */
async function alertStateFor(ctx: QueryCtx, userId: Id<"users">, caseNumber: string | undefined): Promise<Infer<typeof alertsV>> {
  const number = alertNumberOf(caseNumber);
  if (!number) return { caseNumber: null, state: "off" };
  const email = await accountAlertAddress(ctx, userId);
  if (!email) return { caseNumber: number, state: "off" };
  const alert = await ctx.db
    .query("caseStatusAlerts")
    .withIndex("by_email_case", (q) => q.eq("email", email).eq("caseNumber", number))
    .first();
  if (!alert || alert.unsubscribedAt !== undefined || alert.caseClosedAt !== undefined) return { caseNumber: number, state: "off" };
  return { caseNumber: number, state: alert.confirmedAt !== undefined ? "on" : "waiting" };
}

/**
 * One shared case, read through its link: null unless the link is accepted, names the caller as its client, and its
 * case and owner are live. Only clientCaseView's fields leave.
 */
export const sharedCase = query({
  args: { linkId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      linkId: v.id("clientCaseLinks"),
      sharedBy: v.string(),
      /** The law firm of the account that shares it (sharingFirm), or null. */
      firm: v.union(v.null(), v.object({ name: v.string(), slug: v.string() })),
      acceptedAt: v.number(),
      alerts: alertsV,
      case: clientCaseV,
    }),
  ),
  handler: async (ctx, { linkId }) => {
    if (!CLIENT_LINK_OPEN) return null;
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;
    const found = await myLink(ctx, userId, linkId);
    if (!found) return null;
    return {
      linkId: found.row._id,
      sharedBy: found.row.sharedBy,
      firm: await sharingFirm(ctx, found.row),
      acceptedAt: found.row.acceptedAt ?? found.row.invitedAt,
      alerts: await alertStateFor(ctx, userId, found.caseDoc.caseNumber),
      case: clientCaseView(found.caseDoc),
    };
  },
});

/**
 * The visa step's reading for one shared case: whether its priority date is current on the chart given. "unread" when
 * there's a reading to make and no chart was passed; null for a link that isn't the caller's, a kind that stays with
 * the person it's about (PERSONAL_ONLY_BASES), or a case whose line can't be named.
 */
export const visaForLink = internalQuery({
  args: { linkId: v.string(), finalAction: v.optional(finalActionValidator) },
  returns: v.union(v.null(), v.boolean(), v.literal("unread")),
  handler: async (ctx, { linkId, finalAction }) => {
    if (!CLIENT_LINK_OPEN || !sharedVisaStepOpen()) return null;
    const userId = await getCurrentUserIdOrNull(ctx);
    const found = userId ? await myLink(ctx, userId, linkId) : null;
    // The country of birth is the owner's to share this way: only once they allow it (lib/savedFactUses.ts).
    if (!found || !allowsUse(await ctx.db.get("users", found.row.ownerId), "sharedVisa")) return null;
    const [c] = await readWithMainFacts(ctx, [found.caseDoc]);
    if (!c || (isCaseBasis(c.caseBasis) && PERSONAL_ONLY_BASES.has(c.caseBasis))) return null;
    if (finalAction === undefined) return "unread" as const;
    return finalActionCurrent(c, parseFinalActionChart(finalAction));
  },
});

/**
 * Whether a visa number is available this month for the case a link opens, for the visa step on its page: yes, no, or
 * null when it can't be told. The answer is all that leaves: never the country it was worked out from.
 */
export const sharedVisaCurrent = action({
  args: { linkId: v.string() },
  returns: v.union(v.null(), v.boolean()),
  handler: async (ctx, { linkId }): Promise<boolean | null> => {
    const first: boolean | null | "unread" = await ctx.runQuery(internal.clientCaseLinks.visaForLink, { linkId });
    if (first !== "unread") return first;
    const finalAction = await readFinalActionJson();
    if (!finalAction) return null;
    const read: boolean | null | "unread" = await ctx.runQuery(internal.clientCaseLinks.visaForLink, { linkId, finalAction });
    return read === "unread" ? null : read;
  },
});

/**
 * Turn the shared case's DOL status alert on or off, for the caller's own address: the alert a signed-in person gets
 * for their own case (watchCaseForUser), stopped the way its email's stop link does. An alert the link turns on is
 * noted on the link, so ending the link stops it too.
 */
export const setAlerts = mutation({
  args: { linkId: v.id("clientCaseLinks"), on: v.boolean() },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const found = await myLink(ctx, userId, args.linkId);
    if (!found) throw new ConvexError(NOT_SHARED);
    const number = alertNumberOf(found.caseDoc.caseNumber);
    if (!number) {
      return { ok: false, message: "This case has no DOL case number yet, so there's nothing to watch. Alerts can start once it has one." };
    }
    const email = await accountAlertAddress(ctx, userId);
    const current = email
      ? await ctx.db
          .query("caseStatusAlerts")
          .withIndex("by_email_case", (q) => q.eq("email", email).eq("caseNumber", number))
          .first()
      : null;
    const wasOn = current !== null && current.unsubscribedAt === undefined;

    if (args.on) {
      const r = await watchCaseForUser(ctx, userId, number, "client-link");
      // Only an alert this link turned on is the link's to stop when it ends.
      if (r.ok && !wasOn) await ctx.db.patch("clientCaseLinks", found.row._id, { alertNumber: number });
      return { ok: r.ok, message: r.message };
    }
    if (email && current && wasOn) await disableForEmail(ctx, email, "case", current._id);
    if (found.row.alertNumber !== undefined) await ctx.db.patch("clientCaseLinks", found.row._id, { alertNumber: undefined });
    return { ok: true, message: "Alerts for this case are off." };
  },
});

// ============================================================================
// THE CLIENT'S USCIS ACCOUNT BESIDE THE FIRM'S DATES (lib/accountBesideFirm.ts)
// ============================================================================

const besideV = v.object({
  receipt: v.string(),
  form: v.string(),
  firm: v.array(v.object({ label: v.string(), date: v.string() })),
  account: v.object({
    status: v.union(v.string(), v.null()),
    changedOn: v.union(v.string(), v.null()),
    receivedOn: v.union(v.string(), v.null()),
    updates: v.array(v.object({ on: v.string(), meaning: v.string(), silent: v.boolean() })),
  }),
});

/** The rows an accepted link compares: the shared case's receipts that `clientId`'s account also holds. */
async function besideFor(ctx: QueryCtx | MutationCtx, clientId: Id<"users">, caseDoc: Doc<"cases">) {
  const reads: Doc<"uscisAccountReads">[] = [];
  // By receipt, so a row of the client's that isn't on this case is never even read.
  for (const { receipt } of receiptsOfCase(clientCaseView(caseDoc))) {
    const read = await ctx.db
      .query("uscisAccountReads")
      .withIndex("by_user_receipt", (q) => q.eq("userId", clientId).eq("receipt", receipt))
      .first();
    if (read) reads.push(read);
  }
  return accountBesideFirm(caseDoc, reads);
}

/** For the client: each receipt's comparison, and whether they show it to the firm. Null while it's closed or not theirs. */
export const accountForClient = query({
  args: { linkId: v.string() },
  returns: v.union(v.null(), v.array(v.object({ ...besideV.fields, shared: v.boolean() }))),
  handler: async (ctx, { linkId }) => {
    if (!CLIENT_LINK_OPEN || !firmSeesAccountOpen()) return null;
    const userId = await getCurrentUserIdOrNull(ctx);
    const found = userId ? await myLink(ctx, userId, linkId) : null;
    if (!userId || !found || found.row.ownShare === true) return null;
    const agreed = new Set(found.row.accountReceipts ?? []);
    return (await besideFor(ctx, userId, found.caseDoc)).map((b) => ({ ...b, shared: agreed.has(b.receipt) }));
  },
});

/**
 * The client shows the firm the receipts the page listed to them, or stops showing any. Only receipts the page listed
 * and the case still holds are kept, so nothing the client didn't see is shared.
 */
export const setAccountShown = mutation({
  args: { linkId: v.id("clientCaseLinks"), receipts: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, { linkId, receipts }) => {
    const userId = await getCurrentUserId(ctx);
    const found = await myLink(ctx, userId, linkId);
    if (!found || found.row.ownShare === true) throw new ConvexError(NOT_SHARED);
    // Turning it off always works, the switch open or not.
    if (receipts.length === 0) {
      await ctx.db.patch("clientCaseLinks", linkId, { accountReceipts: undefined });
      return null;
    }
    if (!CLIENT_LINK_OPEN || !firmSeesAccountOpen()) throw new ConvexError("Showing your USCIS account isn't available yet.");
    const asked = new Set(receipts.slice(0, 50));
    const kept = (await besideFor(ctx, userId, found.caseDoc)).map((b) => b.receipt).filter((r) => asked.has(r));
    await ctx.db.patch("clientCaseLinks", linkId, { accountReceipts: kept.length > 0 ? kept : undefined });
    return null;
  },
});

/** For the firm: what each client who chose to shows beside the firm's dates, named by the address the firm invited. */
export const accountForFirm = query({
  args: { caseId: v.id("cases") },
  returns: v.array(v.object({ linkId: v.id("clientCaseLinks"), email: v.union(v.string(), v.null()), receipts: v.array(besideV) })),
  handler: async (ctx, { caseId }) => {
    if (!CLIENT_LINK_OPEN || !firmSeesAccountOpen()) return [];
    const userId = await getCurrentUserIdOrNull(ctx);
    const caseDoc = userId ? await ctx.db.get("cases", caseId) : null;
    if (!caseDoc || caseDoc.userId !== userId || caseDoc.deletedAt !== undefined) return [];
    const out = [];
    for (const row of await rowsOf(ctx, caseId)) {
      if (row.status !== "accepted" || row.ownerId !== userId || row.ownShare === true || !row.clientId || !row.accountReceipts?.length) continue;
      const agreed = new Set(row.accountReceipts);
      const receipts = (await besideFor(ctx, row.clientId, caseDoc)).filter((b) => agreed.has(b.receipt));
      if (receipts.length > 0) out.push({ linkId: row._id, email: row.email ?? null, receipts });
    }
    return out;
  },
});

/** The client ends the link: the case leaves their account at once, and the owner's card says the link ended. */
export const leave = mutation({
  args: { linkId: v.id("clientCaseLinks") },
  returns: v.null(),
  handler: async (ctx, { linkId }) => {
    const userId = await getCurrentUserId(ctx);
    const row = await ctx.db.get("clientCaseLinks", linkId);
    if (!row || row.status !== "accepted" || row.clientId !== userId) throw new ConvexError(NOT_SHARED);
    await endLinkByClient(ctx, row, Date.now());
    return null;
  },
});

// ============================================================================
// EXPIRY
// ============================================================================

/**
 * Run by the daily retention job (convex/retention.ts). An invitation nobody accepted ends INVITE_DAYS after it was
 * sent: its address and key are erased and it stays on the owner's card as expired. An ended row is deleted
 * ENDED_KEEP_DAYS after it ended. Both read by expiry, oldest first, so the first young row ends the read.
 */
export const expireLinks = internalMutation({
  args: { now: v.number() },
  returns: v.object({ expired: v.number(), deleted: v.number() }),
  handler: async (ctx, { now }) => {
    const waiting = await ctx.db
      .query("clientCaseLinks")
      .withIndex("by_status_and_expiresAt", (q) => q.eq("status", "invited").lt("expiresAt", now))
      .take(EXPIRE_BATCH + 1);
    for (const row of waiting.slice(0, EXPIRE_BATCH)) {
      await ctx.db.patch("clientCaseLinks", row._id, {
        status: "ended",
        endedBy: "expired",
        endedAt: now,
        expiresAt: now + ENDED_KEEP_MS,
        email: undefined,
        tokenHash: undefined,
      });
    }
    const ended = await ctx.db
      .query("clientCaseLinks")
      .withIndex("by_status_and_expiresAt", (q) => q.eq("status", "ended").lt("expiresAt", now))
      .take(EXPIRE_BATCH + 1);
    for (const row of ended.slice(0, EXPIRE_BATCH)) await ctx.db.delete("clientCaseLinks", row._id);
    // Guarded on progress: a run that handled a full batch has more to do.
    if (waiting.length > EXPIRE_BATCH || ended.length > EXPIRE_BATCH) {
      await ctx.scheduler.runAfter(0, internal.clientCaseLinks.expireLinks, { now });
    }
    return { expired: Math.min(waiting.length, EXPIRE_BATCH), deleted: Math.min(ended.length, EXPIRE_BATCH) };
  },
});
