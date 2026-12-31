/**
 * USCIS's sandbox reaches one admin's browser and nothing else (sandboxSession.ts). The real route, client, store and
 * log run here; only the network, the database, the session and Convex are stand-ins, so what's proved is what a request
 * can reach: which of USCIS's hosts is asked, with whose keys, and every statement written.
 */
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const execMock = vi.fn();
const oneMock = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/client", () => ({ exec: (...a: unknown[]) => execMock(...a), one: (...a: unknown[]) => oneMock(...a), rows: vi.fn() }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn(), addBreadcrumb: vi.fn() }));

const session = vi.hoisted(() => ({ token: undefined as string | undefined, cookie: undefined as string | undefined, admins: new Set<string>(), down: false }));
const fetchQuery = vi.hoisted(() => vi.fn());
const fetchMutation = vi.hoisted(() => vi.fn());
vi.mock("@convex-dev/auth/nextjs/server", () => ({ convexAuthNextjsToken: async () => session.token }));
vi.mock("convex/nextjs", () => ({ fetchQuery, fetchMutation, fetchAction: fetchMutation }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "pt_uscis_sandbox" && session.cookie !== undefined ? { name, value: session.cookie } : undefined) }),
}));

import { GET } from "@/app/api/uscis-case-status/route";
import { POST } from "@/app/api/uscis-sandbox/route";
import { lookupSandboxCase, recordStatus, resetEnsured } from "@/lib/db/uscisCaseStatus";
import { EXAMPLE_RECEIPT } from "@/lib/uscis/exampleReceipts";

import { resetIpBuckets } from "../routeHandler";
import { SANDBOX_KNOWN_RECEIPT, SANDBOX_UNKNOWN_RECEIPT, isStagingReceipt, maskReceipt } from "../sandboxReceipts";
import { SANDBOX_COOKIE, SANDBOX_SESSION_MS, sandboxCookieCurrent, sandboxCookieValue } from "../sandboxSession";
import { resetTokenCache, resetTpsBucket, resetUscisReports } from "../torchClient";

const calls: { url: string; init?: RequestInit }[] = [];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function uscis(input: unknown, init?: RequestInit): Response {
  const url = String(input);
  calls.push({ url, init });
  if (url.endsWith("/oauth/accesstoken")) return json(200, { access_token: url.includes("api-int") ? "sandbox-token" : "live-token", expires_in: 3600 });
  if (url.endsWith(SANDBOX_UNKNOWN_RECEIPT)) return json(404, {});
  return json(200, { case_status: { receiptNumber: url.split("/").pop(), formType: "I-140", current_case_status_text_en: "Case Was Received" } });
}

const ask = (receipt: string) => GET(new Request(`https://permtracker.app/api/uscis-case-status?receipt=${receipt}`));
const hosts = () => [...new Set(calls.map((c) => new URL(c.url).host))];
/** Every statement written, with the key or number it was written under. */
const writes = () => execMock.mock.calls.map(([sql, args]) => `${/(?:INTO|UPDATE|FROM|EXISTS)\s+(\w+)/.exec(String(sql))?.[1]}:${String((args as unknown[] | undefined)?.[0] ?? "")}`);

/** The admin, in the browser whose button was pressed. */
function adminOnSandbox(): void {
  session.token = "admin-jwt";
  session.cookie = sandboxCookieValue(Date.now());
}

