/**
 * Changing an account's email (convex/emailMove.ts): who may ask, the code, everything that moves with the account, and
 * the undo sent to the old address.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { finishScheduledNow, settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import type { Id, TableNames } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { ratingKey } from "../alertRatings";
import { ADDRESS_HELD, authCallbacks } from "../auth";
import { undoUrl } from "../emailMove";
import { buildDefaultProfile } from "../lib/userDefaults";
import { EMAIL_TABLES } from "../lib/addressMove";
import { hashPassword } from "../lib/passwordHash";
import { notificationRef } from "../lib/notificationHelpers";
import { consentKey } from "../lib/policyConsentStore";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";
import { addWatcher } from "../lib/uscisWatchStore";
import schema from "../schema";

type T = ReturnType<typeof trackedTestContext>;
const OLD = "old@example.com";
const NEW = "new@example.com";
const THIRD = "third@example.com";
const PASSWORD = "a long password";
const SECRET = "test-unsubscribe-secret";
const DAY = 86_400_000;
const originalFetch = global.fetch;
let mail: { to: string | string[]; subject: string; html: string; text?: string }[] = [];

beforeEach(() => {
  mail = [];
  // The clock alone: the scheduled work still runs on real timers, and a job days away is called by hand.
  vi.useFakeTimers({ now: new Date("2026-12-26T19:10:00Z"), toFake: ["Date"] });
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("ADMIN_EMAIL", "admin@example.com");
  vi.stubEnv("EMAIL_CHANGE_OPEN", "on");
  global.fetch = (async (_url: unknown, init?: { body?: string }) => {
    const body = JSON.parse(init?.body ?? "{}") as (typeof mail)[number];
    if (body.subject) mail.push(body);
    return new Response(JSON.stringify({ id: "stub", unsubscribed: false }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const mailTo = (address: string) => mail.filter((m) => [m.to].flat().includes(address.toLowerCase()));
const last = <X>(list: X[]): X | undefined => list[list.length - 1];
const codeIn = (address: string) => /[2-9A-Z]{12}/.exec(last(mailTo(address))!.html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " "))![0];

/** An account signed in now, by a password, Google or both. */
async function account(t: T, how: { password?: boolean; google?: boolean }, email = OLD) {
  const secret = how.password ? await hashPassword(PASSWORD) : undefined;
  const made = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email, name: "Pat" });
    if (secret) await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, secret, emailVerified: email });
    if (how.google) await ctx.db.insert("authAccounts", { userId, provider: "google", providerAccountId: `google-${email}` });
    const session = await ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 30 * DAY });
    await ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 30 * DAY });
    return { userId, session };
  });
  return { ...made, as: t.withIdentity({ subject: `${made.userId}|${made.session}` }) };
}
type Account = Awaited<ReturnType<typeof account>>;

async function moveTo(t: T, a: Account, to: string, password: string | undefined = PASSWORD) {
  expect(await a.as.action(api.emailMove.request, { email: to, password })).toEqual({ ok: true });
  const done = await a.as.mutation(api.emailMove.confirm, { code: codeIn(to) });
  await finishScheduledNow(t);
  vi.advanceTimersByTime(60_000);
  return done;
}
const emailOf = (t: T, id: Id<"users">) => t.run(async (ctx) => (await ctx.db.get(id))?.email);
const linkIn = (address: string) => {
  const url = new URL(/https:\/\/permtracker\.app\/prefs\/email-undo\S+/.exec(last(mailTo(address).filter((m) => m.subject.includes("was changed")))!.text!)![0]);
  return { token: url.searchParams.get("token")!, id: url.searchParams.get("m")! };
};
const forget = async (t: T) => {
  for (const m of await rows(t, "emailMoves")) await t.mutation(internal.emailMove.forgetAddress, { id: m._id });
};
const rows = <N extends TableNames>(t: T, table: N) => t.run(async (ctx) => await ctx.db.query(table).collect());

describe("every table that holds an address", () => {
  it("is moved or left with a reason", () => {
    // Fields that read like an address and aren't one: a day, or a calendar's own Google account, a page.
    const other = new Set(["estimateRecords.to", "estimateRecords.from", "emailedEstimates.from", "quizResults.from", "emailedEstimates.to", "userProfiles.googleEmail", "supportEmails.resendEmailId"]);
    const held: string[] = [];
    for (const [table, def] of Object.entries(schema.tables)) {
      const fields = (def.validator as unknown as { fields?: Record<string, { kind: string }> }).fields ?? {};
      for (const [name, f] of Object.entries(fields)) {
        if (f.kind === "string" && /^(to|from|raterKey)$|email$/i.test(name) && !other.has(`${table}.${name}`)) held.push(table);
      }
    }
    const hashed = ["policyConsents", "alertUseConsents"];
    expect(held.length).toBeGreaterThan(20);
    expect([...new Set([...held, ...hashed])].sort()).toEqual(Object.keys(EMAIL_TABLES).sort());
  });
});

