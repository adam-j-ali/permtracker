/**
 * Google's security events: only a token Google signed, for one of our clients and recent, is acted on, once, and each
 * event ends what it should and nothing else. Real RS256 tokens, signed here by a stand-in for Google.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { forgetGoogleKeys } from "../googleSecurityEvents";
import { EVENTS_ASKED, TOKEN_MAX_AGE_DAYS } from "../lib/googleSecurityToken";
import { buildDefaultProfile } from "../lib/userDefaults";
import { RETENTION_DAYS } from "../retention";

const SIGN_IN = "123-signin.apps.googleusercontent.com";
const CALENDAR = "123-calendar.apps.googleusercontent.com";
const SECRET = "a-long-enough-server-secret";
const RISC = "https://schemas.openid.net/secevent/risc/event-type/";
const TOKENS_REVOKED = "https://schemas.openid.net/secevent/oauth/event-type/tokens-revoked";
const DAY = 86_400;

type Pair = { privateKey: CryptoKey; publicKey: CryptoKey };
const pair = async () =>
  (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as Pair;
let google: Pair, stranger: Pair;
let published: JsonWebKey & { kid: string };
beforeAll(async () => {
  [google, stranger] = await Promise.all([pair(), pair()]);
  published = { ...(await crypto.subtle.exportKey("jwk", google.publicKey)), kid: "k1" };
});

const b64 = (data: string | ArrayBuffer) =>
  btoa(typeof data === "string" ? data : String.fromCharCode(...new Uint8Array(data)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const now = () => Math.floor(Date.now() / 1000);
let n = 0;
interface Made { claims?: Record<string, unknown>; header?: Record<string, unknown>; by?: Pair }
async function token(event: string, body: Record<string, unknown> = {}, { claims, header, by = google }: Made = {}) {
  const about = { subject: { subject_type: "iss-sub", iss: "https://accounts.google.com/", sub: "g-1" }, ...body };
  const text = [
    b64(JSON.stringify({ alg: "RS256", kid: "k1", ...header })),
    b64(JSON.stringify({ iss: "https://accounts.google.com/", aud: SIGN_IN, iat: now(), jti: `j${++n}`, events: { [event]: about }, ...claims })),
  ].join(".");
  return `${text}.${b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", by.privateKey, new TextEncoder().encode(text)))}`;
}

type T = ReturnType<typeof createTestContext>;
const keysAsked = vi.fn();
let t: T, me: Id<"users">, other: Id<"users">;
const send = (tok: string, serverSecret: string | undefined = SECRET) => t.action(api.googleSecurityEvents.receive, { token: tok, serverSecret });
const session = (userId: Id<"users">) => t.run((ctx) => ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 1e9 }));
const sessions = async (userId: Id<"users">) =>
  (await t.run((ctx) => ctx.db.query("authSessions").withIndex("userId", (q) => q.eq("userId", userId)).collect())).length;
const calendar = async () =>
  (await t.run((ctx) => ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me)).unique()))!.googleCalendarConnected;
const seen = () => t.run((ctx) => ctx.db.query("googleSecuritySeen").collect());

async function person(sub: string, email: string) {
  return t.run(async (ctx) => {
    const id = await ctx.db.insert("users", { email });
    await ctx.db.insert("authAccounts", { userId: id, provider: "google", providerAccountId: sub });
    await ctx.db.insert("userProfiles", { ...buildDefaultProfile(id), googleCalendarConnected: true, googleEmail: email, googleRefreshToken: "sealed" });
    return id;
  });
}

beforeEach(async () => {
  vi.stubEnv("GOOGLE_SECURITY_EVENTS", "on");
  vi.stubEnv("AUTH_GOOGLE_ID", SIGN_IN);
  vi.stubEnv("GOOGLE_CALENDAR_CLIENT_ID", CALENDAR);
  vi.stubEnv("API_SERVER_SECRET", SECRET);
  keysAsked.mockReset().mockImplementation(async () => Response.json({ keys: [published] }));
  vi.stubGlobal("fetch", keysAsked);
  forgetGoogleKeys();
  t = createTestContext();
  me = await person("g-1", "person@example.com");
  other = await person("g-2", "other@example.com");
  await session(me);
  await session(me);
  await session(other);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a token that isn't Google's, ours or recent does nothing", () => {
  const refused: [string, () => Promise<string>][] = [
    ["signed by somebody else", () => token(`${RISC}sessions-revoked`, {}, { by: stranger })],
    ["changed after it was signed", async () => {
      const [head, , seal] = (await token(`${RISC}sessions-revoked`)).split(".");
      const [, body] = (await token(`${RISC}sessions-revoked`, {}, { claims: { aud: CALENDAR } })).split(".");
      return `${head}.${body}.${seal}`;
    }],
    ["that says it needs no signature", async () => `${(await token(`${RISC}sessions-revoked`, {}, { header: { alg: "none" } })).split(".").slice(0, 2).join(".")}.`],
    ["that names a shared-secret signature", () => token(`${RISC}sessions-revoked`, {}, { header: { alg: "HS256" } })],
    ["under a key Google doesn't publish", () => token(`${RISC}sessions-revoked`, {}, { header: { kid: "k2" } })],
    ["for another app", () => token(`${RISC}sessions-revoked`, {}, { claims: { aud: "999-else.apps.googleusercontent.com" } })],
    ["for nobody", () => token(`${RISC}sessions-revoked`, {}, { claims: { aud: undefined } })],
    ["from another issuer", () => token(`${RISC}sessions-revoked`, {}, { claims: { iss: "https://accounts.google.com.example.com" } })],
    ["older than we remember", () => token(`${RISC}sessions-revoked`, {}, { claims: { iat: now() - TOKEN_MAX_AGE_DAYS * DAY - 60 } })],
    ["from tomorrow", () => token(`${RISC}sessions-revoked`, {}, { claims: { iat: now() + DAY } })],
    ["with no number of its own", () => token(`${RISC}sessions-revoked`, {}, { claims: { jti: undefined } })],
    ["that isn't a token", async () => "hello"],
    ["somebody got by signing in to an app of their own", () => token("", {}, { claims: { aud: "999-else.apps.googleusercontent.com", events: undefined } })],
    ["somebody got by signing in here", () => token("", {}, { claims: { events: undefined, email: "person@example.com" } })],
    ["whose events are none", () => token("", {}, { claims: { events: {} } })],
    ["whose events aren't a list", () => token("", {}, { claims: { events: "sessions-revoked" } })],
    ["that is too long", async () => `${"a".repeat(9000)}.b.c`],
  ];
  const errors = () => t.run((ctx) => ctx.db.query("systemErrors").collect());
  const settle = async () => {
    await new Promise((done) => setTimeout(done, 1));
    await t.finishInProgressScheduledFunctions();
  };
  it.each(refused)("one %s", async (name, make) => {
    expect(await send(await make())).toBe("refused");
    await settle();
    expect(await sessions(me)).toBe(2);
    // Only a real event at the wrong address leaves a line, one a day; a token anybody can get leaves nothing at all.
    const ourSetup = /for another app|for nobody|from another issuer/.test(name);
    expect((await seen()).map((r) => r.key.split(":")[0])).toEqual(ourSetup ? ["misfit"] : []);
    expect(await errors()).toHaveLength(ourSetup ? 1 : 0);
  });

  it("tells us once a day that Google's events reach us under the wrong name, however many come", async () => {
    const wrong = () => token(`${RISC}sessions-revoked`, {}, { claims: { aud: "999-else.apps.googleusercontent.com" } });
    for (let i = 0; i < 5; i++) expect(await send(await wrong())).toBe("refused");
    await settle();
    expect(await errors()).toHaveLength(1);
    vi.useFakeTimers({ now: Date.now() + DAY * 1000, toFake: ["Date"] });
    await send(await wrong());
    await settle();
    expect(await errors()).toHaveLength(2);
  });

  it("answers nobody while it's off, or to anyone but our own server", async () => {
    const real = await token(`${RISC}sessions-revoked`);
    expect(await send(real, "a-long-enough-server-secreT")).toBe("off");
    expect(await t.action(api.googleSecurityEvents.receive, { token: real })).toBe("off");
    vi.stubEnv("GOOGLE_SECURITY_EVENTS", "");
    expect(await send(real)).toBe("off");
    expect(await sessions(me)).toBe(2);
    expect(keysAsked).not.toHaveBeenCalled();
  });

  it("asks Google to send it again when its keys can't be read, and asks for unknown keys once in a while only", async () => {
    keysAsked.mockResolvedValueOnce(new Response("", { status: 503 }));
    const real = await token(`${RISC}sessions-revoked`);
    expect(await send(real)).toBe("later");
    expect(await sessions(me)).toBe(2);
    expect(await send(real)).toBe("taken");
    keysAsked.mockClear();
    for (let i = 0; i < 5; i++) expect(await send(await token(`${RISC}sessions-revoked`, {}, { header: { kid: `odd-${i}` } }))).toBe("refused");
    expect(keysAsked).not.toHaveBeenCalled();
  });
});

describe("what each event does", () => {
  it("ends the person's sessions, the extension's too, once, and nobody else's", async () => {
    await t.run((ctx) => ctx.db.insert("extensionSessions", { userId: me, tokenHash: "a".repeat(64), extensionId: "x", createdAt: 1, expiresAt: Date.now() + 1e9 }));
    const real = await token(`${RISC}sessions-revoked`, {}, { claims: { iat: now() + 1 } });
    expect(await send(real)).toBe("taken");
    expect(await sessions(me)).toBe(0);
    expect(await t.run((ctx) => ctx.db.query("extensionSessions").collect())).toEqual([]);
    expect(await sessions(other)).toBe(1);
    expect(await calendar()).toBe(true);
    // The same token again, or replayed by somebody: taken, and nothing happens.
    await session(me);
    expect(await send(real)).toBe("taken");
    expect(await sessions(me)).toBe(1);
  });

  it("leaves a sign-in made after Google wrote it", async () => {
    expect(await send(await token(`${RISC}sessions-revoked`, {}, { claims: { iat: now() - 3600 } }))).toBe("taken");
    expect(await sessions(me)).toBe(2);
  });

  it("ends them for an account taken over, and for no other reason Google closed one", async () => {
    const soon = { claims: { iat: now() + 1 } };
    for (const body of [{}, { reason: "bulk-account" }]) expect(await send(await token(`${RISC}account-disabled`, body, soon))).toBe("taken");
    expect(await sessions(me)).toBe(2);
    const profile = () => t.run(async (ctx) => (await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me)).unique())!);
    const { _id } = await profile();
    await t.run((ctx) => ctx.db.patch(_id, { pushSubscription: '{"endpoint":"https://push.example/theirs"}', pushNotificationsEnabled: true }));
    expect(await send(await token(`${RISC}account-disabled`, { reason: "hijacking" }, soon))).toBe("taken");
    expect(await sessions(me)).toBe(0);
    // Whoever took it over may have turned notifications on in a browser of their own.
    expect(await profile()).toMatchObject({ pushNotificationsEnabled: false });
    expect((await profile()).pushSubscription).toBeUndefined();
  });

  it("access taken away at Google ends the sign-in, or forgets the calendar, by which of ours it was for", async () => {
    const iat = now() + 1;
    expect(await send(await token(TOKENS_REVOKED, {}, { claims: { iat, aud: CALENDAR } }))).toBe("taken");
    expect([await sessions(me), await calendar()]).toEqual([2, false]);
    expect(await send(await token(TOKENS_REVOKED, {}, { claims: { iat, aud: [SIGN_IN] } }))).toBe("taken");
    expect(await sessions(me)).toBe(0);
  });

  it("keeps a calendar joined with another Google account", async () => {
    await t.run(async (ctx) => {
      const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me)).unique();
      await ctx.db.patch(p!._id, { googleEmail: "work@example.com" });
    });
    await send(await token(TOKENS_REVOKED, {}, { claims: { iat: now() + 1, aud: CALENDAR } }));
    expect(await calendar()).toBe(true);
  });

  it("doesn't sign out someone who just pressed Disconnect in Settings", async () => {
    await t.mutation(internal.googleSecurityEvents.weDisconnected, { userId: me });
    await send(await token(TOKENS_REVOKED, {}, { claims: { iat: now() + 1 } }));
    expect(await sessions(me)).toBe(2);
    // A day later it's the person at Google again.
    vi.useFakeTimers({ now: Date.now() + DAY * 1000 });
    await send(await token(TOKENS_REVOKED));
    expect(await sessions(me)).toBe(0);
  });

  it("takes the test event, one about nobody we know and one we never asked for, and does nothing", async () => {
    for (const real of [
      await token(`${RISC}verification`, { subject: undefined, state: "hello" }),
      await token(`${RISC}sessions-revoked`, { subject: { subject_type: "iss-sub", iss: "https://accounts.google.com/", sub: "g-404" } }),
      await token(`${RISC}sessions-revoked`, { subject: { subject_type: "iss-sub", iss: "https://else.example.com", sub: "g-1" } }),
      await token(`${RISC}account-enabled`),
    ]) expect(await send(real)).toBe("taken");
    expect(await sessions(me)).toBe(2);
  });
});

it("asks Google for the events the code knows, and remembers them longer than a token lasts", () => {
  const script = readFileSync("scripts/google_security_stream.sh", "utf8");
  const asked = [...script.matchAll(/"(https:\/\/schemas\.openid\.net\/secevent\/(?:risc|oauth)\/event-type\/[a-z-]+)"/g)].map((m) => m[1]);
  expect(asked.sort()).toEqual([...EVENTS_ASKED.keys()].sort());
  expect(RETENTION_DAYS.googleSecuritySeen).toBeGreaterThan(TOKEN_MAX_AGE_DAYS);
});
