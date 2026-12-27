/**
 * Every way one person can reach one account: Google and a password on the same address, in either order, the address
 * typed in another casing, a code still waiting, a password asked for on an account that has only Google, and an
 * account deleted and made again. These drive the live password provider (its guarded authorize) and Convex Auth's own
 * store mutation, so the library's account linking runs as it does in production; only the outgoing code email is
 * caught, and its code read here.
 */
import { ConvexError } from "convex/values";
import { Webhook } from "svix";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { authRateLimitText } from "../../src/lib/auth/rateLimitText";
import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { passwordProvider } from "../auth";
import { BUDGETS } from "../lib/alertBudgets";
import { AUTH_MAIL_REFUSED, CODES_ASKED_OFTEN } from "../lib/authMailGate";
import { CODE_PASSWORD_WRONG } from "../lib/codeLink";
import { subscriptionRows } from "../lib/mailKinds";
import { ACCOUNT_LOCKED_TEXT } from "../lib/suspension";
import { hashPass, issuePass, newPass, PASS_REFUSED } from "../lib/turnstilePass";

type Tag = { name: string; value: string };
const mail = vi.hoisted(() => ({ codes: [] as string[], to: [] as string[], tags: [] as (Tag[] | undefined)[], n: 0, down: false }));

// Each code the providers make is recorded, so a test can type it back as the person would.
vi.mock("../lib/crypto", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/crypto")>();
  return {
    ...real,
    generateSecureOTP: () => {
      mail.n += 1;
      const code = `CODE${String(mail.n).padStart(8, "0")}`;
      mail.codes.push(code);
      return code;
    },
  };
});

// The code email leaves through Resend's SDK; here it goes nowhere and its address is kept.
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (m: { to: string[]; tags?: Tag[] }) => {
        if (mail.down) return { data: null, error: { name: "application_error", message: "down" }, headers: null };
        mail.to.push(...m.to);
        mail.tags.push(m.tags);
        return { data: { id: "sent" }, error: null, headers: null };
      },
    };
  },
}));

type T = ReturnType<typeof createTestContext>;
type Params = Record<string, string | undefined>;

/** The authorize convexAuth() runs: `options` merged over the provider, as provider_utils.js does. */
const live = { ...passwordProvider, ...passwordProvider.options };

/**
 * An action's ctx over the test backend. The library calls its store by name ("auth:store"); everything else is a
 * function reference.
 */
function actionCtx(t: T) {
  return {
    runMutation: (ref: unknown, args: unknown) =>
      t.mutation((typeof ref === "string" ? internal.auth.store : ref) as typeof internal.auth.store, args as never),
    runQuery: (ref: unknown, args: unknown) => (t.query as (r: unknown, a: unknown) => Promise<unknown>)(ref, args),
    runAction: (ref: unknown, args: unknown) => (t.action as (r: unknown, a: unknown) => Promise<unknown>)(ref, args),
    scheduler: { runAfter: async () => null },
    auth: { config: { theme: {} }, getUserIdentity: async () => null },
  } as unknown as Parameters<typeof live.authorize>[1];
}

const flow = (t: T, params: Params) => live.authorize(params, actionCtx(t));

/** A pass from a passed Turnstile check, as the sign-up and reset forms carry. */
async function pass(t: T): Promise<string> {
  const p = newPass();
  await t.run(async (ctx) => issuePass(ctx, await hashPass(p), Date.now()));
  return p;
}

const lastCode = () => mail.codes[mail.codes.length - 1]!;

async function signUp(t: T, email: string, password: string, name?: string) {
  return flow(t, { flow: "signUp", email, password, name, turnstilePass: await pass(t) });
}
const verify = (t: T, email: string, code = lastCode()) => flow(t, { flow: "email-verification", email, code });
const signIn = (t: T, email: string, password: string) => flow(t, { flow: "signIn", email, password });
/** The code leaves after the answer, so each ask waits for it. */
async function askReset(t: T, email: string) {
  const answer = await flow(t, { flow: "reset", email, turnstilePass: await pass(t) });
  await new Promise((done) => setTimeout(done, 1));
  await t.finishInProgressScheduledFunctions();
  return answer;
}
const finishReset = (t: T, email: string, newPassword: string, code = lastCode()) =>
  flow(t, { flow: "reset-verification", email, code, newPassword });

/** A Google sign-in as the library's callback records it, with the profile googleProfile() makes. */
async function google(t: T, sub: string, profile: { email: string; name?: string; emailVerified?: boolean }) {
  const signature = `sig-${sub}-${Math.random()}`;
  await t.run((ctx) => ctx.db.insert("authVerifiers", { signature }));
  await t.mutation(internal.auth.store, {
    args: { type: "userOAuth", provider: "google", providerAccountId: sub, profile, signature },
  });
  const account = await t.run((ctx) =>
    ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) => q.eq("provider", "google").eq("providerAccountId", sub))
      .unique(),
  );
  return account!.userId;
}

const users = (t: T) => t.run((ctx) => ctx.db.query("users").collect());
const accountsOf = (t: T, userId: Id<"users">) =>
  t.run((ctx) =>
    ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
      .collect(),
  );
const passwordAccount = (t: T, email: string) =>
  t.run((ctx) =>
    ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) => q.eq("provider", "password").eq("providerAccountId", email))
      .unique(),
  );