describe("asking for the change", () => {
  it("is closed until the switch is on, and never open to the admin's account", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true });
    const admin = await account(t, { password: true }, "admin@example.com");
    expect((await admin.as.query(api.emailMove.mine, {}))?.open).toBe(false);
    expect(await a.as.action(api.emailMove.request, { email: "admin@example.com", password: PASSWORD })).toMatchObject({ ok: false });
    vi.stubEnv("EMAIL_CHANGE_OPEN", "");
    expect((await a.as.query(api.emailMove.mine, {}))?.open).toBe(false);
    expect(await a.as.action(api.emailMove.request, { email: NEW, password: PASSWORD })).toMatchObject({ ok: false });
    expect(mail).toEqual([]);
  });

  it("needs the account's password, and says nothing about the address before it", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true, google: true });
    await account(t, { password: true }, NEW);
    expect(await a.as.action(api.emailMove.request, { email: NEW })).toMatchObject({ why: "password" });
    for (let i = 0; i < 10; i++) {
      expect(await a.as.action(api.emailMove.request, { email: NEW, password: "not it" })).toMatchObject({ why: "password", message: "That isn't your password." });
    }
    expect(await a.as.action(api.emailMove.request, { email: NEW, password: PASSWORD })).toMatchObject({ message: expect.stringContaining("Too many") });
    expect(mail).toEqual([]);
  });

  it("needs a sign-in from the last 10 minutes when the account has no password", async () => {
    const t = trackedTestContext();
    const a = await account(t, { google: true });
    vi.advanceTimersByTime(11 * 60_000);
    expect(await a.as.action(api.emailMove.request, { email: NEW })).toMatchObject({ why: "signin" });
    const again = await t.run((ctx) => ctx.db.insert("authSessions", { userId: a.userId, expirationTime: Date.now() + DAY }));
    expect(await t.withIdentity({ subject: `${a.userId}|${again}` }).action(api.emailMove.request, { email: NEW })).toEqual({ ok: true });
  });

  it("refuses an address that has an account, when asked and again when the code is typed", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true });
    await account(t, { google: true }, THIRD);
    expect(await a.as.action(api.emailMove.request, { email: THIRD, password: PASSWORD })).toMatchObject({ ok: false, why: "no" });
    expect(await a.as.action(api.emailMove.request, { email: NEW, password: PASSWORD })).toEqual({ ok: true });
    await account(t, { google: true }, NEW);
    expect(await a.as.mutation(api.emailMove.confirm, { code: codeIn(NEW) })).toMatchObject({ ok: false });
    expect(await emailOf(t, a.userId)).toBe(OLD);
  });

  it("drops a code after five wrong tries or ten minutes, and allows five asks a day", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true });
    const ask = (email = NEW) => a.as.action(api.emailMove.request, { email, password: PASSWORD });
    const type = (code: string) => a.as.mutation(api.emailMove.confirm, { code });
    await ask();
    for (let i = 0; i < 4; i++) expect(await type("222222222222")).toMatchObject({ ok: false, again: true });
    expect(await type("222222222222")).toMatchObject({ ok: false, again: false });
    expect(await type(codeIn(NEW))).toMatchObject({ ok: false });
    await ask();
    vi.advanceTimersByTime(10 * 60_000 + 1000);
    expect(await type(codeIn(NEW))).toMatchObject({ ok: false });
    for (let i = 0; i < 3; i++) await ask(`n${i}@example.com`);
    expect(await ask(THIRD)).toMatchObject({ message: expect.stringContaining("five times") });
    expect(await emailOf(t, a.userId)).toBe(OLD);
  });
});

