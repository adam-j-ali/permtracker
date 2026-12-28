/**
 * A firm's team: colleagues the account holder invites to work on the account's cases, each with their own sign-in.
 * Whose cases a colleague then sees, and where, is lib/caseAccount.ts. All of it is closed while TEAM_OPEN is off
 * (lib/team.ts), until the Privacy Policy describes it.
 *
 * INVITING works as a client link's invitation does (convex/clientCaseLinks.ts gives the reasons): the checks run in
 * order in `admitInvite`, nothing is written or sent until all pass, only the key's hash is stored, the one email goes
 * at once and never through the retry queue, and it may be sent once more with a new key. Only the holder of an account
 * on the managing side invites, with their own address confirmed, and never a colleague on their behalf.
 *
 * ACCEPTING. The email opens /cases/team/accept with the key after the `#`. Only the account the invitation went to,
 * with that address confirmed, can accept, and an account is on one team at a time.
 *
 * ENDING. The holder's `remove` deletes the row; the colleague's `leave` (or `decline`) erases the address, the key and
 * their account from it, and it stays ENDED_KEEP_DAYS so the holder's list says so. Either way they're out at once.
 *
 * @module
 */
import { v, type Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, internalMutation, mutation, query, type ActionCtx, type MutationCtx, type QueryCtx } from "./_generated/server";
import { inviterFor } from "./reminderRecipients";
import { openIdentity, signedInNow } from "./lib/accountLock";
import { TEAM_INVITES_PER_ACCOUNT } from "./lib/alertBudgets";
import { sideOf } from "./lib/audience";
import { extractUserIdFromAction, getCurrentUserId, getCurrentUserIdOrNull, getUserIdForLastingAccess, isEmailVerified } from "./lib/auth";
import { canonicalAddress } from "./lib/canonicalAddress";
import { membershipOf } from "./lib/caseAccount";
import { clientInviterLabel, INVITE_MS, SENDS_PER_INVITATION } from "./lib/clientCaseLinks";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { recordError } from "./lib/errorRecording";
import { chargeInvite, wasSentTo, type InviteRefusal } from "./lib/invitations";
import { longDate } from "./lib/months";
import { normaliseRecipientEmail, RECIPIENT_EMAIL_MAX } from "./lib/reminderRecipients";
import { hashTeamKey, isTeamKey, newTeamKey, TEAM_INVITE_KIND, TEAM_MAX, teamAcceptUrl, teamInviteSubject, teamInviteText, teamOpen } from "./lib/team";
import { endedPlace, TEAM_ROWS_MAX, teamOf } from "./lib/teamStore";
import { easternDay } from "./lib/time";

/** The per-account cap's key in the rate-limit table. */
const ACCOUNT_LIMIT_ACTION = "team_invite_account";
/** Invitations one expiry run ends, and ended rows it deletes; a longer backlog reschedules itself. */
const EXPIRE_BATCH = 200;

const NOT_OPEN = "Adding colleagues isn't available yet.";
const SIGN_IN = "Sign in first.";
const BAD_ADDRESS = "That email address doesn't look right.";
export const TEAM_NOT_VALID = "This invitation isn't valid anymore. It may have been ended, or sent again with a new link.";
export const TEAM_EXPIRED = "This invitation has expired. Ask whoever sent it to invite you again.";
export const TEAM_USED = "This invitation was already accepted by another account.";
export const TEAM_OTHER_ADDRESS =
  "This invitation went to another email address. Sign in with that address, or ask whoever sent it to invite the address you use here.";
/** The app opens on one side at a time, and a firm's cases on the side that manages them. */
export const TEAM_WAITING_SIDE =
  "This account is set up for your own case. Choose a role that manages cases in Settings, under Profile, then open the invitation again.";
export const TEAM_ALREADY_ON_ONE = "You're already on another team. Leave it in Settings first, then accept this one.";
const REFUSED: Record<InviteRefusal, string> = {
  day: `You've sent ${TEAM_INVITES_PER_ACCOUNT.limit} invitations today. You can send more tomorrow.`,
  pool: "We've sent as many invitations as we can today. Please try again tomorrow.",
  blocked: "We can't send an invitation to that address.",
};

