/** The list of sandbox calls: what a call keeps, and that the one statement keeps the newest forty in order. */
import { createClient } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const db = createClient({ url: ":memory:" });
vi.mock("@/lib/db/client", () => ({
  exec: async (sql: string, args: unknown[]) => (await db.execute({ sql, args: args as never[] })).rowsAffected,
  one: async (sql: string, args: unknown[]) => (await db.execute({ sql, args: args as never[] })).rows[0] ?? null,
}));

import { CALL_LOG_KEEP, describeCall, logSandboxCall, maskedPath, readSandboxCalls } from "../callLog";
import { SANDBOX_KNOWN_RECEIPT as KNOWN } from "../sandboxReceipts";

const call = (at: number) =>
  describeCall({ at, source: "lookup", url: `https://api-int.uscis.gov/case-status/${KNOWN}`, init: {}, response: null, ms: 12.4 });

beforeEach(async () => {
  vi.stubEnv("USCIS_DEMO_OPEN", "on");
  await db.execute("DROP TABLE IF EXISTS perm_docs");
  await db.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)");
});
afterEach(() => vi.unstubAllEnvs());

describe("one call", () => {
  it("keeps named headers only: no token, no cookie, no body", () => {
    const kept = describeCall({
      at: 1,
      source: "server",
      url: "https://api-int.uscis.gov/oauth/accesstoken?client_secret=s3cret",
      init: { method: "POST", headers: { authorization: "Bearer s3cret", "x-other": "s3cret", accept: "application/json" }, body: "client_secret=s3cret" },
      response: new Response("s3cret", { status: 200, headers: { "content-type": "application/json", "x-token": "s3cret" } }),
      ms: 5,
    });
    expect(JSON.stringify(kept)).not.toContain("s3cret");
    expect(kept).toMatchObject({ method: "POST", path: "/oauth/accesstoken", status: 200, sent: { authorization: "Bearer (hidden)", "client id and secret": "(hidden)" }, received: { "content-type": "application/json" } });
  });

  it("masks a receipt anywhere in the path, in either case", () => {
    expect(maskedPath(`/case-status/${KNOWN}`)).toBe("/case-status/EAC********03");
    expect(maskedPath("/a/ioe0000000012/b?x=IOE0000000012")).toBe("/a/IOE********12/b");
  });
});

describe("the list", () => {
  it("holds the newest forty, newest first", async () => {
    for (let i = 1; i <= CALL_LOG_KEEP + 5; i++) await logSandboxCall(call(i));
    const got = await readSandboxCalls();
    expect(got.map((c) => c.at)).toEqual(Array.from({ length: CALL_LOG_KEEP }, (_, i) => CALL_LOG_KEEP + 5 - i));
    expect(got[0]).toEqual(call(CALL_LOG_KEEP + 5));
  });

  it("is empty before the first call, and isn't written while the demo is closed", async () => {
    vi.stubEnv("USCIS_DEMO_OPEN", "");
    await logSandboxCall(call(1));
    expect(await readSandboxCalls()).toEqual([]);
  });

  it("throws when it can't be read, so a failure never looks like no calls", async () => {
    await db.execute("DROP TABLE perm_docs");
    await expect(readSandboxCalls()).rejects.toThrow();
  });
});