describe("the change", () => {
  it("moves the sign-in, keeps this session and Google, and ends the others", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true, google: true });
    expect(await moveTo(t, a, "New@Example.com")).toEqual({ ok: true, email: NEW });
    expect((await rows(t, "authSessions")).map((s) => s._id)).toEqual([a.session]);
    const [password, google] = await rows(t, "authAccounts");
    expect(password).toMatchObject({ providerAccountId: NEW, emailVerified: NEW });
    expect(google).toMatchObject({ provider: "google", userId: a.userId });
    expect(await a.as.query(api.emailMove.mine, {})).toEqual({ open: true, hasPassword: true, oldGoogle: true });

    const notice = last(mailTo(OLD))!;
    expect(notice.text).toContain("n•••@example.com");
    expect(notice.text).not.toContain(NEW);
    expect(notice.text).toContain("Saturday, December 26, 2026 at 2:10 PM EST");
    expect(notice.text).toContain("Google sign-in with your old address still works.");
    // Stopping the old Google sign-in, now that a password works.
    expect(await a.as.mutation(api.emailMove.stopOldGoogle, {})).toBe(true);
    expect((await rows(t, "authAccounts")).map((r) => r.provider)).toEqual(["password"]);
  });

  it("never stops Google on an account with no password", async () => {
    const t = trackedTestContext();
    const a = await account(t, { google: true });
    await moveTo(t, a, NEW, undefined);
    expect(await a.as.mutation(api.emailMove.stopOldGoogle, {})).toBe(false);
    expect(await rows(t, "authAccounts")).toHaveLength(1);
  });

  it("takes everything filed under the address, once each, and a stop at either stays", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true });
    const now = Date.now();
    const on = { createdAt: now, confirmedAt: now };
    const oldStop = await makeUnsubscribeToken(OLD, SECRET, "case-unsubscribe");
    await t.run(async (ctx: MutationCtx) => {
      const put = async (email: string, caseNumber: string, more: object = {}) => ctx.db.insert("caseStatusAlerts", { email, caseNumber, ...on, ...more });
      const kept = await put(OLD, "G-100-26001-000001");
      await put(OLD, "G-100-26001-000002");
      await put(NEW, "G-100-26001-000002", { unsubscribedAt: now });
      await put(OLD, "G-100-26001-000003");
      await put(NEW, "G-100-26001-000003", { confirmedAt: undefined, unsubscribedAt: now });
      await ctx.db.insert("dolQueueAlerts", { email: OLD, filingMonth: "2025-09", ...on });
      await ctx.db.insert("bulletinAlerts", { email: OLD, category: "EB2", country: "INDIA", ...on });
      await ctx.db.insert("employerAlerts", { email: OLD, slug: "acme", employerName: "Acme", ...on });
      await ctx.db.insert("blockAlerts", { email: OLD, block: "IOE00000", ...on });
      await ctx.db.insert("monthAlerts", { email: OLD, form: "I-765", month: "2026-10", ...on });
      await ctx.db.insert("postedAlerts", { email: OLD, form: "I-485", ...on });
      await ctx.db.insert("policyAlerts", { email: OLD, groups: ["fees"], ...on });
      await ctx.db.insert("newsSubscribers", { email: OLD, ...on });
      await ctx.db.insert("newsletterSubscribers", { email: OLD, ...on, unsubscribedAt: now });
      for (const email of [OLD, NEW]) {
        await addWatcher(ctx, "IOE0000000001");
        await ctx.db.insert("uscisWatches", { email, receipt: "IOE0000000001", ...on });
      }
      await ctx.db.insert("policyConsents", { key: await consentKey(OLD), version: "2026-12-02", acceptedAt: now });
      await ctx.db.insert("alertUseConsents", { key: await consentKey(OLD), use: "receiptDate", shown: 2 });
      await ctx.db.insert("alertUseConsents", { key: await consentKey(NEW), use: "receiptDate", shown: 1, agreedAt: now });
      await ctx.db.insert("alertRatings", { key: await ratingKey(OLD, "G-100-26001-000001"), email: OLD, caseNumber: "G-100-26001-000001", score: 5, createdAt: now, updatedAt: now });
      await ctx.db.insert("alertRecipients", { email: OLD, lastSentDay: "2026-12-26", lastSentAt: now, emailsSent: 3 });
      await ctx.db.insert("alertRecipients", { email: NEW, lastSentDay: "2026-12-01", lastSentAt: now - 25 * DAY, emailsSent: 1 });
      await ctx.db.insert("congratsNoteOptOuts", { email: OLD, at: now });
      await ctx.db.insert("alertOutbox", {
        email: OLD, kind: "case", ref: `case:${kept}`, status: "queued", subject: "s", text: `Stop: https://permtracker.app/case-alert/unsubscribe?token=${oldStop}`,
        summary: { title: "t", line: "l", url: "https://permtracker.app/" }, createdAt: now,
      });
      const retry = { payload: JSON.stringify({ from: "x", to: OLD, subject: "s", text: oldStop }), queuedAt: now, nextAttemptAt: now + DAY, attempts: 1, lastError: "quota" };
      await ctx.db.insert("emailRetries", { kind: "case", to: OLD, ...retry, refs: [`case:${kept}`] });
      await ctx.db.insert("confirmationQueue", { kind: "digest", pool: "alertConfirmation", email: OLD, payload: JSON.stringify({ email: OLD }), queuedAt: now });
    });

    await moveTo(t, a, NEW);

    const cases = await rows(t, "caseStatusAlerts");
    expect(cases.every((c) => c.email === NEW)).toBe(true);
    // The second was stopped at the new address, and that stays; the third's stop was on a row nobody confirmed.
    expect(cases.map((c) => [c.caseNumber.slice(-1), c.unsubscribedAt !== undefined])).toEqual([["1", false], ["2", true], ["3", false]]);
    for (const table of ["dolQueueAlerts", "bulletinAlerts", "employerAlerts", "blockAlerts", "monthAlerts", "postedAlerts", "policyAlerts", "newsSubscribers", "newsletterSubscribers", "uscisWatches", "congratsNoteOptOuts", "confirmationQueue"] as const) {
      expect((await rows(t, table)).map((r) => r.email), table).toEqual([NEW]);
    }
    expect((await rows(t, "newsletterSubscribers"))[0]!.unsubscribedAt).toBeDefined();
    expect((await rows(t, "uscisReceipts"))[0]!.watchers).toBe(1);
    expect((await rows(t, "policyConsents")).map((r) => r.key)).toEqual([await consentKey(NEW)]);
    expect(await rows(t, "alertUseConsents")).toEqual([expect.objectContaining({ key: await consentKey(NEW), shown: 2, agreedAt: expect.any(Number) })]);
    expect((await rows(t, "alertRatings"))[0]).toMatchObject({ key: await ratingKey(NEW, "G-100-26001-000001"), email: NEW });
    expect(await rows(t, "alertRecipients")).toEqual([expect.objectContaining({ email: NEW, lastSentDay: "2026-12-26", emailsSent: 4 })]);
    const newStop = await makeUnsubscribeToken(NEW, SECRET, "case-unsubscribe");
    expect((await rows(t, "alertOutbox"))[0]).toMatchObject({ email: NEW, text: expect.stringContaining(newStop) });
    expect(JSON.parse((await rows(t, "emailRetries")).find((r) => r.kind === "case")!.payload)).toMatchObject({ to: NEW, text: newStop });
    expect(JSON.parse((await rows(t, "confirmationQueue"))[0]!.payload)).toEqual({ email: NEW });

    // An old email's one-click stop still stops it, and the old address's page never says where the mail goes.
    expect(await t.mutation(internal.caseAlerts.unsubscribeByToken, { token: oldStop })).toBe(true);
    expect((await rows(t, "caseStatusAlerts")).every((c) => c.unsubscribedAt !== undefined)).toBe(true);
    const page = await (await t.fetch(`/prefs?token=${await makeUnsubscribeToken(OLD, SECRET, "prefs")}`)).text();
    expect(page).toContain("moved to another email");
    expect(page).not.toMatch(/new@example|Acme|IOE0/);
  });

  it("holds the old address for a week, then forgets it", async () => {
    const t = trackedTestContext();
    const a = await account(t, { google: true });
    await moveTo(t, a, NEW, undefined);
    const open = () =>
      t.run((ctx) =>
        (authCallbacks.createOrUpdateUser as unknown as (c: unknown, x: unknown) => Promise<string>)(ctx, {
          type: "oauth", provider: { id: "google" }, existingUserId: null, profile: { email: OLD, emailVerified: true },
        }),
      );
    await expect(open()).rejects.toThrow(ADDRESS_HELD);
    vi.advanceTimersByTime(7 * DAY + 1000);
    await forget(t);
    const [row] = await rows(t, "emailMoves");
    expect(row).toMatchObject({ userId: a.userId });
    expect(row!.from ?? row!.moved).toBeUndefined();
    expect(await open()).not.toBe(a.userId);
  });
});

