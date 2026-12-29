/**
 * The assistants' sign-in (convex/connectorApps.ts, convex/connectorTokens.ts). Each test is a rule that would hurt
 * someone if it were wrong: who gets a token, when it stops, and what one account can reach of another's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { readAuthorizationRequest } from "../lib/connectorRequest";
import { ISSUER, MAX_APPS, RESOURCE, challengeOf, sha256Hex } from "../lib/connectorRules";
import { allowedRedirect } from "../lib/connectorClients";
import { endSessions } from "../lib/accountLock";
import { purgeAllUserData } from "../lib/deletion";
import { buildDefaultProfile } from "../lib/userDefaults";

type T = ReturnType<typeof createTestContext>;

const CHATGPT = "https://chatgpt.com/oauth/client.json";
const CHATGPT_BACK = "https://chatgpt.com/connector_platform_oauth_redirect";
const CLAUDE = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const CLAUDE_BACK = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "v".repeat(43);

async function makeUser(t: T, email: string, verified = true): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email });
    await ctx.db.insert("authAccounts", {
      userId,
      provider: "password",
      providerAccountId: email,
      ...(verified ? { emailVerified: email } : {}),
    });
    return userId;
  });
}

const as = (t: T, userId: Id<"users">) => t.withIdentity({ subject: userId });

async function codeFor(t: T, userId: Id<"users">, over: { clientId?: string; redirectUri?: string } = {}): Promise<string> {
  const r = await as(t, userId).action(api.connectorApps.approve, {
    clientId: over.clientId ?? CHATGPT,
    redirectUri: over.redirectUri ?? CHATGPT_BACK,
    challenge: await challengeOf(VERIFIER),
    state: "xyz",
  });
  if (!r.ok) throw new Error(r.message);
  const back = new URL(r.redirect);
  expect(back.searchParams.get("iss")).toBe(ISSUER);
  expect(back.searchParams.get("state")).toBe("xyz");
  return back.searchParams.get("code")!;
}

function redeem(t: T, code: string, over: Partial<Record<"verifier" | "clientId" | "redirectUri" | "resource", string>> = {}) {
  return t.action(api.connectorTokens.exchange, {
    code,
    verifier: over.verifier ?? VERIFIER,
    clientId: over.clientId ?? CHATGPT,
    redirectUri: over.redirectUri ?? CHATGPT_BACK,
    resource: over.resource ?? RESOURCE,
  });
}

async function connect(t: T, userId: Id<"users">) {
  const r = await redeem(t, await codeFor(t, userId));
  if (!r.ok) throw new Error(r.error);
  return r;
}

const verify = async (t: T, access: string) => t.query(api.connectorTokens.verify, { tokenHash: await sha256Hex(access) });
const renew = (t: T, refreshToken: string, clientId = CHATGPT, resource = RESOURCE) =>
  t.action(api.connectorTokens.refresh, { refreshToken, clientId, resource });

beforeEach(() => {
  vi.stubEnv("CONNECTOR_SIGN_IN_OPEN", "on");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("which apps may ask, and where an answer may go", () => {
  it("takes the listed redirect addresses exactly", () => {
    expect(allowedRedirect(CHATGPT, CHATGPT_BACK)?.name).toBe("ChatGPT");
    expect(allowedRedirect(CLAUDE, CLAUDE_BACK)?.name).toBe("Claude");
    const id = "AbC_1-z";
    expect(allowedRedirect(`https://chatgpt.com/oauth/${id}/client.json`, `https://chatgpt.com/connector/oauth/${id}`)?.name).toBe("ChatGPT");
    expect(allowedRedirect(`https://chatgpt.com/oauth/${id}/client.json`, "https://chatgpt.com/connector/oauth/other")).toBeNull();
    for (const bad of [`${CLAUDE_BACK}/`, `${CLAUDE_BACK}?x=1`, "https://claude.ai.evil.test/api/mcp/auth_callback", CHATGPT_BACK]) {
      expect(allowedRedirect(CLAUDE, bad), bad).toBeNull();
    }
    expect(allowedRedirect("https://evil.test/client.json", CLAUDE_BACK)).toBeNull();
  });

  it("lets Claude Code, and nobody else, come back to this computer on any port", () => {
    const code = "https://claude.ai/oauth/claude-code-client-metadata";
    for (const ok of ["http://localhost:3118/callback", "http://127.0.0.1/callback"]) expect(allowedRedirect(code, ok)?.loopback).toBe(true);
    for (const bad of ["http://localhost/other", "https://localhost/callback", "http://localhost@evil.test/callback", "http://127.1/callback", "http://localhost.evil.test/callback"]) {
      expect(allowedRedirect(code, bad), bad).toBeNull();
    }
    expect(allowedRedirect(CLAUDE, "http://localhost:3118/callback")).toBeNull();
  });

  const good = {
    response_type: "code",
    client_id: CHATGPT,
    redirect_uri: CHATGPT_BACK,
    code_challenge: "c".repeat(43),
    code_challenge_method: "S256",
    resource: RESOURCE,
    state: "s",
  };
  const read = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...good, ...over })) if (v !== undefined) p.set(k, v);
    return readAuthorizationRequest(p);
  };

  it("never redirects for a wrong app or redirect address", () => {
    for (const over of [{ client_id: "https://evil.test/c.json" }, { redirect_uri: "https://evil.test/back" }, { redirect_uri: undefined }]) {
      expect(read(over).kind).toBe("show");
    }
    const twice = new URLSearchParams(Object.entries(good));
    twice.append("redirect_uri", "https://evil.test/back");
    expect(readAuthorizationRequest(twice).kind).toBe("show");
  });

  it("answers every other fault to the app, with the issuer and state", () => {
    for (const [over, error] of [
      [{ response_type: "token" }, "unsupported_response_type"],
      [{ code_challenge: undefined }, "invalid_request"],
      [{ code_challenge_method: "plain" }, "invalid_request"],
      [{ code_challenge_method: undefined }, "invalid_request"],
      [{ resource: undefined }, "invalid_target"],
      [{ resource: "https://permtracker.app/v1" }, "invalid_target"],
      [{ scope: "records:write" }, "invalid_scope"],
    ] as const) {
      const r = read(over);
      if (r.kind !== "redirect") throw new Error(`${JSON.stringify(over)} gave ${r.kind}`);
      const back = new URL(r.url);
      expect([back.origin + back.pathname, back.searchParams.get("error"), back.searchParams.get("iss"), back.searchParams.get("state")]).toEqual([CHATGPT_BACK, error, ISSUER, "s"]);
    }
    expect(read({}).kind).toBe("ok");
    expect(read({ scope: "records:read" }).kind).toBe("ok");
  });
});

describe("consent", () => {
  it("is refused when signed out, unconfirmed, after the session ended, or while the switch is off", async () => {
    const t = createTestContext();
    const args = { clientId: CHATGPT, redirectUri: CHATGPT_BACK, challenge: await challengeOf(VERIFIER), state: null };
    expect((await t.action(api.connectorApps.approve, args)).ok).toBe(false);
    const unconfirmed = await makeUser(t, "new@example.com", false);
    expect((await as(t, unconfirmed).action(api.connectorApps.approve, args)).ok).toBe(false);
    const userId = await makeUser(t, "a@example.com");
    const gone = await t.run(async (ctx) => {
      const id = await ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 60_000 });
      await ctx.db.delete(id);
      return id;
    });
    expect((await t.withIdentity({ subject: `${userId}|${gone}` }).action(api.connectorApps.approve, args)).ok).toBe(false);
    vi.stubEnv("CONNECTOR_SIGN_IN_OPEN", "");
    expect((await as(t, userId).action(api.connectorApps.approve, args)).ok).toBe(false);
  });

  it("never makes a code for an address off the list", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");
    const r = await as(t, userId).action(api.connectorApps.approve, {
      clientId: CHATGPT,
      redirectUri: "https://evil.test/back",
      challenge: await challengeOf(VERIFIER),
      state: null,
    });
    expect(r.ok).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("connectorCodes").collect())).toEqual([]);
  });
});

describe("a code", () => {
  it("gives tokens once, keeping only hashes", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");
    const code = await codeFor(t, userId);
    const r = await redeem(t, code);
    if (!r.ok) throw new Error(r.error);
    expect(r.access).toMatch(/^pt_oat_/);
    expect(r.refresh).toMatch(/^pt_ort_/);
    expect(r.expiresIn).toBe(3600);
    const stored = JSON.stringify([
      await t.run((ctx) => ctx.db.query("connectorGrants").collect()),
      await t.run((ctx) => ctx.db.query("connectorCodes").collect()),
    ]);
    for (const secret of [code, r.access, r.refresh, VERIFIER, r.refresh.slice(7, 23)]) expect(stored).not.toContain(secret);
    expect(await verify(t, r.access)).toMatchObject({ revoked: false, plan: "plus", scopes: ["read", "live_lookup"] });
  });

  it("is refused with the wrong verifier, another app, address or resource, and can't be tried again", async () => {
    for (const over of [
      { verifier: "w".repeat(43) },
      { clientId: CLAUDE },
      { redirectUri: CLAUDE_BACK },
    ]) {
      const t = createTestContext();
      const userId = await makeUser(t, "a@example.com");
      const code = await codeFor(t, userId);
      expect((await redeem(t, code, over)).ok, JSON.stringify(over)).toBe(false);
      expect((await redeem(t, code)).ok, `after ${JSON.stringify(over)}`).toBe(false);
    }
    const t = createTestContext();
    const code = await codeFor(t, await makeUser(t, "a@example.com"));
    expect((await redeem(t, code, { resource: "https://permtracker.app/v1" })).ok).toBe(false);
    expect(await redeem(t, "n".repeat(43))).toEqual({ ok: false, error: "invalid_grant" });
    expect(await redeem(t, "n".repeat(43), { verifier: "" })).toEqual({ ok: false, error: "invalid_grant" });
  });

  it("stops working after 60 seconds", async () => {
    vi.useFakeTimers();
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");
    const code = await codeFor(t, userId);
    vi.advanceTimersByTime(61_000);
    expect((await redeem(t, code)).ok).toBe(false);
  });

  it("used twice ends the connection it made", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");
    const code = await codeFor(t, userId);
    const first = await redeem(t, code);
    if (!first.ok) throw new Error(first.error);
    expect((await redeem(t, code)).ok).toBe(false);
    expect(await verify(t, first.access)).toBeNull();
    expect((await renew(t, first.refresh)).ok).toBe(false);
  });
});

describe("a refresh token", () => {
  it("is replaced on every use", async () => {
    const t = createTestContext();
    const first = await connect(t, await makeUser(t, "a@example.com"));
    const second = await renew(t, first.refresh);
    if (!second.ok) throw new Error(second.error);
    expect(second.refresh).not.toBe(first.refresh);
    expect(await verify(t, first.access)).toBeNull();
    expect(await verify(t, second.access)).not.toBeNull();
  });

  it("used twice ends the connection", async () => {
    const t = createTestContext();
    const first = await connect(t, await makeUser(t, "a@example.com"));
    const second = await renew(t, first.refresh);
    if (!second.ok) throw new Error(second.error);
    expect(await renew(t, first.refresh)).toEqual({ ok: false, error: "invalid_grant" });
    expect(await verify(t, second.access)).toBeNull();
    expect((await renew(t, second.refresh)).ok).toBe(false);
  });

  it("is refused to another app or resource", async () => {
    const t = createTestContext();
    const first = await connect(t, await makeUser(t, "a@example.com"));
    expect((await renew(t, first.refresh, CLAUDE)).ok).toBe(false);
    expect((await renew(t, first.refresh, CHATGPT, "https://permtracker.app/v1")).ok).toBe(false);
  });

  it("stops 60 days after its last use", async () => {
    vi.useFakeTimers();
    const t = createTestContext();
    const first = await connect(t, await makeUser(t, "a@example.com"));
    vi.advanceTimersByTime(59 * 86_400_000);
    const second = await renew(t, first.refresh);
    if (!second.ok) throw new Error(second.error);
    vi.advanceTimersByTime(61 * 86_400_000);
    expect((await renew(t, second.refresh)).ok).toBe(false);
  });

  it("or an access token handed back ends the connection", async () => {
    for (const which of ["access", "refresh"] as const) {
      const t = createTestContext();
      const first = await connect(t, await makeUser(t, "a@example.com"));
      await t.action(api.connectorTokens.revoke, { token: first[which] });
      expect(await verify(t, first.access), which).toBeNull();
    }
  });
});

describe("what ends a connection", () => {
  async function connected() {
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");
    return { t, userId, ...(await connect(t, userId)) };
  }

  it("Remove, by its own account only", async () => {
    const { t, userId, access, refresh } = await connected();
    const other = await makeUser(t, "b@example.com");
    const [app] = (await as(t, userId).query(api.connectorApps.mine, {}))!;
    expect(app).toMatchObject({ name: "ChatGPT" });
    expect(await as(t, other).query(api.connectorApps.mine, {})).toEqual([]);
    await expect(as(t, other).mutation(api.connectorApps.remove, { id: app!.id })).rejects.toThrow();
    expect(await verify(t, access)).not.toBeNull();
    await as(t, userId).mutation(api.connectorApps.remove, { id: app!.id });
    expect(await verify(t, access)).toBeNull();
    expect((await renew(t, refresh)).ok).toBe(false);
  });

  it("a password change, which ends the account's sessions", async () => {
    const { t, userId, access, refresh } = await connected();
    await t.run((ctx) => endSessions(ctx, userId));
    expect(await verify(t, access)).toBeNull();
    expect((await renew(t, refresh)).ok).toBe(false);
  });

  it("an account lock", async () => {
    const { t, userId, access, refresh } = await connected();
    await t.run((ctx) => ctx.db.insert("userProfiles", { ...buildDefaultProfile(userId), suspendedAt: Date.now() }));
    expect(await verify(t, access)).toBeNull();
    expect((await renew(t, refresh)).ok).toBe(false);
  });

  it("an account being deleted, then deleted", async () => {
    const { t, userId, access, refresh } = await connected();
    await t.run((ctx) => ctx.db.patch(userId, { deletedAt: Date.now() } as never));
    expect(await verify(t, access)).toBeNull();
    expect((await renew(t, refresh)).ok).toBe(false);
    await t.run((ctx) => purgeAllUserData(ctx, userId));
    expect(await t.run((ctx) => ctx.db.query("connectorGrants").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("connectorCodes").collect())).toEqual([]);
  });

  it("the nightly prune, which drops only dead ones", async () => {
    vi.useFakeTimers();
    const { t, userId, access } = await connected();
    await t.mutation(internal.connectorApps.prune, {});
    expect(await verify(t, access)).not.toBeNull();
    vi.advanceTimersByTime(61 * 86_400_000);
    await t.mutation(internal.connectorApps.prune, {});
    expect(await as(t, userId).query(api.connectorApps.mine, {})).toEqual([]);
  });
});

describe("ending a connection", () => {
  /** The connection ids the site has been told to drop. */
  const told = async (t: T) =>
    (await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect()))
      .filter((f) => f.name.includes("pushRevoke"))
      .flatMap((f) => (f.args[0] as { keyIds: string[] }).keyIds);
  const apps = (t: T) => t.run((ctx) => ctx.db.query("connectorGrants").collect());

  it("tells the site at once, however it ends", async () => {
    // Held, so nothing scheduled runs after the test.
    vi.useFakeTimers();
    const ways: [string, (t: T, userId: Id<"users">) => Promise<unknown>][] = [
      ["Remove", async (t, userId) => as(t, userId).mutation(api.connectorApps.remove, { id: (await apps(t))[0]!._id })],
      ["a password change", (t, userId) => t.run((ctx) => endSessions(ctx, userId))],
    ];
    for (const [name, end] of ways) {
      const t = createTestContext();
      const userId = await makeUser(t, "a@example.com");
      await connect(t, userId);
      const [grant] = await apps(t);
      await end(t, userId);
      expect(await told(t), name).toEqual([grant!.appId]);
    }
    for (const which of ["handed back", "a code used twice", "a refresh token used twice"]) {
      const t = createTestContext();
      const userId = await makeUser(t, "a@example.com");
      const code = await codeFor(t, userId);
      const first = await redeem(t, code);
      if (!first.ok) throw new Error(first.error);
      const [grant] = await apps(t);
      if (which === "handed back") await t.action(api.connectorTokens.revoke, { token: first.access });
      if (which === "a code used twice") await redeem(t, code);
      if (which === "a refresh token used twice") {
        await renew(t, first.refresh);
        await renew(t, first.refresh);
      }
      expect(await told(t), which).toEqual([grant!.appId]);
    }
  });

  it("tells it of the oldest one, when a new one takes its room", async () => {
    vi.useFakeTimers();
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");
    await connect(t, userId);
    const [oldest] = await apps(t);
    for (let i = 0; i < MAX_APPS; i++) {
      vi.advanceTimersByTime(3 * 60_000);
      await connect(t, userId);
    }
    expect((await apps(t)).length).toBe(MAX_APPS);
    expect(await told(t)).toEqual([oldest!.appId]);
  });

  it("by ending sessions takes what was allowed after the moment they're ended from", async () => {
    vi.useFakeTimers();
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");
    const from = Date.now();
    vi.advanceTimersByTime(1000);
    const later = await connect(t, userId);
    const code = await codeFor(t, userId);
    await t.run((ctx) => endSessions(ctx, userId, null, from));
    expect(await verify(t, later.access)).toBeNull();
    expect((await redeem(t, code)).ok).toBe(false);
  });
});

describe("the switch off", () => {
  it("gives and accepts nothing", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");
    const first = await connect(t, userId);
    const code = await codeFor(t, userId);
    vi.stubEnv("CONNECTOR_SIGN_IN_OPEN", "");
    expect(await t.query(api.connectorApps.open, {})).toBe(false);
    expect((await redeem(t, code)).ok).toBe(false);
    expect((await renew(t, first.refresh)).ok).toBe(false);
    expect(await verify(t, first.access)).toBeNull();
  });
});

describe("the account's export", () => {
  it("names each connected app and no hash", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");
    await connect(t, userId);
    const data = await as(t, userId).query(api.dataExport.getFullAccountData, {});
    expect(data.connectedApps).toEqual([{ app: "ChatGPT", connectedAt: expect.any(Number) }]);
    expect(JSON.stringify(data.connectedApps)).not.toMatch(/Hash/);
  });
});