const answerV = v.union(v.object({ ok: v.literal(true), sent: v.boolean() }), v.object({ ok: v.literal(false), message: v.string() }));
type Answer = Infer<typeof answerV>;
const doneV = v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() }));
const admittedV = v.union(
  v.object({
    ok: v.literal(true),
    rowId: v.id("teamMembers"),
    email: v.string(),
    inviter: v.string(),
    expiresAt: v.number(),
    tokenHash: v.string(),
  }),
  v.object({ ok: v.literal(false), message: v.string() }),
);
type Admitted = Infer<typeof admittedV>;
const refuse = (message: string) => ({ ok: false as const, message });

const isLive = (r: Doc<"teamMembers">) => r.state !== "ended";

// ============================================================================
// THE ACCOUNT HOLDER'S SIDE
// ============================================================================

const colleagueV = v.object({
  id: v.id("teamMembers"),
  state: v.union(v.literal("invited"), v.literal("member"), v.literal("ended")),
  /** The address the holder typed; null once it ended. */
  email: v.union(v.string(), v.null()),
  lastSentAt: v.number(),
  expiresAt: v.number(),
  canResend: v.boolean(),
  inviteFailed: v.boolean(),
  joinedAt: v.union(v.number(), v.null()),
  endedAt: v.union(v.number(), v.null()),
  endedHow: v.union(v.literal("declined"), v.literal("left"), v.literal("expired"), v.null()),
});

const isManaging = async (ctx: QueryCtx | MutationCtx, userId: Id<"users">) =>
  sideOf(
    await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first(),
  ) === "managing";

/** The signed-in account's team, and its own place on another's. Null while it's closed, and signed out. */
export const mine = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      canInvite: v.boolean(),
      max: v.number(),
      team: v.array(colleagueV),
      /** Whose team the person is on, and whether they're working on its cases now. */
      place: v.union(v.null(), v.object({ invitedBy: v.string(), joinedAt: v.number(), working: v.boolean() })),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!teamOpen() || userId === null) return null;
    const rows = await teamOf(ctx, userId);
    const place = await membershipOf(ctx, userId);
    return {
      canInvite: await isManaging(ctx, userId),
      max: TEAM_MAX,
      // Live ones in the order they were invited, then ended ones, newest first.
      team: [...rows.filter(isLive), ...rows.filter((r) => !isLive(r)).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))].map((r) => ({
        id: r._id,
        state: r.state,
        email: r.email ?? null,
        lastSentAt: r.lastSentAt,
        expiresAt: r.expiresAt,
        canResend: r.state === "invited" && r.sentCount < SENDS_PER_INVITATION,
        inviteFailed: r.inviteFailedAt !== undefined,
        joinedAt: r.joinedAt ?? null,
        endedAt: r.endedAt ?? null,
        endedHow: r.state !== "ended" ? null : r.endedBy === "expired" ? ("expired" as const) : r.joinedAt !== undefined ? ("left" as const) : ("declined" as const),
      })),
      place: place ? { invitedBy: place.invitedBy, joinedAt: place.joinedAt ?? place.invitedAt, working: place.working === true } : null,
    };
  },
});

async function charged(ctx: MutationCtx, userId: Id<"users">, email: string): Promise<{ ok: false; message: string } | null> {
  const refused = await chargeInvite(ctx, { userId, email, action: ACCOUNT_LIMIT_ACTION, perAccount: TEAM_INVITES_PER_ACCOUNT, pool: "teamInvite" });
  return refused ? refuse(REFUSED[refused]) : null;
}