describe("undoing it", () => {
  const press = (t: T, link: { token: string; id: string }) => t.mutation(internal.emailMove.undo, link);

  it("takes a case note's waiting email to the new address, and back again", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true });
    const id = await t.run((ctx) =>
      ctx.db.insert("emailRetries", {
        kind: "notification:status change",
        to: OLD,
        payload: JSON.stringify({ to: [OLD], subject: "s" }),
        refs: [notificationRef("n1")],
        lastError: "x",
        queuedAt: Date.now(),
        nextAttemptAt: Date.now() + DAY,
        attempts: 1,
      }),
    );
    const waiting = async () => {
      const row = (await t.run((ctx) => ctx.db.get(id)))!;
      return [row.to, (JSON.parse(row.payload) as { to: string[] }).to[0]];
    };
    await moveTo(t, a, NEW);
    expect(await waiting()).toEqual([NEW, NEW]);
    await press(t, linkIn(OLD));
    await finishScheduledNow(t);
    expect(await waiting()).toEqual([OLD, OLD]);
  });

  it("puts the address and its follows back, signs everyone out, and leaves no password or newer Google", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true });
    const follow = (email: string, slug: string) =>
      t.run((ctx) => ctx.db.insert("employerAlerts", { email, slug, employerName: slug, createdAt: Date.now(), confirmedAt: Date.now() }));
    await follow(OLD, "mine");
    await moveTo(t, a, NEW);
    await follow(NEW, "since");
    await t.run((ctx) => ctx.db.insert("authAccounts", { userId: a.userId, provider: "google", providerAccountId: "theirs" }));
    const profile = () => t.run((ctx) => ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", a.userId)).unique());
    const kept = (await profile())?._id ?? (await t.run((ctx) => ctx.db.insert("userProfiles", buildDefaultProfile(a.userId))));
    await t.run((ctx) => ctx.db.patch(kept, { pushSubscription: '{"endpoint":"https://push.example/theirs"}', pushNotificationsEnabled: true }));

    // Opening the page changes nothing.
    const link = linkIn(OLD);
    expect(await (await t.fetch(`/prefs/email-undo?m=${link.id}&token=${encodeURIComponent(link.token)}`)).text()).toContain("Change it back");
    expect(await emailOf(t, a.userId)).toBe(NEW);
    expect(await press(t, { ...link, token: await makeUnsubscribeToken(NEW, SECRET, `email-undo:${link.id}`) })).toBeNull();

    expect(await press(t, link)).toEqual({ google: false });
    expect(await emailOf(t, a.userId)).toBe(OLD);
    expect((await rows(t, "employerAlerts")).map((r) => [r.slug, r.email])).toEqual([["mine", OLD], ["since", NEW]]);
    expect(await rows(t, "authSessions")).toEqual([]);
    expect((await profile())?.pushSubscription).toBeUndefined();
    const signIns = await rows(t, "authAccounts");
    expect(signIns).toEqual([expect.objectContaining({ provider: "password", providerAccountId: OLD, emailVerified: OLD })]);
    expect(signIns[0]!.secret).toBeUndefined();
    expect(await press(t, link)).toBeNull();
  });

  it("goes back to the address its email was sent to after a second change, and ends the later undo", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true });
    await moveTo(t, a, NEW);
    await moveTo(t, a, THIRD);
    const [first, second] = [linkIn(OLD), linkIn(NEW)];
    expect(await press(t, first)).not.toBeNull();
    expect(await emailOf(t, a.userId)).toBe(OLD);
    expect(await press(t, second)).toBeNull();
    expect(await emailOf(t, a.userId)).toBe(OLD);
  });

  it("still lets the first address undo after the second one has", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true });
    await moveTo(t, a, NEW);
    await moveTo(t, a, THIRD);
    const [first, second] = [linkIn(OLD), linkIn(NEW)];
    expect(await press(t, second)).not.toBeNull();
    expect(await emailOf(t, a.userId)).toBe(NEW);
    expect(await press(t, first)).not.toBeNull();
    expect(await emailOf(t, a.userId)).toBe(OLD);
  });

  it("gives the address an account came back from no way to take it again", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true });
    await moveTo(t, a, NEW);
    const first = linkIn(OLD);
    expect(await moveTo(t, a, OLD)).toMatchObject({ ok: true });
    expect(await rows(t, "emailMoves")).toEqual([]);
    expect(last(mailTo(NEW))!.subject).toContain("was changed");
    expect(last(mailTo(NEW))!.text).not.toContain("email-undo");
    expect(await press(t, first)).toBeNull();
    expect(await emailOf(t, a.userId)).toBe(OLD);
  });

  it("ends after seven days", async () => {
    const t = trackedTestContext();
    const a = await account(t, { password: true });
    await moveTo(t, a, NEW);
    const link = linkIn(OLD);
    expect(await undoUrl(OLD, link.id)).toContain(encodeURIComponent(link.token));
    vi.advanceTimersByTime(7 * DAY + 1000);
    expect(await press(t, link)).toBeNull();
    await forget(t);
    expect(await rows(t, "emailMoves")).toEqual([]);
  });
});