beforeEach(() => {
  calls.length = 0;
  execMock.mockReset().mockResolvedValue(1);
  // The budget's count for a counter, and nothing stored for a receipt.
  oneMock.mockReset().mockImplementation(async (sql: string) => (/AS n FROM perm_docs/.test(sql) ? { n: 1 } : null));
  fetchMutation.mockReset();
  fetchQuery.mockReset().mockImplementation(async (_q: unknown, _a: unknown, o: { token: string }) => {
    if (session.down) throw new Error("Convex is down");
    return { isAdmin: session.admins.has(o.token) };
  });
  Object.assign(session, { token: undefined, cookie: undefined, admins: new Set(["admin-jwt"]), down: false });
  vi.stubGlobal("fetch", vi.fn(async (i: unknown, init?: RequestInit) => uscis(i, init)));
  vi.stubEnv("USCIS_ENV", "sandbox");
  vi.stubEnv("USCIS_CLIENT_ID", "main-id");
  vi.stubEnv("USCIS_CLIENT_SECRET", "main-secret");
  vi.stubEnv("USCIS_DEMO_OPEN", "on");
  resetTokenCache();
  resetTpsBucket();
  resetUscisReports();
  resetIpBuckets();
  resetEnsured();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("on sandbox keys, who the sandbox answers", () => {
  it("answers the admin's own browser, and says the answer is the test system's", async () => {
    adminOnSandbox();
    const res = await ask(SANDBOX_KNOWN_RECEIPT);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ sandbox: true, source: "live", status: { statusText: "Case Was Received" } });
    expect(hosts()).toEqual(["api-int.uscis.gov"]);
  });

  it("shows the admin an error too, for a number the sandbox doesn't hold", async () => {
    adminOnSandbox();
    const res = await ask(SANDBOX_UNKNOWN_RECEIPT);
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({ reason: "not_found" });
  });

  const nobodyElse: [string, () => void][] = [
    ["a visitor", () => {}],
    ["a visitor who made up the cookie", () => void (session.cookie = sandboxCookieValue(Date.now()))],
    ["a signed-in person with the admin's cookie copied over", () => Object.assign(session, { token: "someone-jwt", cookie: sandboxCookieValue(Date.now()) })],
    ["the admin in a browser that never pressed the button", () => void (session.token = "admin-jwt")],
    ["the admin once the two hours are up", () => Object.assign(session, { token: "admin-jwt", cookie: String(Date.now() - 1) })],
    ["the admin with a cookie that never ends", () => Object.assign(session, { token: "admin-jwt", cookie: "9999999999999" })],
    ["the admin while Convex can't say who they are", () => (adminOnSandbox(), void (session.down = true))],
    ["the admin while the demo is closed", () => (adminOnSandbox(), vi.stubEnv("USCIS_DEMO_OPEN", ""))],
    ["the admin while the setting holds anything but on", () => (adminOnSandbox(), vi.stubEnv("USCIS_DEMO_OPEN", "true"))],
  ];
  it.each(nobodyElse)("refuses %s, asking USCIS nothing and writing nothing", async (_who, as) => {
    as();
    const res = await ask(SANDBOX_KNOWN_RECEIPT);
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({ reason: "disabled" });
    expect(calls).toEqual([]);
    expect(execMock).not.toHaveBeenCalled();
  });

  it("doesn't ask Convex anything for a visitor without the cookie", async () => {
    await ask(SANDBOX_KNOWN_RECEIPT);
    expect(fetchQuery).not.toHaveBeenCalled();
  });

  it("asks who the admin is on every lookup, so signing out ends it at once", async () => {
    adminOnSandbox();
    expect((await ask(SANDBOX_KNOWN_RECEIPT)).status).toBe(200);
    session.token = undefined;
    expect((await ask(SANDBOX_KNOWN_RECEIPT)).status).toBe(503);
  });
});

describe("on production keys, beside the public lookup", () => {
  beforeEach(() => vi.stubEnv("USCIS_ENV", "production"));

  it.each([
    ["a visitor", () => {}],
    ["a visitor with a made-up cookie", () => void (session.cookie = sandboxCookieValue(Date.now()))],
    ["the admin with the demo closed", () => (adminOnSandbox(), vi.stubEnv("USCIS_DEMO_OPEN", ""))],
  ] as [string, () => void][])("asks only production for %s, even with the sandbox's own pair set", async (_who, as) => {
    vi.stubEnv("USCIS_SANDBOX_CLIENT_ID", "test-id");
    vi.stubEnv("USCIS_SANDBOX_CLIENT_SECRET", "test-secret");
    as();
    const res = await ask(EXAMPLE_RECEIPT);
    expect(res.status).toBe(200);
    expect(await res.json()).not.toHaveProperty("sandbox");
    expect(hosts()).toEqual(["api.uscis.gov"]);
    expect(writes().some((w) => w.includes("sandbox"))).toBe(false);
  });

  it("keeps the two apart when they're asked at the same moment: hosts, keys, tokens and what's stored", async () => {
    vi.stubEnv("USCIS_SANDBOX_CLIENT_ID", "test-id");
    vi.stubEnv("USCIS_SANDBOX_CLIENT_SECRET", "test-secret");
    // The visitor's request reads no cookie; the admin's does. Two requests can't share the stand-in, so they alternate.
    await ask(EXAMPLE_RECEIPT);
    adminOnSandbox();
    await ask(SANDBOX_KNOWN_RECEIPT);
    session.cookie = undefined;
    await ask(EXAMPLE_RECEIPT);
    for (const c of calls) {
      const test = c.url.includes("api-int");
      const sent = `${String(c.init?.body ?? "")} ${new Headers(c.init?.headers).get("authorization") ?? ""}`;
      expect(sent).not.toContain(test ? "main-" : "test-");
      expect(sent).not.toContain(test ? "live-token" : "sandbox-token");
      expect(c.url.endsWith(SANDBOX_KNOWN_RECEIPT)).toBe(test && c.url.includes("/case-status/"));
    }
    const stored = writes().filter((w) => w.startsWith("uscis_case_status:") && w !== "uscis_case_status:");
    expect(new Set(stored)).toEqual(new Set([`uscis_case_status:${EXAMPLE_RECEIPT}`]));
  });

  it("never sends production's id and secret to the sandbox: without the sandbox's own pair there's no answer", async () => {
    adminOnSandbox();
    const res = await ask(SANDBOX_KNOWN_RECEIPT);
    expect(res.status).toBe(503);
    expect(calls).toEqual([]);
  });
});