/** Every check of an invitation, in order, then its charges, then its row. */
export const admitInvite = internalMutation({
  args: { userId: v.id("users"), email: v.string(), tokenHash: v.string() },
  returns: admittedV,
  handler: async (ctx, args): Promise<Admitted> => {
    if (!teamOpen()) return refuse(NOT_OPEN);
    if ((await signedInNow(ctx)) !== args.userId) return refuse(SIGN_IN);
    const email = normaliseRecipientEmail(args.email);
    if (!email) return refuse(BAD_ADDRESS);
    const user = await ctx.db.get("users", args.userId);
    if (!user || user.deletedAt !== undefined) return refuse(SIGN_IN);
    if (!(await isManaging(ctx, args.userId))) return refuse("Colleagues are for accounts that manage cases for others.");
    if (user.email && canonicalAddress(user.email) === canonicalAddress(email)) return refuse("That's your own address.");
    if (!(await isEmailVerified(ctx, args.userId))) return refuse("Confirm your own email address first, then you can invite someone.");

    const rows = await teamOf(ctx, args.userId);
    const live = rows.filter(isLive);
    if (live.some((r) => r.email !== undefined && canonicalAddress(r.email) === canonicalAddress(email))) {
      return refuse("You've already invited that address.");
    }
    if (live.length >= TEAM_MAX) return refuse(`Your team has ${TEAM_MAX} people, the most it holds. Take someone off to invite another.`);

    const refused = await charged(ctx, args.userId, email);
    if (refused) return refused;

    let excess = rows.length + 1 - TEAM_ROWS_MAX;
    for (const r of rows) {
      if (excess <= 0) break;
      if (isLive(r)) continue;
      await ctx.db.delete("teamMembers", r._id);
      excess -= 1;
    }

    const now = Date.now();
    const invitedBy = clientInviterLabel(await inviterFor(ctx, args.userId), user.email);
    const expiresAt = now + INVITE_MS;
    const rowId = await ctx.db.insert("teamMembers", {
      firmId: args.userId,
      email,
      invitedBy,
      tokenHash: args.tokenHash,
      state: "invited",
      invitedAt: now,
      lastSentAt: now,
      sentCount: 1,
      expiresAt,
    });
    return { ok: true, rowId, email, inviter: invitedBy, expiresAt, tokenHash: args.tokenHash };
  },
});

/** The second and last send of an invitation, with a new key: the first link stops working. */
export const admitResend = internalMutation({
  args: { userId: v.id("users"), id: v.id("teamMembers"), tokenHash: v.string() },
  returns: admittedV,
  handler: async (ctx, args): Promise<Admitted> => {
    if (!teamOpen()) return refuse(NOT_OPEN);
    if ((await signedInNow(ctx)) !== args.userId) return refuse(SIGN_IN);
    const row = await ctx.db.get("teamMembers", args.id);
    if (!row || row.firmId !== args.userId || row.state !== "invited" || !row.email) return refuse("That invitation isn't waiting anymore.");
    if (row.sentCount >= SENDS_PER_INVITATION) return refuse("This invitation was sent twice already, the most one invitation sends.");
    const refused = await charged(ctx, args.userId, row.email);
    if (refused) return refused;
    const now = Date.now();
    const expiresAt = now + INVITE_MS;
    await ctx.db.patch("teamMembers", row._id, {
      tokenHash: args.tokenHash,
      lastSentAt: now,
      sentCount: row.sentCount + 1,
      expiresAt,
      inviteFailedAt: undefined,
    });
    return { ok: true, rowId: row._id, email: row.email, inviter: row.invitedBy, expiresAt, tokenHash: args.tokenHash };
  },
});

/** The newest invitation email couldn't be sent: the holder's list says so and offers to send it again. */
export const markInviteFailed = internalMutation({
  args: { rowId: v.id("teamMembers"), tokenHash: v.string() },
  returns: v.null(),
  handler: async (ctx, { rowId, tokenHash }) => {
    const row = await ctx.db.get("teamMembers", rowId);
    // Only the send this key went out in: a newer send's key isn't marked by an older one's failure.
    if (row?.state === "invited" && row.tokenHash === tokenHash) await ctx.db.patch("teamMembers", rowId, { inviteFailedAt: Date.now() });
    return null;
  },
});

/** Send one invitation with its key, now, never through the retry queue (so the key is never stored). True when it went. */
async function sendInvitation(ctx: ActionCtx, admitted: Extract<Admitted, { ok: true }>, key: string): Promise<boolean> {
  const link = teamAcceptUrl(key);
  const worksUntil = longDate(easternDay(admitted.expiresAt)) ?? "";
  try {
    let html: string | undefined;
    try {
      const { render } = await import("react-email");
      const { TeamInvite } = await import("../src/emails/TeamInvite");
      html = await render(TeamInvite({ inviter: admitted.inviter, acceptUrl: link, worksUntil }));
    } catch (error) {
      await recordError(ctx, "action", "team.sendInvitation.render", error);
    }
    const result = await sendOrQueue(
      ctx,
      TEAM_INVITE_KIND,
      getResend(),
      { from: FROM_EMAIL, to: admitted.email, subject: teamInviteSubject(admitted.inviter), html, text: teamInviteText(admitted.inviter, link, worksUntil) },
      { priority: "public", noQueue: true },
    );
    if (!result.error) return true;
    await recordError(ctx, "action", "team.sendInvitation", new Error(`Resend: ${result.error.name}: ${result.error.message}`));
  } catch (error) {
    await recordError(ctx, "action", "team.sendInvitation", error);
  }
  await ctx.runMutation(internal.team.markInviteFailed, { rowId: admitted.rowId, tokenHash: admitted.tokenHash });
  return false;
}

