/**
 * Moving an account to a new email.
 *
 * The person proves who they are (the account's password, or for an account with none a sign-in in the last 10
 * minutes), then the new address, by a code sent there. One write changes the account, its password sign-in and
 * everything filed under the old address (convex/lib/addressMove.ts), and every other session ends.
 *
 * The old address is told at once, with the new one masked, and for 7 days its email holds a link that undoes the
 * change. An undo goes back to the address its email was sent to, whatever happened since: it takes with it that change
 * and every later one, and leaves the earlier ones' links working, so whoever held the account first has the last word.
 *
 * Going back to an address left in the last week ends that change and the later ones the same way, with no undo for the
 * address it came from: whoever took an account can't take it back from the person who just did.
 *
 * Google's own sign-in row stays: it's matched by Google's number for the person, so the old Gmail still opens the
 * account until they stop it in Settings.
 *
 * Off until EMAIL_CHANGE_OPEN is "on" in Convex. Undoing and stopping work whatever the switch says.
 *
 * @module convex/emailMove
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, internalAction, internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { accountAddress, dropUnprovenPasswords } from "./lib/accountLinks";
import { endSessions, lockedByAdmin, signedInNow } from "./lib/accountLock";
import { moveAddress } from "./lib/addressMove";
import { getAdminEmail } from "./lib/admin";
import { getCurrentUserIdOrNull, getUserByEmail, isEmailVerified } from "./lib/auth";
import { getAuthSessionId } from "./lib/authUserId";
import { chargeAuthMail, recordAuthSend } from "./lib/authMailGate";
import { codeAsSent, generateSecureOTP } from "./lib/crypto";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { isEmailBlocked } from "./lib/emailBlocklist";
import { isPlausibleEmail } from "./lib/emailShape";
import { recordError } from "./lib/errorRecording";
import { SITE_URL } from "./lib/links";
import { maskedEmail } from "./lib/maskedEmail";
import { heldForUndo } from "./lib/movedFrom";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import { EASTERN_TIMEZONE, MS_PER_DAY, MS_PER_MINUTE } from "./lib/time";
import { keyedHash, makeUnsubscribeToken, verifyUnsubscribeToken } from "./lib/unsubscribeToken";

export const emailChangeOpen = (): boolean => process.env.EMAIL_CHANGE_OPEN === "on";

export const CODE_MS = 10 * MS_PER_MINUTE;
export const WRONG_CODES_MAX = 5;
export const UNDO_DAYS = 7;
/** How new a sign-in has to be to stand in for a password. */
const FRESH_SIGN_IN_MS = 10 * MS_PER_MINUTE;
const ASKS_A_DAY = { limit: 5, windowMs: MS_PER_DAY };

const secret = (): string => {
  const s = process.env.UNSUBSCRIBE_SECRET;
  if (!s) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return s;
};
const codeHash = (userId: string, code: string) => keyedHash(`email-move:${userId}:${codeAsSent(code)}`, secret());
const undoPurpose = (id: string): `email-undo:${string}` => `email-undo:${id}`;

const passwordsOf = (ctx: Pick<QueryCtx, "db">, userId: Id<"users">) =>
  ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (q) => q.eq("userId", userId).eq("provider", "password"))
    .collect();
const googlesOf = (ctx: Pick<QueryCtx, "db">, userId: Id<"users">) =>
  ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (q) => q.eq("userId", userId).eq("provider", "google"))
    .collect();
/** A password that signs in: set, and its address proved. */
const works = (row: Doc<"authAccounts">) => Boolean(row.secret && row.emailVerified);

/** The signed-in account when its email may change: open, not being deleted, its address proved, never the admin's. */
async function movable(ctx: QueryCtx): Promise<(Doc<"users"> & { email: string }) | null> {
  if (!emailChangeOpen()) return null;
  const userId = await getCurrentUserIdOrNull(ctx);
  const user = userId ? await ctx.db.get(userId) : null;
  if (!user?.email || user.deletedAt || isAdmins(user.email) || !(await isEmailVerified(ctx, user._id))) return null;
  if (await lockedByAdmin(ctx, user._id)) return null;
  return { ...user, email: user.email };
}
const isAdmins = (email: string) => accountAddress(getAdminEmail()) === accountAddress(email);

