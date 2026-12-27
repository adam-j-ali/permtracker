/**
 * A case's deadline reminders, sent to a second person too: a paralegal, or the employer's HR contact.
 *
 * ADDING ONE. The case's own account types an address on the case (`invite`). Checks run in this order, and nothing
 * is written or sent until all pass, except the charge in step 5 (v2/CLAUDE.md, "Charge a budget before the side
 * effect it guards"):
 *
 * 1. the address's shape (length first, then the pattern: convex/lib/reminderRecipients.ts);
 * 2. the case is the caller's, live, and not the sample case;
 * 3. the address isn't the account's own, and the account's own address is confirmed;
 * 4. the case has no second person yet (one per case);
 * 5. the account's daily cap (REMINDER_INVITES_PER_ACCOUNT), CHARGED for this try whatever comes next, so the
 *    refusal list and the blocklist can't be read by trying addresses: each try spends one of the day's;
 * 6. the shared daily pool (BUDGETS.reminderInvite) and the day's public ceiling, read without charging, so a full
 *    pool answers before the address is looked at; a refusal is counted for the admin panel and nothing is queued,
 *    because the owner is right there to try again tomorrow;
 * 7. the address isn't blocked, isn't on the refusal list (it said "Don't invite me again", or stopped this account's
 *    reminders), and this account hasn't invited it REMINDER_INVITES_PER_ADDRESS times already, a lapsed or removed
 *    invitation counting. The list and the count are read by the address's keyed hash (reminderAddressKey: any
 *    spelling of the same inbox is one key), never the address. All three get one answer (CANT_INVITE);
 * 8. then the pool is charged, the account's count for the address goes up, the row is written as "waiting" and the
 *    one invitation scheduled.
 *
 * THE INVITATION. One email, never repeated. Its Confirm link opens a page with a POST button (convex/http.ts): a GET
 * changes nothing, so a mail scanner opening the link confirms nothing. The link is an HMAC over the address, signed
 * for `reminder-confirm:<row id>` (convex/lib/unsubscribeToken.ts), so it confirms that row and no other, and a row
 * that was stopped or removed can't be brought back by replaying it. A waiting row is deleted 30 days after the
 * invitation (`expireInvites`, run by the daily retention job). Its "Don't invite me again" link (and its
 * List-Unsubscribe header) is signed for `reminder-decline:<row id>` and opens a page with a POST button too: it ends
 * the invitation and puts the address on the refusal list (`declineByToken`).
 *
 * THE REMINDERS. The daily reminder run (convex/deadlineDigest.ts) gives each confirmed person that case's reminders
 * due that day that the owner's own email switches allow (the master switch, "Deadline reminders" and each kind's
 * switch: emailsDeadlineReminder), in one email a day (`sendCopy`). Each send charges BUDGETS.reminderCopy before it
 * goes and stamps the Eastern day, so a second run the same day sends nothing. Every email carries a one-click stop,
 * in its List-Unsubscribe header and as a link, signed for `reminder-stop:<row id>:<account id>`. The Stop ends every
 * row of that account for that inbox that's still waiting or confirmed, on every case (`stopByToken`).
 *
 * THE REFUSAL LIST. "Don't invite me again" puts the address on a list that refuses every account; a reminder's Stop
 * puts it there for the account that added it only, and that entry goes with the account. Both are kept only as an
 * HMAC of the address's inbox under UNSUBSCRIBE_SECRET (table reminderRefusals). The list is never shown, can't be
 * read back as addresses, and can't be read by trying them: a refused address gets the same answer as a blocked or
 * twice-invited one, and each try spends one of the account's day.
 *
 * THE END. Stopping erases the address from each row it ends and keeps the row as "stopped", so the owner sees what
 * happened. The owner removing it deletes the row. It goes with its case (cases.remove, through clearCaseReferences)
 * and with the account (lib/deletion.ts), as the Privacy Policy says. Both emails carry the row's ref
 * (`reminder:<row id>`) into the retry queue, and every one of those paths, and the expiry of an invitation, drops
 * what's still waiting there first (dropReminderRetries), so a person who's gone never gets a retry.
 *
 * @module
 */
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { admitConfirmation, confirmationWouldWait } from "./confirmationQueue";
import { dropReminderRetries, dropRetries } from "./lib/alertOutboxStore";
import { BUDGETS, REMINDER_INVITES_PER_ACCOUNT, noteRefusal, windowFor } from "./lib/alertBudgets";
import { getCurrentUserId, getCurrentUserIdOrNull, getUserIdForLastingAccess, isEmailVerified } from "./lib/auth";
import { canonicalAddress } from "./lib/canonicalAddress";
import { formatDateForDisplay, formatRelativeDays } from "./lib/digestHelpers";
import { deadlineDigestWords } from "./lib/deadlineDigestWords";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { isEmailBlocked } from "./lib/emailBlocklist";
import { recordError } from "./lib/errorRecording";
import { SITE_URL } from "./lib/links";
import { createLogger } from "./lib/logging";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { liveCase } from "./lib/reminderRecipientStore";
import {
  INVITE_MS,
  REMINDER_COPY_KIND,
  REMINDER_INVITES_PER_ADDRESS,
  REMINDER_INVITE_KIND,
  confirmUrl,
  declineUrl,
  inviterName,
  normaliseRecipientEmail,
  reminderAddressKey,
  reminderConfirmPurpose,
  reminderCopySubject,
  reminderDeclinePurpose,
  reminderInviteSubject,
  reminderRef,
  reminderStopPurpose,
  safeCaseLine,
  sentenceStart,
  stopUrl,
  type CopyItem,
} from "./lib/reminderRecipients";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import { easternDay, emailStamp } from "./lib/time";
import { makeUnsubscribeToken, verifyUnsubscribeToken } from "./lib/unsubscribeToken";