async function actionUser(ctx: ActionCtx): Promise<Id<"users"> | null> {
  const identity = await openIdentity(ctx);
  return identity ? extractUserIdFromAction(identity.subject) : null;
}

/** A new key and its hash. The key leaves this function only in the email. */
async function freshKey(): Promise<{ key: string; tokenHash: string }> {
  const key = newTeamKey((n) => crypto.getRandomValues(new Uint8Array(n)));
  return { key, tokenHash: await hashTeamKey(key) };
}

/** Invite a colleague by their email address. */
export const invite = action({
  args: { email: v.string() },
  returns: answerV,
  handler: async (ctx, { email }): Promise<Answer> => {
    if (!teamOpen()) return refuse(NOT_OPEN);
    const userId = await actionUser(ctx);
    if (!userId) return refuse(SIGN_IN);
    // The cheap guard first: v.string() takes about a megabyte.
    if (email.length > RECIPIENT_EMAIL_MAX + 64) return refuse(BAD_ADDRESS);
    const { key, tokenHash } = await freshKey();
    const admitted: Admitted = await ctx.runMutation(internal.team.admitInvite, { userId, email, tokenHash });
    return admitted.ok ? { ok: true, sent: await sendInvitation(ctx, admitted, key) } : admitted;
  },
});

/** Send a waiting invitation once more, with a new link. */
export const resend = action({
  args: { id: v.id("teamMembers") },
  returns: answerV,
  handler: async (ctx, { id }): Promise<Answer> => {
    if (!teamOpen()) return refuse(NOT_OPEN);
    const userId = await actionUser(ctx);
    if (!userId) return refuse(SIGN_IN);
    const { key, tokenHash } = await freshKey();
    const admitted: Admitted = await ctx.runMutation(internal.team.admitResend, { userId, id, tokenHash });
    return admitted.ok ? { ok: true, sent: await sendInvitation(ctx, admitted, key) } : admitted;
  },
});

/**
 * The holder takes a colleague off, takes back an invitation, or clears an ended one from the list: the row goes, and
 * the colleague is out at once. Works with the switch off too.
 */
export const remove = mutation({
  args: { id: v.id("teamMembers") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const userId = await getCurrentUserId(ctx);
    const row = await ctx.db.get("teamMembers", id);
    // Already gone: two presses, or a second tab.
    if (!row) return null;
    if (row.firmId !== userId) throw new Error("Access denied: that isn't your team");
    await ctx.db.delete("teamMembers", id);
    return null;
  },
});

// ============================================================================
// THE COLLEAGUE'S SIDE
// ============================================================================

async function rowByKey(ctx: QueryCtx | MutationCtx, key: string): Promise<Doc<"teamMembers"> | null> {
  if (!isTeamKey(key)) return null;
  const tokenHash = await hashTeamKey(key);
  const row = await ctx.db
    .query("teamMembers")
    .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
    .first();
  if (!row) return null;
  const firm = await ctx.db.get("users", row.firmId);
  return firm && firm.deletedAt === undefined ? row : null;
}

const invitationV = v.union(
  v.object({ state: v.literal("invalid") }),
  v.object({ state: v.literal("own") }),
  v.object({ state: v.literal("yours") }),
  v.object({ state: v.literal("used") }),
  /** Waiting for an answer. Past `expiresAt`, the page says it expired and `accept` refuses it. */
  v.object({ state: v.literal("open"), inviter: v.string(), expiresAt: v.number() }),
);

/** What the invitation page shows, read by the key. It changes nothing: only the page's Accept button accepts. */
export const invitation = query({
  args: { key: v.string() },
  returns: invitationV,
  handler: async (ctx, { key }) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    const row = teamOpen() && userId ? await rowByKey(ctx, key) : null;
    if (!row) return { state: "invalid" as const };
    if (row.firmId === userId) return { state: "own" as const };
    if (row.state === "member") return row.memberId === userId ? { state: "yours" as const } : { state: "used" as const };
    if (row.state !== "invited") return { state: "invalid" as const };
    return { state: "open" as const, inviter: row.invitedBy, expiresAt: row.expiresAt };
  },
});