async function aCase(t: T, userId: Id<"users">) {
  return t.run((ctx) =>
    ctx.db.insert("cases", {
      userId,
      employerName: "Acme",
      positionTitle: "Engineer",
      beneficiaryIdentifier: "",
      caseStatus: "pwd",
      progressStatus: "working",
      priorityLevel: "normal",
      isProfessionalOccupation: false,
      isFavorite: false,
      isPinned: false,
      recruitmentApplicantsCount: 0,
      additionalRecruitmentMethods: [],
      tags: [],
      documents: [],
      calendarSyncEnabled: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }),
  );
}

const PW = "a-long-enough-pass-1";
const PW2 = "another-long-pass-2";

const ENV = { SITE_URL: "http://localhost:3000", AUTH_RESEND_KEY: "re_test", AUTH_LOG_LEVEL: "ERROR" } as const;
const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
beforeAll(() => {
  Object.assign(process.env, ENV);
});
afterAll(() => {
  for (const [k, v] of Object.entries(before)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
beforeEach(() => {
  mail.codes.length = 0;
  mail.to.length = 0;
  mail.tags.length = 0;
  mail.down = false;
});

describe("Google first, then a password on the same address", () => {
  it("reaches the same account once the emailed code is entered, in any casing, with its cases", async () => {
    const t = createTestContext();
    const owner = await google(t, "g-1", { email: "pat@example.com", name: "Pat", emailVerified: true });
    const caseId = await aCase(t, owner);

    // No session until the code is typed: the address has to be proven before a password reaches the account.
    expect(await signUp(t, " Pat@Example.COM ", PW)).toBeNull();
    expect(mail.to).toHaveLength(1);
    const pending = await passwordAccount(t, "pat@example.com");
    expect(pending?.userId).toBe(owner);
    expect(pending?.emailVerified).toBeUndefined();

    expect((await verify(t, "Pat@Example.com"))?.userId).toBe(owner);
    expect(await users(t)).toHaveLength(1);
    expect((await accountsOf(t, owner)).map((a) => a.provider).sort()).toEqual(["google", "password"]);
    expect((await t.run((ctx) => ctx.db.get(caseId)))?.userId).toBe(owner);

    // Both ways in now open the one account.
    expect((await signIn(t, "PAT@example.com", PW))?.userId).toBe(owner);
    expect(await google(t, "g-1", { email: "pat@example.com", emailVerified: true })).toBe(owner);
    expect(await users(t)).toHaveLength(1);
  });

  it("a stranger's password for that address opens nothing, and the next Google sign-in takes it off", async () => {
    const t = createTestContext();
    const owner = await google(t, "g-2", { email: "sam@example.com", name: "Sam", emailVerified: true });
    expect(await signUp(t, "sam@example.com", PW, "Not Sam")).toBeNull();
    // Signing in with that password only sends the owner another code: no session.
    expect(await signIn(t, "sam@example.com", PW)).toBeNull();
    expect((await t.run((ctx) => ctx.db.get(owner)))?.name).toBe("Sam");

    await google(t, "g-2", { email: "sam@example.com", emailVerified: true });
    expect(await passwordAccount(t, "sam@example.com")).toBeNull();
    // The owner can still add a password of their own.
    expect(await signUp(t, "sam@example.com", PW2)).toBeNull();
    expect((await verify(t, "sam@example.com"))?.userId).toBe(owner);
    expect(await users(t)).toHaveLength(1);
  });
});

describe("a password first, then Google on the same address", () => {
  it("links Google to the account the password made, with its cases", async () => {
    const t = createTestContext();
    expect(await signUp(t, "Lee@Example.com", PW)).toBeNull();
    const owner = (await verify(t, "lee@example.com"))!.userId as Id<"users">;
    const caseId = await aCase(t, owner);

    expect(await google(t, "g-3", { email: "LEE@example.com", emailVerified: true })).toBe(owner);
    expect(await users(t)).toHaveLength(1);
    expect((await t.run((ctx) => ctx.db.get(caseId)))?.userId).toBe(owner);
    expect((await signIn(t, "lee@example.com", PW))?.userId).toBe(owner);
  });

  it("when the password's code was never entered, Google takes the account and the unproven password goes", async () => {
    const t = createTestContext();
    expect(await signUp(t, "kim@example.com", PW)).toBeNull();
    const [made] = await users(t);

    expect(await google(t, "g-4", { email: "kim@example.com", emailVerified: true })).toBe(made!._id);
    expect(await passwordAccount(t, "kim@example.com")).toBeNull();
    expect(await users(t)).toHaveLength(1);
    // A password made afterwards, and proven, joins the same account.
    expect(await signUp(t, "kim@example.com", PW2)).toBeNull();
    expect((await verify(t, "kim@example.com"))?.userId).toBe(made!._id);
  });

  it("a Google address Google hasn't verified makes and links nothing", async () => {
    const t = createTestContext();
    expect(await signUp(t, "max@example.com", PW)).toBeNull();
    const owner = (await verify(t, "max@example.com"))!.userId as Id<"users">;
    await expect(google(t, "g-5", { email: "max@example.com", emailVerified: false })).rejects.toThrow();
    expect((await accountsOf(t, owner)).map((a) => a.provider)).toEqual(["password"]);
    expect(await users(t)).toHaveLength(1);
  });
});

describe("the same way in, twice", () => {
  it("a second sign-up with the same password signs in; with another password it's refused and nothing changes", async () => {
    const t = createTestContext();
    expect(await signUp(t, "twice@example.com", PW)).toBeNull();
    const owner = (await verify(t, "twice@example.com"))!.userId as Id<"users">;
    expect((await signUp(t, "Twice@example.com", PW))?.userId).toBe(owner);
    // Convex Auth's "already exists", which the sign-up page answers with sign-in and reset links (signupRefusal).
    await expect(signUp(t, "twice@example.com", PW2)).rejects.toThrow(/already exists/);
    expect((await signIn(t, "twice@example.com", PW))?.userId).toBe(owner);
    expect(await users(t)).toHaveLength(1);
  });

  it("a second Google sign-up with the same Google account opens the same account", async () => {
    const t = createTestContext();
    const owner = await google(t, "g-11", { email: "gg@example.com", emailVerified: true });
    expect(await google(t, "g-11", { email: "gg@example.com", emailVerified: true })).toBe(owner);
    expect(await users(t)).toHaveLength(1);
  });
});

describe("the address typed another way", () => {
  it("is one account in any casing and spacing, at sign-up, sign-in and the code", async () => {
    const t = createTestContext();
    expect(await signUp(t, "  Ana.Ruiz@Example.com", PW)).toBeNull();
    const owner = (await verify(t, "ANA.RUIZ@example.com "))!.userId as Id<"users">;
    expect((await t.run((ctx) => ctx.db.get(owner)))?.email).toBe("ana.ruiz@example.com");
    expect((await signIn(t, "ana.ruiz@EXAMPLE.com", PW))?.userId).toBe(owner);
    expect(await users(t)).toHaveLength(1);
  });

  it("resets a password typed in another casing than the account's", async () => {
    const t = createTestContext();
    expect(await signUp(t, "jo@example.com", PW)).toBeNull();
    const owner = (await verify(t, "jo@example.com"))!.userId as Id<"users">;

    await askReset(t, "Jo@Example.com");
    expect((await finishReset(t, "Jo@Example.com", PW2))?.userId).toBe(owner);
    expect((await signIn(t, "jo@example.com", PW2))?.userId).toBe(owner);
  });

  it("takes the emailed code typed in small letters or with spaces, at sign-up and at a reset", async () => {
    const t = createTestContext();
    expect(await signUp(t, "lee@example.com", PW)).toBeNull();
    const owner = (await verify(t, "lee@example.com", ` ${lastCode().toLowerCase()} `))!.userId as Id<"users">;

    await askReset(t, "lee@example.com");
    const typed = lastCode().toLowerCase().replace(/(.{4})/g, "$1 ").trim();
    expect((await finishReset(t, "lee@example.com", PW2, typed))?.userId).toBe(owner);
    expect((await signIn(t, "lee@example.com", PW2))?.userId).toBe(owner);
  });

  it("keeps Gmail's dots and a +tag as typed: another spelling is another account, as at every sign-in", async () => {
    const t = createTestContext();
    const google1 = await google(t, "g-6", { email: "jane.doe@gmail.com", emailVerified: true });
    expect(await signUp(t, "janedoe@gmail.com", PW)).toBeNull();
    const other = (await verify(t, "janedoe@gmail.com"))!.userId as Id<"users">;
    expect(other).not.toBe(google1);
    expect(await users(t)).toHaveLength(2);
  });
});

describe("a password asked for on an account that has only Google", () => {
  it("a password sign-in is refused, and no account or user is made", async () => {
    const t = createTestContext();
    await google(t, "g-7", { email: "ola@example.com", emailVerified: true });
    await expect(signIn(t, "ola@example.com", PW)).rejects.toThrow(/InvalidAccountId/);
    expect(await passwordAccount(t, "ola@example.com")).toBeNull();
    expect(await users(t)).toHaveLength(1);
  });

  it("a reset sends a code to the address, and finishing it adds a password to the same account", async () => {
    const t = createTestContext();
    const owner = await google(t, "g-8", { email: "ola@example.com", emailVerified: true });
    await askReset(t, "Ola@Example.com");
    expect(mail.to).toHaveLength(1);
    expect((await finishReset(t, "ola@example.com", PW))?.userId).toBe(owner);
    expect((await signIn(t, "ola@example.com", PW))?.userId).toBe(owner);
    expect(await google(t, "g-8", { email: "ola@example.com", emailVerified: true })).toBe(owner);
    expect(await users(t)).toHaveLength(1);
  });

  it("a reset for an address with no account sends nothing and makes nothing", async () => {
    const t = createTestContext();
    await askReset(t, "nobody@example.com");
    expect(mail.to).toHaveLength(0);
    expect(await users(t)).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("authAccounts").collect())).toHaveLength(0);
  });
});

describe("what a stranger learns about an address", () => {
  const FULL = "full@example.com", GOOGLE = "google@example.com", UNPROVEN = "unproven@example.com", NOBODY = "nobody@example.com";
  async function everyKind() {
    const t = createTestContext();
    await signUp(t, FULL, PW);
    await verify(t, FULL);
    await google(t, "g-30", { email: GOOGLE, emailVerified: true });
    await signUp(t, UNPROVEN, PW);
    mail.to.length = 0;
    return t;
  }
  const errors = (t: T) => t.run((ctx) => ctx.db.query("systemErrors").collect());

  it("a reset answers every address the same, and only an account's address gets a code", async () => {
    const t = await everyKind();
    for (const email of [FULL, GOOGLE, UNPROVEN, NOBODY]) expect(await askReset(t, email), email).toBeNull();
    expect(mail.to).toEqual([FULL, GOOGLE, UNPROVEN]);
    expect(await errors(t)).toEqual([]);
  });

  it("a reset whose code couldn't leave answers as one for an address with no account, and we hear of it", async () => {
    const t = await everyKind();
    mail.down = true;
    expect(await askReset(t, FULL)).toEqual(await askReset(t, NOBODY));
    await t.finishInProgressScheduledFunctions();
    expect((await errors(t)).map((e) => e.operation)).toEqual(["ResendPasswordReset.send"]);
  });

  it("a reset past the address's hourly codes, or the site's daily ones, answers the same too", async () => {
    const t = await everyKind();
    // Its sign-up's code was the hour's first of five, so the fifth ask here finds none left.
    for (let i = 0; i < 5; i++) expect(await askReset(t, FULL)).toBeNull();
    expect(mail.to.length).toBeLessThan(5);
    for (let i = 0; i < 5; i++) expect(await askReset(t, NOBODY)).toBeNull();
    expect(await errors(t)).toEqual([]);
  });

  it("asking for a sign-up's code again answers every address the same, and only an unproven one gets it", async () => {
    const t = await everyKind();
    for (const email of [FULL, GOOGLE, UNPROVEN, NOBODY]) {
      expect(await flow(t, { flow: "email-verification", email, turnstilePass: await pass(t) }), email).toBeNull();
    }
    await new Promise((done) => setTimeout(done, 1));
    await t.finishInProgressScheduledFunctions();
    expect(mail.to).toEqual([UNPROVEN]);
  });

  it("a sign-up with an address an account left this week is refused in the words of one that has an account", async () => {
    const t = await everyKind();
    const { userId } = (await passwordAccount(t, FULL))!;
    await t.run((ctx) => ctx.db.insert("emailMoves", { userId, from: "left@example.com", movedAt: Date.now(), undoUntil: Date.now() + 1e9 }));
    const refusal = async (email: string) => {
      const error = await signUp(t, email, PW2).then(() => null, (e: Error) => e);
      // A ConvexError's words reach the browser; any other error's are masked in production.
      return { said: error?.message.replaceAll(email, "<address>"), shown: error instanceof ConvexError };
    };
    expect(await refusal("left@example.com")).toEqual(await refusal(FULL));
    expect((await refusal(FULL)).shown).toBe(false);
  });

  it("only the right password hears that an account is locked", async () => {
    const t = await everyKind();
    const { userId } = (await passwordAccount(t, FULL))!;
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique();
      await ctx.db.patch(profile!._id, { suspendedAt: Date.now() });
    });
    const said = async (password: string) =>
      t
        .action(api.auth.signIn, { provider: "password", params: { flow: "signUp", email: FULL, password, turnstilePass: await pass(t) } })
        .then(() => "", (e: Error) => e.message);
    expect(await said(PW2)).toMatch(/already exists/);
    expect(await said(PW)).toContain(ACCOUNT_LOCKED_TEXT);
  });
});

