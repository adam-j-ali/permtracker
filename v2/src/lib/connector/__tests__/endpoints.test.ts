/**
 * The sign-in's public endpoints, and where a token is and isn't taken. Only Convex is faked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RESOURCE, sha256Hex } from "@convex/lib/connectorRules";

const fetchQuery = vi.fn();
const fetchAction = vi.fn();
vi.mock("convex/nextjs", () => ({
  fetchQuery: (...a: unknown[]) => fetchQuery(...a),
  fetchAction: (...a: unknown[]) => fetchAction(...a),
  fetchMutation: vi.fn(),
}));

const { POST: TOKEN } = await import("@/app/mcp/token/route");
const { POST: REVOKE } = await import("@/app/mcp/revoke/route");
const { GET: SERVER_META } = await import("@/app/.well-known/oauth-authorization-server/route");
const { GET: RESOURCE_META } = await import("@/app/.well-known/oauth-protected-resource/route");
const { GET: RESOURCE_META_MCP } = await import("@/app/.well-known/oauth-protected-resource/mcp/route");
const { GET: CHALLENGE } = await import("@/app/.well-known/openai-apps-challenge/route");
const { POST: MCP } = await import("@/app/mcp/route");
const { GET: ME } = await import("@/app/v1/me/route");
const { GET: WEBHOOKS } = await import("@/app/v1/webhooks/route");
const { extensionSession } = await import("@/lib/extension/server");
const { authenticate, clearKeyCacheForTests } = await import("@/lib/api/auth");
const { clearConnectorOpenForTests } = await import("@/lib/connector/open");

const TOKEN_VALUE = `pt_oat_${"A".repeat(43)}`;
const REFRESH = `pt_ort_${"B".repeat(59)}`;
const CODE = "C".repeat(43);
const VERIFIER = "v".repeat(43);
const CLIENT = "https://chatgpt.com/oauth/client.json";
const BACK = "https://chatgpt.com/connector_platform_oauth_redirect";

let open: boolean | "down" = true;
let grant: Record<string, unknown> | null = null;
const said: string[] = [];
let address = 0;
// Tests run in any order, and the budgets are a minute's: each test starts an hour after the last.
let clock = Date.now();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: (clock += 3_600_000) });
  open = true;
  said.length = 0;
  vi.stubEnv("API_SERVER_SECRET", "test-server-secret");
  grant = {
    keyId: "APP00001",
    revoked: false,
    account: "acct_ABCDEFGHIJKLMNOPQRST",
    plan: "plus",
    accountPlan: "free",
    paywall: false,
    webhookWatches: 10,
    scopes: ["read", "live_lookup"],
    sandbox: false,
    expiresAt: Date.now() + 3_600_000,
    graceUntil: null,
  };
  clearKeyCacheForTests();
  clearConnectorOpenForTests();
  fetchQuery.mockReset().mockImplementation(async (_fn: unknown, args: { tokenHash?: string; keyHash?: string }) => {
    if (args?.tokenHash !== undefined) return grant;
    if (args?.keyHash !== undefined) return null;
    if (open === "down") throw new Error("down");
    return open;
  });
  fetchAction.mockReset().mockResolvedValue({ ok: true, access: TOKEN_VALUE, refresh: REFRESH, expiresIn: 3600 });
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...a: unknown[]) => void said.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : JSON.stringify(x))).join(" ")));
  }
});

afterEach(() => {
  vi.useRealTimers();
});

const good = { grant_type: "authorization_code", client_id: CLIENT, code: CODE, code_verifier: VERIFIER, redirect_uri: BACK, resource: RESOURCE };

function post(route: (r: Request) => Promise<Response>, fields: Record<string, string | undefined> | string, from = `10.0.0.${++address}`) {
  const body =
    typeof fields === "string" ? fields : new URLSearchParams(Object.entries(fields).filter((e): e is [string, string] => e[1] !== undefined)).toString();
  return route(
    new Request("https://permtracker.app/mcp/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-real-ip": from }, body }),
  );
}
const error = async (res: Response) => [res.status, ((await res.json()) as { error: string }).error];

describe("the token endpoint", () => {
  it("trades a code for tokens, never stored by a cache", async () => {
    const res = await post(TOKEN, good);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ access_token: TOKEN_VALUE, token_type: "Bearer", expires_in: 3600, refresh_token: REFRESH, scope: "records:read" });
    expect(fetchAction.mock.calls[0]![1]).toEqual({ code: CODE, verifier: VERIFIER, clientId: CLIENT, redirectUri: BACK, resource: RESOURCE });
  });

  it("trades a refresh token", async () => {
    const res = await post(TOKEN, { grant_type: "refresh_token", client_id: CLIENT, refresh_token: REFRESH, resource: RESOURCE });
    expect(res.status).toBe(200);
    expect(fetchAction.mock.calls[0]![1]).toEqual({ refreshToken: REFRESH, clientId: CLIENT, resource: RESOURCE });
  });

  it("answers each fault with its own code, without asking Convex to write", async () => {
    for (const [fields, code] of [
      [{ ...good, grant_type: undefined }, "invalid_request"],
      [{ ...good, grant_type: "client_credentials" }, "unsupported_grant_type"],
      [{ ...good, grant_type: "password" }, "unsupported_grant_type"],
      [{ ...good, client_id: undefined }, "invalid_request"],
      [{ ...good, client_id: "https://evil.test/c.json" }, "invalid_client"],
      [{ ...good, resource: undefined }, "invalid_target"],
      [{ ...good, resource: "https://permtracker.app/v1" }, "invalid_target"],
      [{ ...good, code: undefined }, "invalid_request"],
      [{ ...good, code_verifier: undefined }, "invalid_request"],
      [{ ...good, redirect_uri: undefined }, "invalid_request"],
      [`${new URLSearchParams(good)}&code=${CODE}`, "invalid_request"],
      ["x".repeat(5000), "invalid_request"],
    ] as const) {
      expect(await error(await post(TOKEN, fields)), JSON.stringify(fields).slice(0, 80)).toEqual([400, code]);
    }
    expect(fetchAction).not.toHaveBeenCalled();
    fetchAction.mockResolvedValue({ ok: false, error: "invalid_grant" });
    expect(await error(await post(TOKEN, good))).toEqual([400, "invalid_grant"]);
  });

  it("holds one address, and everyone together, to a number a minute", async () => {
    let refused = 0;
    for (let i = 0; i < 130; i++) if ((await post(TOKEN, good, "9.9.9.9")).status === 429) refused++;
    expect(refused).toBe(10);
    for (let i = 0; i < 1300; i++) await post(TOKEN, good);
    expect((await post(TOKEN, good)).status).toBe(429);
  });

  it("logs nothing secret when Convex fails", async () => {
    fetchAction.mockRejectedValue(new Error(`bad args ${CODE} ${VERIFIER} ${REFRESH}`));
    expect(await error(await post(TOKEN, good))).toEqual([503, "temporarily_unavailable"]);
    expect(await error(await post(REVOKE, { token: REFRESH }))).toEqual([503, "temporarily_unavailable"]);
    expect(said.length).toBeGreaterThan(0);
    for (const line of said) for (const secret of [CODE, VERIFIER, REFRESH]) expect(line).not.toContain(secret);
  });
});

describe("the revocation endpoint", () => {
  it("passes the token on and answers 200, whatever it was", async () => {
    vi.useFakeTimers({ now: Date.now() + 240_000 });
    fetchAction.mockResolvedValue(null);
    expect((await post(REVOKE, { token: REFRESH, client_id: CLIENT })).status).toBe(200);
    expect(fetchAction.mock.calls[0]![1]).toEqual({ token: REFRESH, clientId: CLIENT });
    expect(await error(await post(REVOKE, {}))).toEqual([400, "invalid_request"]);
    vi.useRealTimers();
  });
});

describe("the metadata", () => {
  const get = (h: (r: Request) => Promise<Response>) => h(new Request("https://permtracker.app/x"));

  it("names one issuer, one resource, PKCE S256, public clients and no registration", async () => {
    const server = await (await get(SERVER_META)).json();
    expect(server).toEqual({
      issuer: "https://permtracker.app",
      authorization_endpoint: "https://permtracker.app/connect-app",
      token_endpoint: "https://permtracker.app/mcp/token",
      revocation_endpoint: "https://permtracker.app/mcp/revoke",
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      revocation_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["records:read"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
    for (const h of [RESOURCE_META, RESOURCE_META_MCP]) {
      expect(await (await get(h)).json()).toMatchObject({ resource: RESOURCE, authorization_servers: ["https://permtracker.app"], scopes_supported: ["records:read"] });
    }
  });

  it("answers the store's challenge only when one is set", async () => {
    expect((await get(CHALLENGE)).status).toBe(404);
    vi.stubEnv("OPENAI_APPS_CHALLENGE", "abc123");
    const res = await get(CHALLENGE);
    expect([res.status, await res.text(), res.headers.get("content-type")]).toEqual([200, "abc123", "text/plain; charset=utf-8"]);
    vi.unstubAllEnvs();
  });

  it("is 404 everywhere while the switch is off, and 503 when it can't be read", async () => {
    const all = () => [get(SERVER_META), get(RESOURCE_META), get(RESOURCE_META_MCP), post(TOKEN, good), post(REVOKE, { token: REFRESH })];
    open = false;
    for (const res of await Promise.all(all())) expect(res.status).toBe(404);
    expect(fetchAction).not.toHaveBeenCalled();
    open = "down";
    clearConnectorOpenForTests();
    for (const res of await Promise.all(all())) expect(res.status).toBe(503);
  });
});

const bearer = (token: string, url = "https://permtracker.app/v1/me") => new Request(url, { headers: { authorization: `Bearer ${token}` } });
const mcpCall = (token: string | null) =>
  MCP(
    new Request("https://permtracker.app/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    }),
  );

describe("where a token works", () => {
  it("on /mcp, asked of Convex by its hash, and nowhere else", async () => {
    expect((await mcpCall(TOKEN_VALUE)).status).toBe(200);
    expect(fetchQuery.mock.calls.map((c) => c[1])).toContainEqual({ tokenHash: await sha256Hex(TOKEN_VALUE) });
    fetchQuery.mockClear();
    expect((await ME(bearer(TOKEN_VALUE))).status).toBe(401);
    expect((await WEBHOOKS(bearer(TOKEN_VALUE, "https://permtracker.app/v1/webhooks"))).status).toBe(401);
    const extension = await extensionSession(bearer(TOKEN_VALUE, "https://permtracker.app/api/extension/account"));
    expect(extension.ok).toBe(false);
    expect(await authenticate(bearer(TOKEN_VALUE))).toMatchObject({ ok: false, code: "invalid_key" });
    expect(fetchQuery).not.toHaveBeenCalled();
  });

  it("answers an unknown or ended token with a 401 that says where to sign in", async () => {
    for (const set of [() => (grant!.expiresAt = Date.now() - 1), () => (grant = null)]) {
      set();
      clearKeyCacheForTests();
      const res = await mcpCall(TOKEN_VALUE);
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain('error="invalid_token"');
      expect(res.headers.get("www-authenticate")).toContain('resource_metadata="https://permtracker.app/.well-known/oauth-protected-resource/mcp"');
    }
  });

  it("is kept for a minute at most, so a removed connection stops within it", async () => {
    const start = Date.now();
    const caller = () => authenticate(bearer(TOKEN_VALUE, RESOURCE), undefined, { apps: true });
    expect((await caller()).ok).toBe(true);
    grant = null;
    vi.useFakeTimers({ now: start + 61_000 });
    expect((await caller()).ok).toBe(false);
    vi.useRealTimers();
  });

  const asApp = (token: string) => authenticate(bearer(token, RESOURCE), undefined, { apps: true });

  it("is judged by its own end on every call, the cached one too", async () => {
    const start = Date.now();
    grant!.expiresAt = start + 5_000;
    expect((await asApp(TOKEN_VALUE)).ok).toBe(true);
    vi.useFakeTimers({ now: start + 6_000 });
    expect((await asApp(TOKEN_VALUE)).ok).toBe(false);
    vi.useRealTimers();
  });

  it("is refused in words about the connection, never about keys", async () => {
    const words = "This connection has ended. Connect the app again.";
    for (const set of [() => (grant!.expiresAt = Date.now() - 1), () => (grant!.revoked = true), () => (grant = null)]) {
      set();
      clearKeyCacheForTests();
      const res = await mcpCall(TOKEN_VALUE);
      expect([res.status, ((await res.json()) as { error: { message: string } }).error.message]).toEqual([401, words]);
      expect(res.headers.get("www-authenticate")).toContain(`error_description="${words}"`);
      grant = { keyId: "APP00001", revoked: false, expiresAt: Date.now() + 3_600_000 };
    }
    expect(await asApp("pt_oat_short")).toMatchObject({ ok: false, message: words });
  });

  it("isn't refused because others from the same address were dead", async () => {
    const good = grant;
    grant = null;
    for (let i = 0; i < 25; i++) expect((await asApp(`pt_oat_${String(i).padStart(43, "0")}`)).ok).toBe(false);
    grant = good;
    expect((await asApp(TOKEN_VALUE)).ok).toBe(true);
  });

  it("is kept through a switch that can't be read, and answered 503 when it was never read", async () => {
    const start = Date.now();
    expect((await mcpCall(TOKEN_VALUE)).status).toBe(200);
    open = "down";
    vi.useFakeTimers({ now: start + 5 * 60_000 });
    expect((await mcpCall(TOKEN_VALUE)).status).toBe(200);
    vi.useRealTimers();
    clearConnectorOpenForTests();
    clearKeyCacheForTests();
    const res = await mcpCall(TOKEN_VALUE);
    expect(res.status).toBe(503);
    // Without a token nothing changes.
    expect((await mcpCall(null)).status).toBe(200);
  });

  it("leaves keys and no key as they were", async () => {
    expect((await mcpCall(null)).status).toBe(200);
    const bad = await mcpCall("nonsense");
    expect(bad.status).toBe(401);
    expect(bad.headers.get("www-authenticate")).not.toContain("resource_metadata");
  });
});