/** The page's Accept button: the firm's cases open in the caller's account, and they start on them. */
export const accept = mutation({
  args: { key: v.string() },
  returns: doneV,
  handler: async (ctx, { key }) => {
    if (!teamOpen()) return refuse(NOT_OPEN);
    const userId = await getUserIdForLastingAccess(ctx);
    const row = await rowByKey(ctx, key);
    if (!row) return refuse(TEAM_NOT_VALID);
    if (row.firmId === userId) return refuse("This is your own team.");
    if (row.state === "member") return row.memberId === userId ? { ok: true as const } : refuse(TEAM_USED);
    if (row.state !== "invited") return refuse(TEAM_NOT_VALID);
    if (Date.now() > row.expiresAt) return refuse(TEAM_EXPIRED);
    if (!(await wasSentTo(ctx, userId, row.email))) return refuse(TEAM_OTHER_ADDRESS);
    if (!(await isManaging(ctx, userId))) return refuse(TEAM_WAITING_SIDE);
    const already = await ctx.db
      .query("teamMembers")
      .withIndex("by_memberId", (q) => q.eq("memberId", userId))
      .first();
    if (already) return refuse(TEAM_ALREADY_ON_ONE);
    await ctx.db.patch("teamMembers", row._id, { state: "member", memberId: userId, joinedAt: Date.now(), working: true });
    return { ok: true as const };
  },
});

/** The page's Decline button: the invitation ends, and its address and key are erased. */
export const decline = mutation({
  args: { key: v.string() },
  returns: doneV,
  handler: async (ctx, { key }) => {
    const userId = await getCurrentUserId(ctx);
    const row = await rowByKey(ctx, key);
    if (!row || row.state !== "invited") return refuse(TEAM_NOT_VALID);
    if (row.firmId === userId) return refuse("This is your own team.");
    await ctx.db.patch("teamMembers", row._id, endedPlace("colleague", Date.now()));
    return { ok: true as const };
  },
});

/** The caller's own place, whatever the switch says. */
async function myPlace(ctx: MutationCtx): Promise<Doc<"teamMembers"> | null> {
  const userId = await getCurrentUserId(ctx);
  return await ctx.db
    .query("teamMembers")
    .withIndex("by_memberId", (q) => q.eq("memberId", userId))
    .first();
}

/** The switch at the top of the app: the firm's cases, or their own. */
export const workOn = mutation({
  args: { team: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { team }) => {
    const row = await myPlace(ctx);
    if (row && (row.working === true) !== team) await ctx.db.patch("teamMembers", row._id, { working: team });
    return null;
  },
});

/** The colleague leaves the team: the firm's cases leave their account at once. */
export const leave = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const row = await myPlace(ctx);
    if (row) await ctx.db.patch("teamMembers", row._id, endedPlace("colleague", Date.now()));
    return null;
  },
});

// ============================================================================
// EXPIRY
// ============================================================================

/** Run by the daily retention job (convex/retention.ts), as clientCaseLinks.expireLinks is. */
export const expireInvites = internalMutation({
  args: { now: v.number() },
  returns: v.object({ expired: v.number(), deleted: v.number() }),
  handler: async (ctx, { now }) => {
    const due = async (state: "invited" | "ended") =>
      await ctx.db
        .query("teamMembers")
        .withIndex("by_state_and_expiresAt", (q) => q.eq("state", state).lt("expiresAt", now))
        .take(EXPIRE_BATCH);
    const waiting = await due("invited");
    for (const row of waiting) await ctx.db.patch("teamMembers", row._id, endedPlace("expired", now));
    // Read after the patches above, whose rows now end ENDED_KEEP_DAYS on.
    const ended = await due("ended");
    for (const row of ended) await ctx.db.delete("teamMembers", row._id);
    if (waiting.length === EXPIRE_BATCH || ended.length === EXPIRE_BATCH) await ctx.scheduler.runAfter(0, internal.team.expireInvites, { now });
    return { expired: waiting.length, deleted: ended.length };
  },
});