describe("a code opened from its email, where nobody can tell who asked for it", () => {
  it("proves the address only with the sign-up's own password, and a wrong one leaves the code unused", async () => {
    const t = createTestContext();
    await signUp(t, "owner@example.com", PW);
    const code = mail.codes[mail.codes.length - 1]!;
    const open = (password: string, email = "owner@example.com") => flow(t, { flow: "email-verification", email, code, password });
    for (const refused of [open(PW2), open(""), open(PW, "nobody@example.com")]) {
      await expect(refused).rejects.toThrow(CODE_PASSWORD_WRONG);
    }
    const proved = () => t.run(async (ctx) => (await ctx.db.query("authAccounts").collect()).map((a) => a.emailVerified ?? null));
    expect(await proved()).toEqual([null]);
    expect(await open(PW)).toMatchObject({ userId: expect.anything() });
    expect(await proved()).toEqual(["owner@example.com"]);
  });

  it("answers too many tries like a wrong password, and never words a fault of ours as one", async () => {
    const t = createTestContext();
    await signUp(t, "owner@example.com", PW);
    const code = mail.codes[mail.codes.length - 1]!;
    const open = () => flow(t, { flow: "email-verification", email: "owner@example.com", code, password: PW });
    const account = () => t.run(async (ctx) => (await ctx.db.query("authAccounts").first())!);
    const { _id, _creationTime: _at, ...row } = await account();
    const spent = await t.run((ctx) => ctx.db.insert("authRateLimits", { identifier: _id, attemptsLeft: 0, lastAttemptTime: Date.now() }));
    await expect(open()).rejects.toThrow(CODE_PASSWORD_WRONG);
    await t.run((ctx) => ctx.db.delete(spent));
    // Two rows for one address is a fault, whatever was typed.
    const twin = await t.run((ctx) => ctx.db.insert("authAccounts", row));
    const said = await open().then(() => "", (e: Error) => e.message);
    expect(said).not.toBe("");
    expect(said).not.toContain("password don't match");
    await t.run((ctx) => ctx.db.delete(twin));
    expect(await open()).toMatchObject({ userId: expect.anything() });
  });
});