/** No account, no password sign-in and no undo holds the address. */
async function isFree(ctx: QueryCtx, to: string, userId: Id<"users">): Promise<boolean> {
  if (isAdmins(to) || (await getUserByEmail(ctx, to))) return false;
  const password = await ctx.db
    .query("authAccounts")
    .withIndex("providerAndAccountId", (q) => q.eq("provider", "password").eq("providerAccountId", to))
    .first();
  return !password && !(await heldForUndo(ctx, to, userId));
}

const TAKEN = "That address already has an account, or had one in the last few days. Use another one.";
const CLOSED = "Your email can't be changed right now.";
const refusal = v.object({ ok: v.literal(false), why: v.union(v.literal("password"), v.literal("signin"), v.literal("no")), message: v.string() });
const no = (message: string, why: "password" | "signin" | "no" = "no") => ({ ok: false as const, why, message });

/** What Settings shows beside the email. Null when there's nothing to offer. */
export const mine = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      /** The email can be changed here. */
      open: v.boolean(),
      hasPassword: v.boolean(),
      /** A Google sign-in made before the email changed still opens the account. */
      oldGoogle: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;
    return {
      open: (await movable(ctx)) !== null,
      hasPassword: (await passwordsOf(ctx, userId)).some(works),
      oldGoogle: (await oldGoogles(ctx, userId)).length > 0,
    };
  },
});

/** The account's Google sign-ins from before its newest change of email. */
async function oldGoogles(ctx: Pick<QueryCtx, "db">, userId: Id<"users">): Promise<Doc<"authAccounts">[]> {
  const last = await ctx.db
    .query("emailMoves")
    .withIndex("by_userId_and_movedAt", (q) => q.eq("userId", userId))
    .order("desc")
    .first();
  return last ? (await googlesOf(ctx, userId)).filter((g) => g._creationTime < last.movedAt) : [];
}

/** Who is asking, before anything is said about the new address. */
export const who = internalQuery({
  args: {},
  returns: v.union(v.null(), v.object({ email: v.string(), hasPassword: v.boolean(), fresh: v.boolean() })),
  handler: async (ctx) => {
    const user = await movable(ctx);
    if (!user) return null;
    const sessionId = await getAuthSessionId(ctx);
    const session = sessionId ? await ctx.db.get(sessionId) : null;
    return {
      email: user.email,
      hasPassword: (await passwordsOf(ctx, user._id)).some(works),
      fresh: session !== null && Date.now() - session._creationTime < FRESH_SIGN_IN_MS,
    };
  },
});

/** Counts the request, then keeps the code's hash for an address that's free. A new code replaces the last. */
export const keepCode = internalMutation({
  args: { to: v.string(), code: v.string() },
  returns: v.union(v.literal("kept"), v.literal("taken"), v.literal("often"), v.literal("closed")),
  handler: async (ctx, { to, code }) => {
    const user = await movable(ctx);
    if (!user || (await signedInNow(ctx)) !== user._id) return "closed" as const;
    if (!(await checkAndRecordRateLimit(ctx, user._id, "email_move", ASKS_A_DAY)).allowed) return "often" as const;
    await dropCodes(ctx, user._id);
    if (!(await isFree(ctx, to, user._id))) return "taken" as const;
    const id = await ctx.db.insert("emailMoveCodes", {
      userId: user._id,
      to,
      codeHash: await codeHash(user._id, code),
      expiresAt: Date.now() + CODE_MS,
      wrong: 0,
    });
    await ctx.scheduler.runAfter(CODE_MS, internal.emailMove.forgetCode, { id });
    return "kept" as const;
  },
});

async function dropCodes(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  for (const row of await ctx.db.query("emailMoveCodes").withIndex("by_userId", (q) => q.eq("userId", userId)).collect()) {
    await ctx.db.delete(row._id);
  }
}

export const forgetCode = internalMutation({
  args: { id: v.id("emailMoveCodes") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    if (await ctx.db.get(id)) await ctx.db.delete(id);
    return null;
  },
});