const log = createLogger("ReminderRecipients");

/** The per-account cap's key in the rate-limit table. */
const ACCOUNT_LIMIT_ACTION = "reminder_invite_account";

/** Rows read for one case. A case holds one, so this is room to spare. */
const ROWS_PER_CASE = 5;

/** A token longer than this was never ours: refused before any work. */
const TOKEN_MAX = 512;

/** Waiting invitations one expiry run deletes; a longer backlog reschedules itself. */
const EXPIRE_BATCH = 200;

const statusV = v.union(v.literal("waiting"), v.literal("confirmed"), v.literal("stopped"));

const copyItemV = v.object({
  deadlineType: v.string(),
  deadlineDate: v.string(),
  daysUntil: v.number(),
  urgency: v.union(v.literal("overdue"), v.literal("urgent"), v.literal("upcoming"), v.literal("later")),
});

function secret(): string {
  const s = process.env.UNSUBSCRIBE_SECRET;
  if (!s) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return s;
}

async function rowsOf(ctx: QueryCtx | MutationCtx, caseId: Id<"cases">): Promise<Doc<"reminderRecipients">[]> {
  return await ctx.db
    .query("reminderRecipients")
    .withIndex("by_caseId", (q) => q.eq("caseId", caseId))
    .take(ROWS_PER_CASE);
}

/**
 * The one answer for an address we won't invite: on the refusal list, blocked, or invited by this account
 * REMINDER_INVITES_PER_ADDRESS times already. One answer for all, so trying addresses can't tell which refused.
 */
export const CANT_INVITE = "We can't send an invitation to that address.";

/** The account has tried REMINDER_INVITES_PER_ACCOUNT addresses today. */
const DAY_SPENT = `You've sent ${REMINDER_INVITES_PER_ACCOUNT.limit} invitations today. You can send more tomorrow.`;

/** The shared pool or the day's public ceiling is full: counted for the admin panel, nothing queued. */
async function poolFull(ctx: MutationCtx): Promise<{ ok: false; message: string }> {
  await noteRefusal(ctx, "reminderInvite");
  log.warn("reminder invitation refused: the day's pool or public ceiling is full");
  return { ok: false, message: "We've sent as many invitations as we can today. Please try again tomorrow." };
}