describe("a code the address refused", () => {
  const WEBHOOK_SECRET = Buffer.from("refused-code-test-secret-0123").toString("base64");
  const KEY = "ab".repeat(32);
  const lastTags = () => mail.tags[mail.tags.length - 1];
  beforeEach(() => vi.stubEnv("RESEND_WEBHOOK_SECRET", WEBHOOK_SECRET));

  /** Resend's signed word about the newest code, as its webhook sends it. */
  async function resendSays(t: T, type: string, extra: object = {}) {
    const raw = JSON.stringify({
      type,
      created_at: "2026-12-26T20:00:00.000Z",
      data: {
        email_id: "e1",
        to: mail.to.slice(-1),
        subject: "PERM Tracker: Your verification code",
        tags: Object.fromEntries((lastTags() ?? []).map((tag) => [tag.name, tag.value])),
        ...extra,
      },
    });
    const at = new Date();
    const res = await t.fetch("/resend-inbound", {
      method: "POST",
      headers: {
        "svix-id": "msg_1",
        "svix-timestamp": String(Math.floor(at.getTime() / 1000)),
        "svix-signature": new Webhook(WEBHOOK_SECRET).sign("msg_1", at, raw),
      },
      body: raw,
    });
    expect(res.status).toBe(200);
  }
  const bounce = (type = "Permanent") => ({ bounce: { type, subType: "General", message: "mailbox unavailable" } });
  const refused = (t: T, key = KEY) => t.query(api.refusedCodes.refused, { key });

  it("is told to the browser that asked for it, by the key it made, and to nobody else", async () => {
    const t = createTestContext();
    await flow(t, { flow: "signUp", email: "typo@example.com", password: PW, turnstilePass: await pass(t), codeKey: KEY });
    expect(mail.to).toEqual(["typo@example.com"]);
    expect(JSON.stringify(lastTags())).not.toContain(KEY);
    expect(await refused(t)).toBe(false);

    await resendSays(t, "email.bounced", bounce());
    await resendSays(t, "email.bounced", bounce());
    expect(await refused(t)).toBe(true);
    expect(await refused(t, "cd".repeat(32))).toBe(false);
    expect(await refused(t, "typo@example.com")).toBe(false);
    // Kept: that a code with this mark was refused. No address, no account.
    const rows = await t.run((ctx) => ctx.db.query("refusedCodes").collect());
    expect(rows).toEqual([{ _id: expect.anything(), _creationTime: expect.anything(), tag: lastTags()![0]!.value }]);

    // Signing in later with that address sends another code, and hears about its own.
    const again = "ef".repeat(32);
    await flow(t, { flow: "signIn", email: "typo@example.com", password: PW, codeKey: again });
    expect(await refused(t, again)).toBe(false);
    await resendSays(t, "email.bounced", bounce());
    expect(await refused(t, again)).toBe(true);
  });

  it("says nothing for a full inbox, a spam report, or an address our mail already stopped for", async () => {
    const t = createTestContext();
    await flow(t, { flow: "signUp", email: "full@example.com", password: PW, turnstilePass: await pass(t), codeKey: KEY });
    await resendSays(t, "email.bounced", bounce("Transient"));
    await resendSays(t, "email.bounced", { bounce: { type: "Permanent", subType: "OnAccountSuppressionList", message: "on the list" } });
    await resendSays(t, "email.complained");
    await resendSays(t, "email.suppressed", { suppressed: { type: "OnAccountSuppressionList", message: "on the list" } });
    expect(await refused(t)).toBe(false);
  });

  // A reset is asked for with an address alone, so a refusal told there would say the address has an account.
  it("is never told about a reset, or a code asked for with no password", async () => {
    const t = createTestContext();
    await signUp(t, "pat@example.com", PW);
    for (const asked of ["reset", "email-verification"]) {
      const sent = mail.to.length;
      await flow(t, { flow: asked, email: "pat@example.com", turnstilePass: await pass(t), codeKey: KEY });
      await new Promise((done) => setTimeout(done, 1));
      await t.finishInProgressScheduledFunctions();
      expect(mail.to).toHaveLength(sent + 1);
      expect(lastTags()).toBeUndefined();
      await resendSays(t, "email.bounced", bounce());
    }
    expect(await refused(t)).toBe(false);
  });

  it("signs up all the same with no key, or one that isn't a key", async () => {
    const t = createTestContext();
    for (const [i, codeKey] of [undefined, "", "short", "Z".repeat(64), "a".repeat(5000)].entries()) {
      expect(await flow(t, { flow: "signUp", email: `n${i}@example.com`, password: PW, turnstilePass: await pass(t), codeKey })).toBeNull();
      expect(lastTags()).toBeUndefined();
    }
  });
});