/** Asks for the change: checks the person, then emails a code to the new address. */
export const request = action({
  args: { email: v.string(), password: v.optional(v.string()) },
  returns: v.union(v.object({ ok: v.literal(true) }), refusal),
  handler: async (ctx, args): Promise<{ ok: true } | ReturnType<typeof no>> => {
    const me: { email: string; hasPassword: boolean; fresh: boolean } | null = await ctx.runQuery(internal.emailMove.who, {});
    if (!me) return no(CLOSED);
    const to = accountAddress(args.email);
    if (!isPlausibleEmail(to)) return no("Enter a valid email address.");
    if (to === me.email) return no("That's already your email.");
    if (me.hasPassword) {
      if (!args.password) return no("Enter your password.", "password");
      const answer: "right" | "wrong" | "often" = await ctx.runAction(internal.auth.checkPassword, { email: me.email, password: args.password });
      if (answer === "often") return no("Too many wrong passwords. Wait an hour and try again.", "password");
      if (answer === "wrong") return no("That isn't your password.", "password");
    } else if (!me.fresh) {
      return no("Sign in with Google again first, so we know it's you.", "signin");
    }

    const code = generateSecureOTP();
    const kept: "kept" | "taken" | "often" | "closed" = await ctx.runMutation(internal.emailMove.keepCode, { to, code });
    if (kept === "often") return no("You've asked for this five times today. Try again tomorrow.");
    if (kept === "closed") return no(CLOSED);
    // An address we never write to is answered like a taken one: a code that never comes would help nobody.
    if (kept === "taken" || isEmailBlocked(to)) return no(TAKEN);

    // The sign-in codes' own limits, counted before anything leaves; a full one throws in words the form shows.
    await chargeAuthMail(ctx, to);
    const [{ htmlAndText }, { VerificationCode }] = await Promise.all([import("./lib/emailRender"), import("../src/emails/VerificationCode")]);
    // Never queued: a code that arrives late is useless.
    const sent = await getResend().emails.send({
      from: "PERM Tracker <noreply@permtracker.app>",
      to: [to],
      subject: "PERM Tracker: Confirm your new email",
      ...(await htmlAndText(VerificationCode({ code, use: "email-change" }))),
    });
    if (sent.error) {
      await recordError(ctx, "action", "emailMove.request", new Error(`Resend: ${sent.error.name}`));
      return no("We couldn't send the code. Try again in a moment.");
    }
    await recordAuthSend(ctx, sent);
    return { ok: true };
  },
});