/** The refusal an address (by its keyed hash) gave one account, or every account when `userId` is undefined. */
async function refusalOf(
  ctx: QueryCtx | MutationCtx,
  addressKey: string,
  userId: Id<"users"> | undefined,
): Promise<Doc<"reminderRefusals"> | null> {
  return await ctx.db
    .query("reminderRefusals")
    .withIndex("by_userId_and_addressKey", (q) => q.eq("userId", userId).eq("addressKey", addressKey))
    .first();
}

/**
 * Whether an address (by its keyed hash) refused this account's invitations: "Don't invite me again", which refuses
 * every account, or a Stop on this account's reminders.
 */
async function isRefused(ctx: QueryCtx | MutationCtx, addressKey: string, userId: Id<"users">): Promise<boolean> {
  return (await refusalOf(ctx, addressKey, undefined)) !== null || (await refusalOf(ctx, addressKey, userId)) !== null;
}

/**
 * Put an address on the refusal list, once, as its keyed hash only: for one account (a reminder's Stop) or, with no
 * account, for every account ("Don't invite me again").
 */
async function refuseAddress(ctx: MutationCtx, email: string, userId?: Id<"users">): Promise<void> {
  const addressKey = await reminderAddressKey(email, secret());
  if (await refusalOf(ctx, addressKey, userId)) return;
  await ctx.db.insert("reminderRefusals", { addressKey, refusedAt: Date.now(), ...(userId ? { userId } : {}) });
}

/** This account's count of invitations to one address (by its keyed hash), or null when it never invited it. */
async function inviteCountOf(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  addressKey: string,
): Promise<Doc<"reminderInviteCounts"> | null> {
  return await ctx.db
    .query("reminderInviteCounts")
    .withIndex("by_userId_and_addressKey", (q) => q.eq("userId", userId).eq("addressKey", addressKey))
    .first();
}

/**
 * End a row because its person said no (Stop, or "Don't invite me again"): what's waiting for it in the retry queue
 * goes, the address is erased, and the row stays as "stopped" for the owner to see.
 */
async function endByPerson(ctx: MutationCtx, row: Doc<"reminderRecipients">): Promise<void> {
  await dropReminderRetries(ctx, row);
  // Patching a field to undefined deletes it: the address goes, the row stays for the owner to see.
  await ctx.db.patch("reminderRecipients", row._id, { status: "stopped", stoppedAt: Date.now(), email: undefined });
}

/** The statuses of a row that can still send or invite: a stopped row sends nothing. */
const LIVE_STATUSES = ["waiting", "confirmed"] as const;

/**
 * A Stop, for every case: end each of the account's rows that still invites or sends to the inbox `email` reaches,
 * under any spelling (canonicalAddress), as endByPerson does. Reads the account's waiting and confirmed rows only,
 * then ends the ones that match, so no row changes under the read. Returns how many it ended.
 */
async function endAccountRowsFor(ctx: MutationCtx, userId: Id<"users">, email: string): Promise<number> {
  const inbox = canonicalAddress(email);
  const matches: Doc<"reminderRecipients">[] = [];
  for (const status of LIVE_STATUSES) {
    for await (const row of ctx.db
      .query("reminderRecipients")
      .withIndex("by_userId_and_status", (q) => q.eq("userId", userId).eq("status", status))) {
      if (row.email && canonicalAddress(row.email) === inbox) matches.push(row);
    }
  }
  for (const row of matches) await endByPerson(ctx, row);
  return matches.length;
}

/**
 * Who the emails say asked: the account's display name in Settings, else its sign-in name, else nobody named. A case
 * shared with a client names its inviter the same way (convex/clientCaseLinks.ts).
 */
export async function inviterFor(ctx: QueryCtx | MutationCtx, userId: Id<"users">): Promise<string> {
  const user = await ctx.db.get("users", userId);
  let fullName: string | undefined;
  for await (const p of ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .order("desc")) {
    if (p.deletedAt === undefined) {
      fullName = p.fullName;
      break;
    }
  }
  return inviterName(fullName, user?.name);
}

/** The row a link names, by its id as the link carries it; null for one that isn't an id of this table. */
async function rowById(ctx: QueryCtx | MutationCtx, recipientId: string): Promise<Doc<"reminderRecipients"> | null> {
  if (recipientId.length > 64) return null;
  const id = ctx.db.normalizeId("reminderRecipients", recipientId);
  return id ? await ctx.db.get("reminderRecipients", id) : null;
}

