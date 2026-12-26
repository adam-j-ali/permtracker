/**
 * Access that outlasts a session (the extension's sign-in, an API key, a webhook, a calendar address, a link anyone can
 * open, a linked chat, an invitation, a connected calendar, a browser's notifications) is made only by a session that's
 * still open at the write itself. Each is asked for with a token from before a password reset, and then with the reset
 * landing between the action's own look and its write: the write alone, called with the old token.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/alertChannels", async (original) => ({
  ...(await original<typeof import("../../src/lib/alertChannels")>()),
  TELEGRAM_ON: true,
}));
vi.mock("node:dns/promises", () => ({ lookup: async () => [{ address: "93.184.216.34", family: 4 }] }));

const { settleScheduled, trackedTestContext } = await import("../../test-utils/convexSettle");
const { api, internal } = await import("../_generated/api");
const { hashClientLinkKey } = await import("../lib/clientCaseLinks");
const { buildDefaultProfile } = await import("../lib/userDefaults");
const { default: schema } = await import("../schema");

type T = ReturnType<typeof trackedTestContext>;
type Made = Awaited<ReturnType<typeof setup>>;
type As = ReturnType<T["withIdentity"]>;

const EXT = "abcdefghijklmnopabcdefghijklmnop";
const PAT = "pat@example.com";
const DAY = 86_400_000;
const HASH = "a".repeat(64);
const GOOGLE = {
  accessToken: "access-123",
  refreshToken: "refresh-456",
  expiryTime: 1_900_000_000_000,
  email: PAT,
  scopes: ["https://www.googleapis.com/auth/calendar.events"],
};
const PUSH = JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/abc123", keys: { p256dh: "p", auth: "a" } });

beforeEach(() => {
  vi.stubEnv("EXTENSION_IDS", EXT);
  vi.stubEnv("OAUTH_ENCRYPTION_KEY", "b".repeat(64));
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123456:test-token-not-real");
  vi.stubEnv("TELEGRAM_ACCOUNT_LINK", "on");
  vi.stubEnv("IP_HASH_SECRET", "test-ip-secret");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-unsubscribe-secret");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("ADMIN_EMAIL", "admin@example.com");
  vi.stubEnv("EMAIL_CHANGE_OPEN", "on");
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) =>
    String(input instanceof Request ? input.url : input).startsWith("https://api.telegram.org/")
      ? Response.json({ ok: true, result: { id: 1, is_bot: true, username: "PermTrackerTestBot" } })
      : Response.json({ id: "sent" }),
  );
});
afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const CASE = {
  caseNumber: "G-100-26001-123456",
  employerName: "ACME Robotics",
  positionTitle: "Engineer",
  caseStatus: "eta9089",
  progressStatus: "filed",
  rfiEntries: [],
  rfeEntries: [],
  notes: [],
  isProfessionalOccupation: false,
  isFavorite: false,
  priorityLevel: "normal",
  tags: [],
  calendarSyncEnabled: false,
  documents: [],
  recruitmentApplicantsCount: 0,
  additionalRecruitmentMethods: [],
  createdAt: 1,
  updatedAt: 1,
};

/** Pat, signed in on two devices, with a case; and someone else, signed in on one. */
async function setup() {
  const t = trackedTestContext();
  const ids = await t.run(async (ctx) => {
    const expirationTime = Date.now() + 30 * DAY;
    const pat = await ctx.db.insert("users", { email: PAT, name: "Pat" });
    await ctx.db.insert("authAccounts", { userId: pat, provider: "password", providerAccountId: PAT, secret: "x", emailVerified: PAT });
    await ctx.db.insert("userProfiles", { ...buildDefaultProfile(pat), jobTitle: "Immigration attorney" });
    const caseId = await ctx.db.insert("cases", { userId: pat, ...CASE } as never);
    const other = await ctx.db.insert("users", { email: "other@example.com" });
    return {
      pat,
      caseId,
      left: await ctx.db.insert("authSessions", { userId: pat, expirationTime }),
      here: await ctx.db.insert("authSessions", { userId: pat, expirationTime }),
      others: await ctx.db.insert("authSessions", { userId: other, expirationTime }),
    };
  });
  const as = (session: string) => t.withIdentity({ subject: `${ids.pat}|${session}` });
  return { t, ...ids, as, resetFrom: () => t.mutation(internal.users.afterPasswordReset, { email: PAT, keep: ids.here }) };
}