/** The code, typed: the change itself, all in this write. */
export const confirm = mutation({
  args: { code: v.string() },
  returns: v.union(v.object({ ok: v.literal(true), email: v.string() }), v.object({ ok: v.literal(false), message: v.string(), again: v.boolean() })),
  handler: async (ctx, { code }) => {
    const refuse = (message: string, again: boolean) => ({ ok: false as const, message, again });
    const user = await movable(ctx);
    if (!user || (await signedInNow(ctx)) !== user._id) return refuse(CLOSED, false);
    const row = await ctx.db.query("emailMoveCodes").withIndex("by_userId", (q) => q.eq("userId", user._id)).first();
    if (!row || row.expiresAt <= Date.now()) return refuse("That code has run out. Ask for a new one.", false);
    if ((await codeHash(user._id, code)) !== row.codeHash) {
      if (row.wrong + 1 >= WRONG_CODES_MAX) {
        await ctx.db.delete(row._id);
        return refuse("That's five wrong codes. Ask for a new one.", false);
      }
      await ctx.db.patch(row._id, { wrong: row.wrong + 1 });
      return refuse("That code isn't right. Check the newest email and try again.", true);
    }
    await ctx.db.delete(row._id);
    // Asked again here: the address may have opened an account since the code went out.
    if (!(await isFree(ctx, row.to, user._id))) return refuse(TAKEN, false);

    const now = Date.now();
    const from = accountAddress(user.email);
    // A password nobody proved signs in to nothing, and must not follow the account to an address it was never typed for.
    await dropUnprovenPasswords(ctx, user._id);
    // One password an account; a second could only be a fault, and two rows for one address would break its sign-in.
    const [password, ...spare] = await passwordsOf(ctx, user._id);
    if (password) await ctx.db.patch(password._id, { providerAccountId: row.to, emailVerified: row.to });
    for (const p of spare) await dropSignIn(ctx, p._id);
    await ctx.db.patch(user._id, { email: row.to });
    const moved = await moveAddress(ctx, { from, to: row.to, now, secret: secret() });
    const earlier = await movesOf(ctx, user._id);
    const left = earlier.find((m) => m.from === row.to);
    let undo: { id: Id<"emailMoves">; until: number } | undefined;
    if (left) {
      for (const m of earlier) if (m.movedAt >= left.movedAt) await ctx.db.delete(m._id);
    } else {
      const until = now + UNDO_DAYS * MS_PER_DAY;
      const id = await ctx.db.insert("emailMoves", { userId: user._id, movedAt: now, undoUntil: until, from, moved });
      await ctx.scheduler.runAt(until, internal.emailMove.forgetAddress, { id });
      undo = { id, until };
    }
    await endSessions(ctx, user._id, await getAuthSessionId(ctx));
    const google = !left && (await googlesOf(ctx, user._id)).length > 0;
    await ctx.scheduler.runAfter(0, internal.emailMove.tellOldAddress, { from, newEmail: maskedEmail(row.to), movedAt: now, google, undo });
    await ctx.scheduler.runAfter(0, internal.marketingEmail.moveContact, { from, to: row.to });
    return { ok: true as const, email: row.to };
  },
});

const movesOf = (ctx: Pick<QueryCtx, "db">, userId: Id<"users">) =>
  ctx.db
    .query("emailMoves")
    .withIndex("by_userId_and_movedAt", (q) => q.eq("userId", userId))
    .collect();

/** Seven days on: the old address goes. The time stays only while an older Google sign-in is still on the account. */
export const forgetAddress = internalMutation({
  args: { id: v.id("emailMoves") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (!row) return null;
    const older = (await googlesOf(ctx, row.userId)).some((g) => g._creationTime < row.movedAt);
    if (older) await ctx.db.patch(id, { from: undefined, moved: undefined });
    else await ctx.db.delete(id);
    return null;
  },
});

// ============================================================================
// The old address
// ============================================================================

export const undoUrl = async (from: string, id: string): Promise<string> =>
  `${SITE_URL}/prefs/email-undo?m=${encodeURIComponent(id)}&token=${encodeURIComponent(await makeUnsubscribeToken(from, secret(), undoPurpose(id)))}`;

const eastern = (at: number, withTime: boolean) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: EASTERN_TIMEZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit", timeZoneName: "short" } : {}),
  }).format(at);

/** Tells the old address, with the new one masked: that inbox may be someone else's now. */
export const tellOldAddress = internalAction({
  args: {
    from: v.string(),
    newEmail: v.string(),
    movedAt: v.number(),
    google: v.boolean(),
    undo: v.optional(v.object({ id: v.id("emailMoves"), until: v.number() })),
  },
  returns: v.null(),
  handler: async (ctx, { from, newEmail, movedAt, google, undo }): Promise<null> => {
    try {
      const props = {
        when: eastern(movedAt, true),
        newEmail,
        google,
        undo: undo ? { url: await undoUrl(from, undo.id), until: eastern(undo.until, false) } : undefined,
      };
      const [{ render }, { EmailChanged, emailChangedLines }] = await Promise.all([import("react-email"), import("../src/emails/EmailChanged")]);
      const lines = emailChangedLines(props);
      const result = await sendOrQueue(
        ctx,
        "email-moved",
        getResend(),
        {
          from: FROM_EMAIL,
          to: from,
          subject: "The email on your PERM Tracker account was changed",
          html: await render(EmailChanged(props)),
          text: [lines.what, ...(lines.google ? ["", lines.google] : []), ...(lines.undo ? ["", `${lines.undo.button}:`, lines.undo.url, "", lines.undo.about] : []), "", "PERM Tracker", SITE_URL, TEXT_LEGAL_LINE].join("\n"),
        },
        { priority: "high" },
      );
      if (result.error) await recordError(ctx, "action", "emailMove.tellOldAddress", new Error(`Resend: ${result.error.name}`));
    } catch (error) {
      await recordError(ctx, "action", "emailMove.tellOldAddress", error);
    }
    return null;
  },
});