// ============================================================================
// THE OWNER'S SIDE
// ============================================================================

/** The case's second person as its own account sees it, or null (none, or not the caller's case). */
export const forCase = query({
  args: { caseId: v.id("cases") },
  returns: v.union(
    v.null(),
    v.object({
      email: v.union(v.string(), v.null()),
      status: statusV,
      invitedAt: v.number(),
      confirmedAt: v.union(v.number(), v.null()),
      stoppedAt: v.union(v.number(), v.null()),
      inviteFailed: v.boolean(),
    }),
  ),
  handler: async (ctx, { caseId }) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;
    const caseDoc = await ctx.db.get("cases", caseId);
    if (!caseDoc || caseDoc.userId !== userId) return null;
    const row = (await rowsOf(ctx, caseId))[0];
    if (!row) return null;
    return {
      email: row.email ?? null,
      status: row.status,
      invitedAt: row.invitedAt,
      confirmedAt: row.confirmedAt ?? null,
      stoppedAt: row.stoppedAt ?? null,
      inviteFailed: row.inviteFailedAt !== undefined,
    };
  },
});

const inviteResult = v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() }));

/** Add a second person to the case's reminders and send them the one invitation. See the module's order of checks. */
export const invite = mutation({
  args: { caseId: v.id("cases"), email: v.string() },
  returns: inviteResult,
  handler: async (ctx, args) => {
    const userId = await getUserIdForLastingAccess(ctx);
    const email = normaliseRecipientEmail(args.email);
    if (!email) return { ok: false as const, message: "That email address doesn't look right." };

    const caseDoc = await ctx.db.get("cases", args.caseId);
    if (!caseDoc || caseDoc.userId !== userId || caseDoc.deletedAt !== undefined) {
      return { ok: false as const, message: "We couldn't find that case." };
    }
    if (caseDoc.isSample === true) {
      return { ok: false as const, message: "The sample case sends no reminders, so there's nothing to share." };
    }

    const user = await ctx.db.get("users", userId);
    if (user?.email && user.email.trim().toLowerCase() === email) {
      return { ok: false as const, message: "That's your own address. Your reminders already come to you." };
    }
    if (!(await isEmailVerified(ctx, userId))) {
      return { ok: false as const, message: "Confirm your own email address first, then you can add someone." };
    }
    if ((await rowsOf(ctx, args.caseId)).length > 0) {
      return { ok: false as const, message: "This case already has a second person. Remove them first to add someone else." };
    }

    // Every try from here on is charged to the account's day, whatever the address, so the refusal list and the
    // blocklist can't be read by trying addresses: a returned refusal still commits this charge.
    const perAccount = await checkAndRecordRateLimit(ctx, userId, ACCOUNT_LIMIT_ACTION, REMINDER_INVITES_PER_ACCOUNT);
    if (!perAccount.allowed) return { ok: false as const, message: DAY_SPENT };
    // A full pool answers before the address is looked at, so it answers every address alike.
    if (await confirmationWouldWait(ctx, "reminderInvite")) return await poolFull(ctx);

    const addressKey = await reminderAddressKey(email, secret());
    const invitedBefore = await inviteCountOf(ctx, userId, addressKey);
    if (
      isEmailBlocked(email) ||
      (await isRefused(ctx, addressKey, userId)) ||
      (invitedBefore !== null && invitedBefore.count >= REMINDER_INVITES_PER_ADDRESS)
    ) {
      return { ok: false as const, message: CANT_INVITE };
    }

    const pool = await admitConfirmation(ctx, "reminderInvite");
    if (!pool.allowed) return await poolFull(ctx);
    const now = Date.now();
    if (invitedBefore) {
      await ctx.db.patch("reminderInviteCounts", invitedBefore._id, { count: invitedBefore.count + 1, lastInvitedAt: now });
    } else {
      await ctx.db.insert("reminderInviteCounts", { userId, addressKey, count: 1, lastInvitedAt: now });
    }

    const recipientId = await ctx.db.insert("reminderRecipients", {
      userId,
      caseId: args.caseId,
      email,
      status: "waiting",
      invitedAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.reminderRecipients.sendInvite, { recipientId });
    return { ok: true as const };
  },
});

/** Take the case's second person off: nothing more is sent to them, and the address is deleted. */
export const remove = mutation({
  args: { caseId: v.id("cases") },
  returns: v.object({ removed: v.boolean() }),
  handler: async (ctx, { caseId }) => {
    const userId = await getCurrentUserId(ctx);
    const caseDoc = await ctx.db.get("cases", caseId);
    if (!caseDoc || caseDoc.userId !== userId) throw new ConvexError("That case isn't one of yours.");
    const rows = await rowsOf(ctx, caseId);
    for (const r of rows) {
      await dropReminderRetries(ctx, r);
      await ctx.db.delete("reminderRecipients", r._id);
    }
    return { removed: rows.length > 0 };
  },
});

// ============================================================================
// THE INVITATION
// ============================================================================

/** What the invitation needs, while the row still waits for it. */
export const inviteDetails = internalQuery({
  args: { recipientId: v.id("reminderRecipients") },
  returns: v.union(v.null(), v.object({ email: v.string(), inviter: v.string(), caseLine: v.string() })),
  handler: async (ctx, { recipientId }) => {
    const row = await ctx.db.get("reminderRecipients", recipientId);
    if (!row || row.status !== "waiting" || !row.email) return null;
    const caseDoc = await liveCase(ctx, row);
    if (!caseDoc) return null;
    return {
      email: row.email,
      inviter: await inviterFor(ctx, row.userId),
      // A title or employer that isn't plain text (isPlainText: a link, an address, a phone number) never reaches this address.
      caseLine: safeCaseLine(caseDoc.positionTitle, caseDoc.employerName),
    };
  },
});

/** The invitation couldn't go and won't be tried again: the owner's card says so. */
export const markInviteFailed = internalMutation({
  args: { recipientId: v.id("reminderRecipients") },
  returns: v.null(),
  handler: async (ctx, { recipientId }) => {
    const row = await ctx.db.get("reminderRecipients", recipientId);
    if (row && row.status === "waiting") await ctx.db.patch("reminderRecipients", recipientId, { inviteFailedAt: Date.now() });
    return null;
  },
});

/** The one invitation. Its pool was charged by `invite`, before this was scheduled. */
export const sendInvite = internalAction({
  args: { recipientId: v.id("reminderRecipients") },
  returns: v.null(),
  handler: async (ctx, { recipientId }) => {
    const details = await ctx.runQuery(internal.reminderRecipients.inviteDetails, { recipientId });
    if (!details) return null;
    try {
      const token = await makeUnsubscribeToken(details.email, secret(), reminderConfirmPurpose(recipientId));
      const link = confirmUrl(token, recipientId);
      const never = declineUrl(
        await makeUnsubscribeToken(details.email, secret(), reminderDeclinePurpose(recipientId)),
        recipientId,
      );
      let html: string | undefined;
      try {
        const { render } = await import("react-email");
        const { ReminderInvite } = await import("../src/emails/ReminderInvite");
        html = await render(
          ReminderInvite({ inviter: details.inviter, caseLine: details.caseLine, confirmUrl: link, declineUrl: never }),
        );
      } catch (error) {
        await recordError(ctx, "action", "reminderRecipients.sendInvite.render", error);
      }
      const result = await sendOrQueue(
        ctx,
        REMINDER_INVITE_KIND,
        getResend(),
        {
          from: FROM_EMAIL,
          to: details.email,
          subject: reminderInviteSubject(details.inviter),
          html,
          text: inviteText(details.inviter, details.caseLine, link, never),
          // The mail app's own Unsubscribe button is "Don't invite me again": a one-click POST to its page.
          headers: {
            "List-Unsubscribe": `<${never}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        },
        { priority: "public", refs: [reminderRef(recipientId)] },
      );
      if (result.error) {
        await recordError(ctx, "action", "reminderRecipients.sendInvite", new Error(`Resend: ${result.error.name}: ${result.error.message}`));
        await ctx.runMutation(internal.reminderRecipients.markInviteFailed, { recipientId });
      }
    } catch (error) {
      await recordError(ctx, "action", "reminderRecipients.sendInvite", error);
      await ctx.runMutation(internal.reminderRecipients.markInviteFailed, { recipientId });
    }
    return null;
  },
});

/** The invitation as plain text, for mail apps that show no HTML. */
export function inviteText(inviter: string, line: string, link: string, never: string): string {
  return [
    `Deadline reminders for ${line}`,
    "",
    `${sentenceStart(inviter)} tracks this PERM case on PERM Tracker and asked us to send you its deadline reminders too.`,
    "",
    "When one of its deadlines comes near, we'll email you its name and its date. The emails name the employer, the job title and the deadlines, and nothing else from the case. Each one has a link that stops them with one click.",
    "",
    "Confirm here (the page has one button):",
    link,
    "",
    "If you don't want these, ignore this email. Nothing more will be sent, and we'll delete your address in 30 days.",
    "",
    "Don't want to be asked again? Use this link, and no one on PERM Tracker can invite this address again.",
    `Don't invite me again: ${never}`,
    "",
    "PERM Tracker",
    SITE_URL,
    TEXT_LEGAL_LINE,
  ].join("\n");
}

/**
 * The Confirm button. Only a link signed for this row confirms it, only while it waits and inside its 30 days, and
 * only while its case and account are live. A row that was stopped or removed stays that way, whatever is replayed.
 */
export const confirmByToken = internalMutation({
  args: { token: v.string(), recipientId: v.string() },
  returns: v.union(
    v.null(),
    v.object({ state: v.union(v.literal("confirmed"), v.literal("already")), caseLine: v.string() }),
  ),
  handler: async (ctx, args) => {
    if (args.token.length > TOKEN_MAX) return null;
    const row = await rowById(ctx, args.recipientId);
    if (!row || !row.email) return null;
    const email = await verifyUnsubscribeToken(args.token, secret(), reminderConfirmPurpose(row._id));
    if (!email || email !== row.email) return null;
    const caseDoc = await liveCase(ctx, row);
    if (!caseDoc) return null;
    // The page the invitation's button lands on names the case as the invitation did.
    const line = safeCaseLine(caseDoc.positionTitle, caseDoc.employerName);
    if (row.status === "confirmed") return { state: "already" as const, caseLine: line };
    if (row.status !== "waiting" || Date.now() - row.invitedAt > INVITE_MS) return null;
    await ctx.db.patch("reminderRecipients", row._id, { status: "confirmed", confirmedAt: Date.now() });
    return { state: "confirmed" as const, caseLine: line };
  },
});

// ============================================================================
// STOPPING, AND THE INVITATIONS NOBODY CONFIRMED
// ============================================================================

/**
 * The stop link (and the mail app's own Unsubscribe button). It stops every reminder the account that added the
 * address sends that inbox, on every case: each of the account's rows for it that's waiting or confirmed, under any
 * spelling, has its address erased and is kept as "stopped" (endAccountRowsFor). So a link from an older email still
 * stops a row the owner added again after removing the first. The account can't invite the address again; other
 * accounts still can ("Don't invite me again", in an invitation, is what refuses them all), and their rows are left
 * alone. The link is signed for the row and the account, so it works the same once the owner has removed its row.
 * It answers "stopped" when it ended a row and "already" when the account had nothing left that sends to the inbox.
 * An account that's gone has no rows and no invitations left, so nothing is kept for it.
 */
export const stopByToken = internalMutation({
  args: { token: v.string(), recipientId: v.string(), userId: v.string() },
  returns: v.union(v.null(), v.literal("stopped"), v.literal("already")),
  handler: async (ctx, args) => {
    if (args.token.length > TOKEN_MAX || args.recipientId.length > 64 || args.userId.length > 64) return null;
    const email = await verifyUnsubscribeToken(args.token, secret(), reminderStopPurpose(args.recipientId, args.userId));
    if (!email) return null;
    // Whatever the row's state, nothing kept for this row in the retry queue goes to the address.
    const ref = reminderRef(args.recipientId);
    await dropRetries(ctx, email, (r) => (r.refs ?? []).includes(ref));
    const row = await rowById(ctx, args.recipientId);
    let userId: Id<"users">;
    if (row) {
      if (row.userId !== args.userId) return null;
      // A stopped row's address is erased; the link, signed for this row, says whose it was.
      if (row.status !== "stopped" && row.email !== email) return null;
      userId = row.userId;
    } else {
      const id = ctx.db.normalizeId("users", args.userId);
      if (!id || !(await ctx.db.get("users", id))) return "already" as const;
      userId = id;
    }
    await refuseAddress(ctx, email, userId);
    return (await endAccountRowsFor(ctx, userId, email)) > 0 ? ("stopped" as const) : ("already" as const);
  },
});

/**
 * "Don't invite me again", from the invitation (and its mail app's Unsubscribe button). The address goes on the
 * refusal list, so no account can invite it again, and the invitation it came in ends like a stop: its retries go, the
 * address is erased and the row stays as "stopped" for the owner. A valid link for a row that's already gone still
 * refuses the address. Only a link signed for this purpose does it.
 */
export const declineByToken = internalMutation({
  args: { token: v.string(), recipientId: v.string() },
  returns: v.union(v.null(), v.literal("declined")),
  handler: async (ctx, args) => {
    if (args.token.length > TOKEN_MAX || args.recipientId.length > 64) return null;
    const email = await verifyUnsubscribeToken(args.token, secret(), reminderDeclinePurpose(args.recipientId));
    if (!email) return null;
    await refuseAddress(ctx, email);
    const ref = reminderRef(args.recipientId);
    await dropRetries(ctx, email, (r) => (r.refs ?? []).includes(ref));
    const row = await rowById(ctx, args.recipientId);
    if (row && row.status !== "stopped" && row.email === email) await endByPerson(ctx, row);
    return "declined" as const;
  },
});

/**
 * Invitations nobody confirmed, deleted INVITE_DAYS after they were sent. Run by the daily retention job
 * (convex/retention.ts). Reads waiting rows only, oldest first, so the first young one ends the read.
 */
export const expireInvites = internalMutation({
  args: { now: v.number() },
  returns: v.object({ deleted: v.number() }),
  handler: async (ctx, { now }) => {
    const old = await ctx.db
      .query("reminderRecipients")
      .withIndex("by_status_and_invitedAt", (q) => q.eq("status", "waiting").lt("invitedAt", now - INVITE_MS))
      .take(EXPIRE_BATCH + 1);
    for (const row of old.slice(0, EXPIRE_BATCH)) {
      await dropReminderRetries(ctx, row);
      await ctx.db.delete("reminderRecipients", row._id);
    }
    // Guarded on progress: a run that deleted a full batch has more to do.
    if (old.length > EXPIRE_BATCH) await ctx.scheduler.runAfter(0, internal.reminderRecipients.expireInvites, { now });
    return { deleted: Math.min(old.length, EXPIRE_BATCH) };
  },
});

// ============================================================================
// THE DAILY REMINDERS
// ============================================================================

/** The confirmed second people of these cases (the day's cases with reminders due). */
export const copyTargets = internalQuery({
  args: { caseIds: v.array(v.id("cases")) },
  returns: v.array(v.object({ recipientId: v.id("reminderRecipients"), caseId: v.id("cases") })),
  handler: async (ctx, { caseIds }) => {
    const out: { recipientId: Id<"reminderRecipients">; caseId: Id<"cases"> }[] = [];
    for (const caseId of caseIds) {
      for (const row of await rowsOf(ctx, caseId)) {
        if (row.status === "confirmed" && row.email) out.push({ recipientId: row._id, caseId });
      }
    }
    return out;
  },
});

/**
 * Just before a reminder goes: the row is still confirmed with an address, its case and account are live, it hasn't
 * had today's reminder, and the pool has room. The pool is charged and the day stamped here, before the send.
 */
export const admitCopy = internalMutation({
  args: { recipientId: v.id("reminderRecipients") },
  returns: v.union(
    v.null(),
    v.object({
      email: v.string(),
      userId: v.id("users"),
      caseLine: v.string(),
      jobTitle: v.string(),
      employerName: v.string(),
    }),
  ),
  handler: async (ctx, { recipientId }) => {
    const row = await ctx.db.get("reminderRecipients", recipientId);
    if (!row || row.status !== "confirmed" || !row.email) return null;
    // An address blocked since it confirmed gets nothing, and spends nothing: the send would only be refused.
    if (isEmailBlocked(row.email)) return null;
    const today = easternDay(Date.now());
    if (row.lastSentDay === today) return null;
    const caseDoc = await liveCase(ctx, row);
    if (!caseDoc) return null;
    const pool = await checkAndRecordRateLimit(ctx, "all", BUDGETS.reminderCopy.key, windowFor("reminderCopy"));
    if (!pool.allowed) {
      await noteRefusal(ctx, "reminderCopy");
      log.warn("second-person reminder refused: the day's pool is full");
      return null;
    }
    await ctx.db.patch("reminderRecipients", recipientId, { lastSentDay: today });
    return {
      email: row.email,
      userId: row.userId,
      // Read on every send, so a case renamed after the person confirmed is filtered too.
      caseLine: safeCaseLine(caseDoc.positionTitle, caseDoc.employerName),
      jobTitle: caseDoc.positionTitle,
      employerName: caseDoc.employerName,
    };
  },
});

/** One day's reminders for one case, to its confirmed second person. */
export const sendCopy = internalAction({
  args: { recipientId: v.id("reminderRecipients"), items: v.array(copyItemV) },
  returns: v.null(),
  handler: async (ctx, { recipientId, items }) => {
    if (items.length === 0) return null;
    const admitted = await ctx.runMutation(internal.reminderRecipients.admitCopy, { recipientId });
    if (!admitted) return null;
    try {
      const token = await makeUnsubscribeToken(admitted.email, secret(), reminderStopPurpose(recipientId, admitted.userId));
      const stop = stopUrl(token, recipientId, admitted.userId);
      const checkedAt = emailStamp(Date.now());
      const overdue = items.filter((i) => i.urgency === "overdue").length;
      let html: string | undefined;
      try {
        const { render } = await import("react-email");
        const { ReminderCopy } = await import("../src/emails/ReminderCopy");
        html = await render(
          ReminderCopy({ caseLine: admitted.caseLine, items, checkedAt, stopUrl: stop }),
        );
      } catch (error) {
        await recordError(ctx, "action", "reminderRecipients.sendCopy.render", error);
      }
      const result = await sendOrQueue(
        ctx,
        REMINDER_COPY_KIND,
        getResend(),
        {
          from: FROM_EMAIL,
          to: admitted.email,
          subject: reminderCopySubject(items.length, overdue, admitted.jobTitle, admitted.employerName),
          html,
          text: copyText(admitted.caseLine, items, checkedAt, stop),
          headers: {
            "List-Unsubscribe": `<${stop}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        },
        // A retry kept for this row is dropped when the row stops or goes (dropReminderRetries).
        { refs: [reminderRef(recipientId)] },
      );
      if (result.error) {
        await recordError(ctx, "action", "reminderRecipients.sendCopy", new Error(`Resend: ${result.error.name}: ${result.error.message}`));
      }
    } catch (error) {
      await recordError(ctx, "action", "reminderRecipients.sendCopy", error);
    }
    return null;
  },
});

/** The reminders as plain text, for mail apps that show no HTML. It names nobody: the invitation said who asked. */
export function copyText(line: string, items: readonly CopyItem[], checkedAt: string, stop: string): string {
  const words = deadlineDigestWords(items.length, items.filter((i) => i.urgency === "overdue").length);
  return [
    `Deadline reminders for ${line}`,
    "",
    `${words.headline}. Here's what's due, most urgent first.`,
    "",
    ...items.map((i) => `- ${i.deadlineType}: ${formatDateForDisplay(i.deadlineDate)} (${formatRelativeDays(i.daysUntil).toLowerCase()})`),
    "",
    `You confirmed these reminders. Checked ${checkedAt}.`,
    "",
    `Stop these reminders: ${stop}`,
    "",
    "PERM Tracker",
    SITE_URL,
    TEXT_LEGAL_LINE,
  ].join("\n");
}