/** Everything stored that opens the account later, whole: a refusal leaves it as it was. */
const kept = (t: T) =>
  t.run(async (ctx) => {
    const rows = await Promise.all(
      (["extensionSessions", "apiKeys", "webhookEndpoints", "webhookWatches", "calendarFeeds", "telegramAccounts", "recruitmentShares", "clientCaseLinks", "reminderRecipients", "emailMoveCodes"] as const).map(
        (table) => ctx.db.query(table).collect(),
      ),
    );
    const [profile] = await ctx.db.query("userProfiles").collect();
    return JSON.stringify([rows, profile!.googleRefreshToken ?? null, profile!.pushSubscription ?? null]);
  });

type Door = {
  /** What a person presses, all the way through. */
  press: (as: As, m: Made) => Promise<unknown>;
  /** The write behind it, when the press is an action that looks first. */
  write?: (as: As, m: Made) => Promise<unknown>;
  /** What has to be there first. */
  before?: (as: As, m: Made) => Promise<unknown>;
};

const endpoint = (as: As) => as.action(api.webhooks.createEndpoint, { url: "https://hooks.example.com/perm", events: ["case.status_changed"] });
const firstId = (m: Made, table: "webhookEndpoints" | "clientCaseLinks") => m.t.run(async (ctx) => (await ctx.db.query(table).first())!._id);
const firstKey = (m: Made) => m.t.run(async (ctx) => (await ctx.db.query("apiKeys").first())!.keyId);
const askMove = (as: As) => as.mutation(internal.emailMove.keepCode, { to: "new@example.com", code: "CODE00000001" });
const LINK_KEY = `pcl_${"K".repeat(40)}`;
const invite = (as: As, m: Made) => as.action(api.clientCaseLinks.invite, { caseId: m.caseId, email: "client@example.com" });