/** The change an undo link names, while it can still be undone. */
async function undoable(ctx: Pick<QueryCtx, "db">, token: string, id: string): Promise<(Doc<"emailMoves"> & { from: string }) | null> {
  const moveId = ctx.db.normalizeId("emailMoves", id);
  if (!moveId) return null;
  const email = await verifyUnsubscribeToken(token, secret(), undoPurpose(moveId));
  const move = email ? await ctx.db.get(moveId) : null;
  return move?.from && move.from === email && move.undoUntil > Date.now() ? { ...move, from: move.from } : null;
}

/** For the page a link opens: opening it changes nothing. */
export const canUndo = internalQuery({
  args: { token: v.string(), id: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { token, id }) => (await undoable(ctx, token, id)) !== null,
});

/** The button on that page. */
export const undo = internalMutation({
  args: { token: v.string(), id: v.string() },
  returns: v.union(v.null(), v.object({ google: v.boolean() })),
  handler: async (ctx, args) => {
    const move = await undoable(ctx, args.token, args.id);
    const user = move ? await ctx.db.get(move.userId) : null;
    if (!move || !user?.email) return null;
    const now = Date.now();
    const current = accountAddress(user.email);
    const back = move.from;
    // Held for this account since it left, so only a fault could find someone else there.
    const there = await getUserByEmail(ctx, back);
    if (there && there._id !== user._id) throw new Error("email undo: the old address has another account");

    await ctx.db.patch(user._id, { email: back });
    if (current !== back) await moveAddress(ctx, { from: current, to: back, only: new Set(move.moved), now, secret: secret() });

    // No password works until this inbox sets one: a reset's code goes to it. The link proved the address.
    const [first, ...rest] = await passwordsOf(ctx, user._id);
    for (const row of rest) await dropSignIn(ctx, row._id);
    if (first) await ctx.db.patch(first._id, { providerAccountId: back, emailVerified: back, secret: undefined });
    else await ctx.db.insert("authAccounts", { userId: user._id, provider: "password", providerAccountId: back, emailVerified: back });
    if (first) await dropSignInCodes(ctx, first._id);
    // A Google account linked since came in by the address this undoes.
    const googles = await googlesOf(ctx, user._id);
    for (const g of googles) if (g._creationTime >= move.movedAt) await dropSignIn(ctx, g._id);

    await dropCodes(ctx, user._id);
    for (const m of await movesOf(ctx, user._id)) if (m.movedAt >= move.movedAt) await ctx.db.delete(m._id);
    await endSessions(ctx, user._id);
    if (current !== back) await ctx.scheduler.runAfter(0, internal.marketingEmail.moveContact, { from: current, to: back });
    return { google: googles.some((g) => g._creationTime < move.movedAt) };
  },
});

async function dropSignInCodes(ctx: MutationCtx, accountId: Id<"authAccounts">): Promise<void> {
  const codes = await ctx.db
    .query("authVerificationCodes")
    .withIndex("accountId", (q) => q.eq("accountId", accountId))
    .collect();
  for (const code of codes) await ctx.db.delete(code._id);
}
async function dropSignIn(ctx: MutationCtx, accountId: Id<"authAccounts">): Promise<void> {
  await dropSignInCodes(ctx, accountId);
  await ctx.db.delete(accountId);
}

/** "Stop signing in with that Google account": only once a password works, so nobody locks themselves out. */
export const stopOldGoogle = mutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId || !(await passwordsOf(ctx, userId)).some(works)) return false;
    const old = await oldGoogles(ctx, userId);
    for (const g of old) await dropSignIn(ctx, g._id);
    if (old.length > 0) await endSessions(ctx, userId, await getAuthSessionId(ctx));
    return old.length > 0;
  },
});