describe("what a sandbox answer leaves behind", () => {
  it("writes the sandbox's own call count and call list, and nothing else anywhere", async () => {
    adminOnSandbox();
    await ask(SANDBOX_KNOWN_RECEIPT);
    await ask(SANDBOX_UNKNOWN_RECEIPT);
    const day = /^perm_docs:uscis_sandbox_budget_\d{4}-\d{2}-\d{2}$/;
    expect(writes().length).toBeGreaterThan(0);
    for (const w of writes()) expect(w === "perm_docs:uscis_sandbox_calls" || day.test(w), w).toBe(true);
    // The table of real cases is neither written nor read, and Convex is asked only who this is.
    expect(oneMock.mock.calls.some(([sql]) => String(sql).includes("uscis_case_status"))).toBe(false);
    expect(fetchMutation).not.toHaveBeenCalled();
    expect(hosts()).toEqual(["api-int.uscis.gov"]);
  });

  it("is refused by the store itself, whoever hands it over", async () => {
    const r = await lookupSandboxCase(SANDBOX_KNOWN_RECEIPT, new Date());
    if (r.kind !== "ok") throw new Error(r.kind);
    execMock.mockClear();
    await expect(recordStatus(r.status, new Date())).rejects.toThrow("never stored");
    expect(execMock).not.toHaveBeenCalled();
  });

  it("keeps the token, the keys and the receipt out of the list of calls", async () => {
    vi.stubEnv("USCIS_DEMO_ID", "1234");
    adminOnSandbox();
    await ask(SANDBOX_KNOWN_RECEIPT);
    const kept = JSON.stringify(execMock.mock.calls);
    const logged = execMock.mock.calls.filter(([, a]) => (a as unknown[])[0] === "uscis_sandbox_calls").map(([, a]) => JSON.parse(String((a as unknown[])[1])));
    expect(logged).toHaveLength(2);
    expect(logged[1]).toMatchObject({ source: "lookup", status: 200, path: `/case-status/${maskReceipt(SANDBOX_KNOWN_RECEIPT)}`, sent: { authorization: "Bearer (hidden)", demo_id: "1234" } });
    for (const secret of ["sandbox-token", "main-id", "main-secret", SANDBOX_KNOWN_RECEIPT]) expect(kept).not.toContain(secret);
  });
});

describe("a real number and the sandbox", () => {
  it.each([EXAMPLE_RECEIPT, "IOE0000000012", "LIN3512345678"])("is refused here and never sent (%s)", async (receipt) => {
    adminOnSandbox();
    const res = await ask(receipt);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ reason: "not_staging" });
    expect(calls).toEqual([]);
    expect(execMock).not.toHaveBeenCalled();
  });

  it("knows USCIS's staging numbers by a day that doesn't exist", () => {
    expect(isStagingReceipt(SANDBOX_KNOWN_RECEIPT)).toBe(true);
    expect(isStagingReceipt(SANDBOX_UNKNOWN_RECEIPT)).toBe(true);
    for (const r of [EXAMPLE_RECEIPT, "IOE0000000012", "", SANDBOX_KNOWN_RECEIPT.replace("EAC", "IOE"), `${SANDBOX_KNOWN_RECEIPT}0`, SANDBOX_KNOWN_RECEIPT.toLowerCase()]) {
      expect(isStagingReceipt(r), r).toBe(false);
    }
  });
});