const DOORS: Record<string, Door> = {
  "the Chrome extension": {
    press: (as) => as.action(api.extensionLink.connect, { extensionId: EXT }),
    write: (as, m) => as.mutation(internal.extensionLink.insertSession, { userId: m.pat, tokenHash: HASH, extensionId: EXT }),
  },
  "an API key": {
    press: (as) => as.action(api.apiKeys.create, { name: "k" }),
    write: (as, m) => as.mutation(internal.apiKeys.insertKey, { userId: m.pat, keyHash: HASH, keyId: "abcd1234", name: "k", newAccount: "acct_x" }),
  },
  "an API key made from an older one": {
    before: (as) => as.action(api.apiKeys.create, { name: "k" }),
    press: async (as, m) => as.action(api.apiKeys.rotate, { keyId: await firstKey(m) }),
    write: async (as, m) =>
      as.mutation(internal.apiKeys.insertKey, { userId: m.pat, keyHash: HASH, keyId: "abcd1234", name: "k", newAccount: "acct_x", replaces: await firstKey(m) }),
  },
  "a webhook": {
    press: endpoint,
    write: (as, m) =>
      as.mutation(internal.webhooks.insertEndpoint, {
        userId: m.pat,
        url: "https://hooks.example.com/perm",
        events: ["case.status_changed"],
        secretEnc: "x",
        secretHint: "abcd",
        newAccount: "acct_x",
      }),
  },
  "a webhook's new secret": {
    before: endpoint,
    press: async (as, m) => as.action(api.webhooks.rotateSecret, { endpointId: await firstId(m, "webhookEndpoints") }),
    write: async (as, m) =>
      as.mutation(internal.webhooks.replaceSecret, { userId: m.pat, endpointId: await firstId(m, "webhookEndpoints"), secretEnc: "y", secretHint: "wxyz" }),
  },
  "a webhook's watch": {
    press: (as) => as.action(api.webhooks.addWatch, { kind: "case", target: "G-100-26001-123456" }),
    write: (as, m) => as.mutation(internal.webhooks.insertWatch, { userId: m.pat, kind: "case", target: "G-100-26001-123456", newAccount: "acct_x" }),
  },
  "a calendar address": {
    press: (as, m) => as.action(api.calendarFeeds.create, { caseId: m.caseId }),
    write: (as, m) => as.mutation(internal.calendarFeeds.replace, { userId: m.pat, caseId: m.caseId, tokenHash: HASH }),
  },
  "a Telegram chat": {
    press: (as) => as.action(api.telegramAccount.connect, {}),
    write: (as, m) => as.mutation(internal.telegramAccount.saveCode, { userId: m.pat, codeHash: HASH }),
  },
  "a recruitment record's link": {
    press: (as, m) => as.action(api.recruitmentShares.create, { caseId: m.caseId }),
    write: (as, m) => as.mutation(internal.recruitmentShares.insertLink, { userId: m.pat, caseId: m.caseId, tokenHash: HASH }),
  },
  "a client's invitation": {
    press: invite,
    write: (as, m) => as.mutation(internal.clientCaseLinks.admitInvite, { userId: m.pat, caseId: m.caseId, email: "client@example.com", tokenHash: HASH }),
  },
  "a client's invitation, sent again": {
    before: invite,
    press: async (as, m) => as.action(api.clientCaseLinks.resend, { linkId: (await firstId(m, "clientCaseLinks")) as never }),
    write: async (as, m) => as.mutation(internal.clientCaseLinks.admitResend, { userId: m.pat, linkId: (await firstId(m, "clientCaseLinks")) as never, tokenHash: HASH }),
  },
  "a Google calendar": { press: (as) => as.mutation(api.googleAuth.storeGoogleTokens, GOOGLE) },
  "a browser's notifications": { press: (as) => as.mutation(api.users.savePushSubscription, { subscription: PUSH }) },
  "a second person's reminders": {
    press: (as, m) => as.mutation(api.reminderRecipients.invite, { caseId: m.caseId, email: "second@example.com" }),
  },
  "a code to change the email": { press: askMove },
  "a new email": { before: askMove, press: (as) => as.mutation(api.emailMove.confirm, { code: "CODE00000001" }) },
  "someone else's case, shared with this account": {
    before: (_, m) =>
      m.t.run(async (ctx) => {
        const ownerId = (await ctx.db.get(m.others))!.userId;
        const caseId = await ctx.db.insert("cases", { userId: ownerId, ...CASE } as never);
        const now = Date.now();
        await ctx.db.insert("clientCaseLinks", {
          ownerId,
          caseId,
          email: PAT,
          sharedBy: "Other",
          tokenHash: await hashClientLinkKey(LINK_KEY),
          status: "invited",
          invitedAt: now,
          lastSentAt: now,
          sentCount: 1,
          expiresAt: now + DAY,
        });
      }),
    press: (as) => as.mutation(api.clientCaseLinks.accept, { key: LINK_KEY }),
  },
};

/** A refusal in any of the ways these answer. */
async function refused(call: Promise<unknown>): Promise<boolean> {
  try {
    const answer = await call;
    return answer === "closed" || (answer as { ok?: boolean } | null)?.ok === false;
  } catch (error) {
    return /not authenticated/i.test(String(error));
  }
}