describe("a reset nobody else can block", () => {
  const WRONG = "WRNG22222222";
  const wrong = (t: T, email: string) => expect(finishReset(t, email, PW2, WRONG)).rejects.toThrow(/verify code/);
  const left = (t: T, email: string) =>
    t.run(async (ctx) => (await ctx.db.query("authRateLimits").withIndex("identifier", (q) => q.eq("identifier", email)).unique())?.attemptsLeft);

  it("takes the right code however many wrong ones came first, and wrong ones still run out", async () => {
    const t = createTestContext();
    for (const email of ["nia@example.com", "sam@example.com"]) {
      await signUp(t, email, PW);
      await verify(t, email);
    }
    await askReset(t, "sam@example.com");
    const sams = lastCode();
    await askReset(t, "nia@example.com");
    const nias = lastCode();
    for (let i = 0; i < 15; i++) await wrong(t, "nia@example.com");
    // Run out, and nothing but this address's own live code brings a try back.
    expect(await left(t, "nia@example.com")).toBeLessThan(1);
    await expect(finishReset(t, "nia@example.com", PW2, sams)).rejects.toThrow(/verify code/);
    expect(await left(t, "nia@example.com")).toBeLessThan(1);
    expect((await finishReset(t, "nia@example.com", PW2, nias))?.sessionId).toBeTruthy();
    expect((await signIn(t, "nia@example.com", PW2))?.userId).toBeTruthy();
    // Used, it brings nothing back.
    for (let i = 0; i < 12; i++) await wrong(t, "nia@example.com");
    await expect(finishReset(t, "nia@example.com", PW, nias)).rejects.toThrow(/verify code/);
    expect(await left(t, "nia@example.com")).toBeLessThan(1);
  });

  it("an old code, or a sign-up's, brings no try back", async () => {
    const t = createTestContext();
    await signUp(t, "nia@example.com", PW);
    const signUps = lastCode();
    for (let i = 0; i < 12; i++) await wrong(t, "nia@example.com");
    await expect(finishReset(t, "nia@example.com", PW2, signUps)).rejects.toThrow(/verify code/);
    expect(await left(t, "nia@example.com")).toBeLessThan(1);
    await askReset(t, "nia@example.com");
    vi.useFakeTimers({ now: Date.now() + 601_000, toFake: ["Date"] });
    try {
      for (let i = 0; i < 3; i++) await wrong(t, "nia@example.com");
      await expect(finishReset(t, "nia@example.com", PW2)).rejects.toThrow(/verify code/);
      expect(await left(t, "nia@example.com")).toBeLessThan(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts a request once its security check passed, so a script without one uses up nobody's", async () => {
    const t = createTestContext();
    await signUp(t, "nia@example.com", PW);
    await verify(t, "nia@example.com");
    for (let i = 0; i < 12; i++) {
      await expect(flow(t, { flow: "reset", email: "nia@example.com", turnstilePass: "0".repeat(64) })).rejects.toThrow(PASS_REFUSED);
    }
    mail.to.length = 0;
    expect(await askReset(t, "nia@example.com")).toBeNull();
    expect(mail.to).toEqual(["nia@example.com"]);
  });

  it("asks for no code at its last step: one sent without a code emails nothing and makes nothing", async () => {
    const t = createTestContext();
    await signUp(t, "pat@example.com", "a-long-password");
    await verify(t, "pat@example.com");
    const rows = () =>
      t.run(async (ctx) => ({
        users: (await ctx.db.query("users").collect()).length,
        accounts: (await ctx.db.query("authAccounts").collect()).length,
        codes: (await ctx.db.query("authVerificationCodes").collect()).length,
      }));
    const [sent, before] = [mail.to.length, await rows()];
    for (const email of ["pat@example.com", "nobody@example.com"]) {
      for (const code of [undefined, ""]) {
        await expect(flow(t, { flow: "reset-verification", email, code, newPassword: "another-long-one" })).rejects.toThrow("Could not verify code");
      }
    }
    expect(mail.to).toHaveLength(sent);
    expect(await rows()).toEqual(before);
    expect(await signIn(t, "pat@example.com", "a-long-password")).toMatchObject({ userId: expect.any(String) });
  });

  it("refuses the sixth request in an hour in the same words with an account and without one", async () => {
    const t = createTestContext();
    await signUp(t, "nia@example.com", PW);
    await verify(t, "nia@example.com");
    const said: string[] = [];
    for (const email of ["nia@example.com", "nobody@example.com"]) {
      for (let i = 0; i < 5; i++) expect(await askReset(t, email)).toBeNull();
      said.push(await askReset(t, email).then(() => "", (e: ConvexError<string>) => e.data));
    }
    expect(said).toEqual([CODES_ASKED_OFTEN, CODES_ASKED_OFTEN]);
    expect(authRateLimitText(`[Request ID: 1a2b3c] Server Error Uncaught ConvexError: ${CODES_ASKED_OFTEN} Called by client`)).toBe(CODES_ASKED_OFTEN);
  });
});

describe("a code used again, late, or by another browser", () => {
  /** Google's return as the library trades it: the code from the address, with the verifier the browser kept. */
  async function googleReturn(t: T, sub: string, email: string) {
    const signature = `sig-${sub}-${Math.random()}`;
    const verifier = await t.run((ctx) => ctx.db.insert("authVerifiers", { signature }));
    const send = () =>
      t.mutation(internal.auth.store, {
        args: { type: "userOAuth", provider: "google", providerAccountId: sub, profile: { email, emailVerified: true }, signature },
      });
    const code = (await send()) as string;
    const trade = (held: string | undefined) =>
      t.mutation(internal.auth.store, {
        args: { type: "verifyCodeAndSignIn", params: { code }, verifier: held, generateTokens: false, allowExtraProviders: false },
      }) as Promise<{ userId: string } | null>;
    return { send, trade, verifier: verifier as string };
  }

  it("Google's code opens the account once, for the browser that left, and its answer can't be played twice", async () => {
    const t = createTestContext();
    const { send, trade, verifier } = await googleReturn(t, "g-20", "once@example.com");
    expect(await trade(undefined)).toBeNull();
    expect(await trade("another-browser")).toBeNull();
    expect((await trade(verifier))?.userId).toBeTruthy();
    expect(await trade(verifier)).toBeNull();
    await expect(send()).rejects.toThrow(/Invalid state/);
  });

  it("Google's code is refused after its two minutes", async () => {
    const t = createTestContext();
    const { trade, verifier } = await googleReturn(t, "g-21", "late@example.com");
    vi.useFakeTimers({ now: Date.now() + 121_000, toFake: ["Date"] });
    try {
      expect(await trade(verifier)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a reset code sets one password: used again, or after ten minutes, it changes nothing", async () => {
    const t = createTestContext();
    expect(await signUp(t, "twice@example.com", PW)).toBeNull();
    await verify(t, "twice@example.com");
    await askReset(t, "twice@example.com");
    const code = lastCode();
    expect((await finishReset(t, "twice@example.com", "a second password", code))?.userId).toBeTruthy();
    await expect(finishReset(t, "twice@example.com", "a third password", code)).rejects.toThrow();
    expect((await signIn(t, "twice@example.com", "a second password"))?.userId).toBeTruthy();

    await askReset(t, "twice@example.com");
    const stale = lastCode();
    vi.useFakeTimers({ now: Date.now() + 601_000, toFake: ["Date"] });
    try {
      await expect(finishReset(t, "twice@example.com", "a fourth password", stale)).rejects.toThrow();
    } finally {
      vi.useRealTimers();
    }
    await expect(signIn(t, "twice@example.com", "a fourth password")).rejects.toThrow();
  });

  it("asking again leaves only the newest code working, at sign-up and at a reset", async () => {
    const t = createTestContext();
    expect(await signUp(t, "newest@example.com", PW)).toBeNull();
    const first = lastCode();
    expect(await signIn(t, "newest@example.com", PW)).toBeNull();
    const second = lastCode();
    expect(second).not.toBe(first);
    await expect(verify(t, "newest@example.com", first)).rejects.toThrow();
    const owner = (await verify(t, "newest@example.com", second))!.userId;

    await askReset(t, "newest@example.com");
    const firstReset = lastCode();
    await askReset(t, "newest@example.com");
    await expect(finishReset(t, "newest@example.com", PW2, firstReset)).rejects.toThrow();
    await expect(signIn(t, "newest@example.com", PW2)).rejects.toThrow();
    expect((await finishReset(t, "newest@example.com", PW2))?.userId).toBe(owner);
  });

  it("a sixth code in an hour is refused, and the fifth still opens the account", async () => {
    const t = createTestContext();
    mail.to.length = 0;
    await signUp(t, "pat@example.com", PW);
    for (let i = 0; i < 4; i += 1) await signIn(t, "pat@example.com", PW);
    const fifth = lastCode();
    await expect(signIn(t, "pat@example.com", PW)).rejects.toThrow(AUTH_MAIL_REFUSED);
    // One count for each email that left.
    expect(mail.to).toHaveLength(5);
    const counted = await t.run((ctx) => ctx.db.query("rateLimits").collect());
    expect(counted.filter((r) => r.key === `${BUDGETS.authMail.key}:all`)).toHaveLength(5);
    expect(await verify(t, "pat@example.com", fifth)).toMatchObject({ userId: expect.any(String), sessionId: expect.any(String) });
  });

  it("a reset past the hour's codes leaves the last reset code working", async () => {
    const t = createTestContext();
    await signUp(t, "pat@example.com", PW);
    await verify(t, "pat@example.com");
    mail.to.length = 0;
    for (let i = 0; i < 4; i += 1) await askReset(t, "pat@example.com");
    const last = lastCode();
    await askReset(t, "pat@example.com");
    expect(mail.to).toHaveLength(4);
    expect(await finishReset(t, "pat@example.com", "another-long-pass-2", last)).toMatchObject({ sessionId: expect.any(String) });
  });

  it("a code sent to one address opens no other account, at sign-up or at a reset", async () => {
    const t = createTestContext();
    expect(await signUp(t, "theirs@example.com", PW)).toBeNull();
    const theirs = lastCode();
    expect(await signUp(t, "mine@example.com", PW2)).toBeNull();
    const mine = lastCode();
    await expect(verify(t, "theirs@example.com", mine)).rejects.toThrow();
    // A refused try with someone else's code doesn't use up either person's own.
    const owner = (await verify(t, "theirs@example.com", theirs))!.userId;
    expect((await verify(t, "mine@example.com", mine))!.userId).not.toBe(owner);

    await askReset(t, "theirs@example.com");
    const theirReset = lastCode();
    await askReset(t, "mine@example.com");
    await expect(finishReset(t, "theirs@example.com", "a stranger's password", lastCode())).rejects.toThrow();
    await expect(signIn(t, "theirs@example.com", "a stranger's password")).rejects.toThrow();
    expect((await finishReset(t, "theirs@example.com", "their own new one", theirReset))?.userId).toBe(owner);
  });

  it("a token opens nothing once its session ended, by a reset or a sign-out, and the session kept still does", async () => {
    vi.stubEnv("ADMIN_EMAIL", "ends@example.com");
    const t = createTestContext();
    expect(await signUp(t, "ends@example.com", PW)).toBeNull();
    const first = await verify(t, "ends@example.com");
    // The second device: the library makes a password sign-in's session after the provider answers.
    const { userId } = (await signIn(t, "ends@example.com", PW))!;
    const other = (await t.mutation(internal.auth.store, {
      args: { type: "signIn", userId, generateTokens: false },
    })) as unknown as typeof first;
    const as = (s: typeof first) => t.withIdentity({ subject: `${s!.userId}|${s!.sessionId}` });
    const opens = async (s: typeof first) => ({
      page: await as(s).query(api.auth.isAuthenticated, {}),
      read: (await as(s).query(api.users.currentUser, {})) !== null,
      write: await as(s).mutation(api.users.updateUserProfile, { fullName: "Pat" }).then(() => true, () => false),
      key: (await as(s).action(api.apiKeys.create, { name: "k" })).ok,
      // An admin action answers before it reads anything, so what it says tells whether it let the account in.
      admin: await as(s).action(api.adminFigureScores.get, {}).then(() => true, (e: Error) => !/Unauthorized/.test(e.message)),
    });
    const all = { page: true, read: true, write: true, key: true, admin: true };
    const none = { page: false, read: false, write: false, key: false, admin: false };
    expect(await opens(other)).toEqual(all);
    await askReset(t, "ends@example.com");
    const done = await finishReset(t, "ends@example.com", "a second password");
    expect(await opens(first)).toEqual(none);
    expect(await opens(other)).toEqual(none);
    expect(await opens(done)).toEqual(all);
    await as(done).action(api.auth.signOut, {});
    expect(await opens(done)).toEqual(none);
  });

  it("a reset ends every session but the one that finished it, the Chrome extension's too", async () => {
    const t = createTestContext();
    expect(await signUp(t, "ends@example.com", PW)).toBeNull();
    const userId = (await verify(t, "ends@example.com"))!.userId as Id<"users">;
    await signIn(t, "ends@example.com", PW);
    const extension = (user: Id<"users">, tokenHash: string) =>
      t.run((ctx) => ctx.db.insert("extensionSessions", { userId: user, tokenHash, extensionId: "x", createdAt: Date.now(), expiresAt: Date.now() + 1e9 }));
    await extension(userId, "a".repeat(64));
    const someoneElse = await extension(await google(t, "g-9", { email: "else@example.com" }), "b".repeat(64));
    await askReset(t, "ends@example.com");
    // A wrong code ends nothing.
    await expect(finishReset(t, "ends@example.com", "a second password", "WRONG")).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("extensionSessions").collect())).toHaveLength(2);
    const done = await finishReset(t, "ends@example.com", "a second password");
    const left = await t.run((ctx) => ctx.db.query("authSessions").collect());
    expect(left.map((s) => s._id)).toEqual([done!.sessionId]);
    expect((await t.run((ctx) => ctx.db.query("extensionSessions").collect())).map((s) => s._id)).toEqual([someoneElse]);
  });
});

describe("an address changed at Google", () => {
  it("opens the same account by Google's own id, and the account keeps the address its mail goes to", async () => {
    const t = createTestContext();
    const owner = await google(t, "g-30", { email: "before@example.com", emailVerified: true });
    expect(await google(t, "g-30", { email: "after@example.com", emailVerified: true })).toBe(owner);
    const [user, ...more] = await users(t);
    expect(more).toHaveLength(0);
    expect(user!.email).toBe("before@example.com");
  });
});

describe("an account deleted, then made again with the same address", () => {
  it("starts empty: no case, no profile, no sign-in method and no alert of the old account", async () => {
    const t = createTestContext();
    const old = await google(t, "g-9", { email: "del@example.com", name: "Del", emailVerified: true });
    await aCase(t, old);
    const now = Date.now();
    await t.run((ctx) =>
      ctx.db.insert("caseStatusAlerts", { email: "del@example.com", caseNumber: "G-100-26100-111111", createdAt: now, confirmedAt: now }),
    );
    await t.run((ctx) => ctx.db.patch(old, { deletedAt: Date.now() - 1000 }));
    await t.action(internal.accountDeletion.cleanupAndPurge, { userId: old });
    expect(await t.run((ctx) => ctx.db.get(old))).toBeNull();

    // Google again, then a password: one new account, holding nothing from the old one.
    const fresh = await google(t, "g-9", { email: "del@example.com", emailVerified: true });
    expect(fresh).not.toBe(old);
    expect(await signUp(t, "del@example.com", PW)).toBeNull();
    expect((await verify(t, "del@example.com"))?.userId).toBe(fresh);
    expect(await users(t)).toHaveLength(1);
    const cases = await t.run((ctx) => ctx.db.query("cases").collect());
    expect(cases.filter((c) => c.userId === fresh)).toHaveLength(0);
    // The address's alerts were turned off with the old account, and the new one's list starts empty.
    const prefs = await t.withIdentity({ subject: fresh }).query(api.emailPrefs.mine, {});
    expect(subscriptionRows(prefs!).alerts).toEqual([]);
  });

  it("while the deletion still waits, signing in by either way reaches that account, which can still be kept", async () => {
    const t = createTestContext();
    expect(await signUp(t, "wait@example.com", PW)).toBeNull();
    const owner = (await verify(t, "wait@example.com"))!.userId as Id<"users">;
    const when = Date.now() + 1000 * 60 * 60 * 24 * 30;
    await t.run(async (ctx) => {
      await ctx.db.patch(owner, { deletedAt: when });
      const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", owner)).unique();
      await ctx.db.patch(profile!._id, { deletedAt: when });
    });
    expect(await google(t, "g-10", { email: "wait@example.com", emailVerified: true })).toBe(owner);
    expect((await signIn(t, "wait@example.com", PW))?.userId).toBe(owner);
    expect(await users(t)).toHaveLength(1);
    expect(await t.withIdentity({ subject: owner }).mutation(api.users.cancelAccountDeletion, {})).toEqual({ success: true });
    expect((await t.run((ctx) => ctx.db.get(owner)))?.deletedAt).toBeUndefined();
  });
});