describe("the button (POST /api/uscis-sandbox)", () => {
  const press = (body: unknown, type = "application/json") =>
    POST(new Request("https://permtracker.app/api/uscis-sandbox", { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) }));

  it("gives the admin a cookie a script can't read, for two hours, and takes it back", async () => {
    session.token = "admin-jwt";
    const on = (await press({ on: true })).headers.get("set-cookie") ?? "";
    expect(on).toMatch(new RegExp(`^${SANDBOX_COOKIE}=\\d{13};`));
    expect(on).toMatch(/HttpOnly/i);
    expect(on).toMatch(/SameSite=strict/i);
    expect(on).toContain(`Max-Age=${SANDBOX_SESSION_MS / 1000}`);
    expect((await press({ on: false })).headers.get("set-cookie")).toMatch(/Max-Age=0/);
  });

  it("sets nothing for anyone else, for a form post, or while the demo is closed", async () => {
    expect((await press({ on: true })).status).toBe(403);
    session.token = "someone-jwt";
    expect((await press({ on: true })).status).toBe(403);
    session.token = "admin-jwt";
    expect((await press({ on: true }, "text/plain")).status).toBe(415);
    expect((await press({ on: "yes" })).status).toBe(400);
    vi.stubEnv("USCIS_DEMO_OPEN", "");
    const shut = await press({ on: true });
    expect(shut.status).toBe(404);
    expect(shut.headers.get("set-cookie")).toBeNull();
  });

  it("reads a cookie's end strictly", () => {
    const now = Date.now();
    expect(sandboxCookieCurrent(sandboxCookieValue(now), now)).toBe(true);
    for (const v of [undefined, null, "", "1", "on", String(now), `${now + SANDBOX_SESSION_MS + 1}`, ` ${now + 1}`]) expect(sandboxCookieCurrent(v, now), String(v)).toBe(false);
  });
});

describe("the wiring", () => {
  const ROOT = join(__dirname, "../../../..");
  const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
  const sources = execSync("git ls-files -co --exclude-standard src convex", { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.tsx?$/.test(f) && !/__tests__|\.test\./.test(f));
  const naming = (word: string) => sources.filter((f) => read(f).includes(word)).sort();

  it("runs the session refresh on the lookup only for a browser carrying the cookie", () => {
    const proxy = read("src/proxy.ts");
    for (const path of ["/uscis-case-status", "/api/uscis-case-status"]) {
      expect(proxy).toContain(`{ source: "${path}", has: [{ type: "cookie", key: "${SANDBOX_COOKIE}" }] }`);
    }
  });

  it("asks the sandbox by name from two places only, and nothing in Convex knows of it", () => {
    expect(naming('env: "sandbox"')).toEqual(["src/lib/db/uscisCaseStatus.ts", "src/lib/uscis/receiptCheck.ts"]);
    expect(naming("lookupSandboxCase")).toEqual(["src/app/api/uscis-case-status/route.ts", "src/lib/db/uscisCaseStatus.ts"]);
    expect(naming("USCIS_DEMO_OPEN").filter((f) => f.startsWith("convex/"))).toEqual([]);
  });

  it("gives the sandbox's page none of the parts that keep, follow, share or count a number", () => {
    const page = read("src/app/(site)/(public)/uscis-case-status/SandboxLookup.tsx");
    const imports = [...page.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    expect(imports).toEqual([
      "@phosphor-icons/react/ssr",
      "@/components/ui/intent-link",
      "@/components/tools/UscisReceiptForm",
      "@/components/tools/UscisStatusResult",
      "@/lib/uscis/receipt",
      "./frame",
      "./UscisStatusShell",
    ]);
  });

  it("gives the hand-run check no way to write or send", () => {
    const check = read("src/lib/uscis/receiptCheck.ts") + read("src/app/api/uscis-receipt-check/route.ts");
    expect(check).not.toMatch(/convex\/nextjs|_generated|lib\/db|resend|fetchMutation|\bfetch\(/i);
  });
});