describe.each(Object.entries(DOORS))("%s", (_, door) => {
  async function ready() {
    const m = await setup();
    await door.before?.(m.as(m.here), m);
    return { ...m, was: await kept(m.t) };
  }

  it("is made by an open session", async () => {
    const m = await ready();
    expect(await refused(door.press(m.as(m.here), m))).toBe(false);
    expect(await kept(m.t)).not.toBe(m.was);
  });

  it("is refused to a device signed out by a password reset", async () => {
    const m = await ready();
    await m.resetFrom();
    expect(await refused(door.press(m.as(m.left), m))).toBe(true);
    expect(await kept(m.t)).toBe(m.was);
  });

  it("is refused at the write: after a reset, past the session's end, on another person's session, to nobody", async () => {
    const m = await ready();
    const write = door.write ?? door.press;
    await m.t.run((ctx) => ctx.db.patch(m.left, { expirationTime: Date.now() - 1 }));
    expect(await refused(write(m.as(m.left), m)), "past its end").toBe(true);
    expect(await refused(write(m.as(m.others), m)), "another person's session").toBe(true);
    expect(await refused(write(m.as("not-a-session"), m)), "no session of ours").toBe(true);
    await m.resetFrom();
    expect(await refused(write(m.as(m.left), m)), "after a reset").toBe(true);
    if (door.write) expect(await refused(write(m.t as unknown as As, m)), "nobody signed in").toBe(true);
    expect(await kept(m.t)).toBe(m.was);
  });
});

describe("a Telegram code made before a reset", () => {
  const link = (t: T) =>
    t.mutation(internal.telegramAccount.linkFromChat, { chatId: "5151", chatHash: "c".repeat(64), codeHash: HASH });
  const rows = (t: T) => t.run((ctx) => ctx.db.query("telegramAccounts").collect());

  it("links no chat after it, and a chat linked before stays linked", async () => {
    const m = await setup();
    await m.as(m.left).mutation(internal.telegramAccount.saveCode, { userId: m.pat, codeHash: HASH });
    await m.resetFrom();
    await link(m.t);
    expect((await rows(m.t))[0]!.chatId).toBeUndefined();

    await m.as(m.here).mutation(internal.telegramAccount.saveCode, { userId: m.pat, codeHash: HASH });
    await link(m.t);
    await m.as(m.here).mutation(internal.telegramAccount.saveCode, { userId: m.pat, codeHash: "d".repeat(64) });
    await m.resetFrom();
    await m.t.mutation(internal.telegramAccount.linkFromChat, { chatId: "6262", chatHash: "e".repeat(64), codeHash: "d".repeat(64) });
    expect(await rows(m.t)).toMatchObject([{ chatId: "5151" }]);
  });
});

// A new kind of key can't be added without the check: any table that holds an account and a secret.
it("every write that files a secret for an account asks for the open session itself", () => {
  const SECRET = /^(tokenHash|keyHash|codeHash|secretEnc)$/;
  const tables = Object.entries(schema.tables)
    .filter(([, table]) => {
      const fields = Object.keys((table as unknown as { validator: { fields?: object } }).validator.fields ?? {});
      return fields.some((f) => SECRET.test(f)) && fields.some((f) => f === "userId" || f === "ownerId");
    })
    .map(([name]) => name);
  expect(tables).toEqual(expect.arrayContaining(["apiKeys", "extensionSessions", "webhookEndpoints", "calendarFeeds", "telegramAccounts", "recruitmentShares", "clientCaseLinks", "emailMoveCodes"]));
  const sources = import.meta.glob<string>("../*.ts", { query: "?raw", import: "default", eager: true });
  const writes = Object.entries(sources).flatMap(([file, text]) =>
    text
      .split(/^(?=export const |export async function |async function |const \w+ = )/m)
      .filter((block) => tables.some((table) => block.includes(`db.insert("${table}"`)))
      .map((block) => ({ file, name: /(?:const|function) (\w+)/.exec(block)?.[1], asks: /signedInNow\(|getUserIdForLastingAccess\(/.test(block) })),
  );
  expect(writes.length).toBeGreaterThanOrEqual(tables.length);
  expect(writes.filter((w) => !w.asks)).toEqual([]);
});
