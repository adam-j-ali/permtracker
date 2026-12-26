import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { API_PLANS } from "@convex/lib/apiPlans";

const authenticate = vi.fn();
const takeMinute = vi.fn();
const checkAllowance = vi.fn();
const countCall = vi.fn();
vi.mock("../auth", () => ({ authenticate: (...a: unknown[]) => authenticate(...a) }));
vi.mock("../usage", () => ({
  takeMinute: (...a: unknown[]) => takeMinute(...a),
  checkAllowance: (...a: unknown[]) => checkAllowance(...a),
  countCall: (...a: unknown[]) => countCall(...a),
}));

const countToolCall = vi.fn();
vi.mock("../toolUsage", async (orig) => ({
  ...(await orig<typeof import("../toolUsage")>()),
  countToolCall: (...a: unknown[]) => countToolCall(...a),
}));

import { apiError, apiGet, DOCS_URL } from "../route";
import { ProblemSchema } from "../schemas";
import type { ReadResult } from "../reads";

const KEY_CALLER = {
  kind: "key" as const,
  keyId: "KEY00001",
  account: "acct_a",
  plan: API_PLANS.free,
  accountPlan: "free" as const,
  paywall: true,
  scopes: ["read" as const],
  sandbox: false,
  expiresAt: null,
};
const meta = { source: "DOL", asOf: "2026-10-01", url: "https://permtracker.app/x" };

function call(read: () => Promise<ReadResult<unknown>>) {
  const GET = apiGet(async () => read());
  return GET(new Request("https://permtracker.app/v1/queue"), { params: Promise.resolve({}) });
}

beforeEach(() => {
  authenticate.mockReset().mockResolvedValue({ ok: true, caller: KEY_CALLER });
  takeMinute.mockReset().mockReturnValue({ ok: true, remaining: 9, reset: 40 });
  checkAllowance.mockReset().mockResolvedValue({ ok: true, today: 3, month: 30 });
  countCall.mockReset();
  countToolCall.mockReset();
});

describe("a /v1 call", () => {
  it("answers data with its source, the limits in headers, and counts once", async () => {
    const res = await call(async () => ({ ok: true, data: { a: 1 }, meta }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { a: 1 }, meta });
    expect(res.headers.get("RateLimit-Remaining")).toBe("9");
    expect(res.headers.get("X-Calls-Today")).toBe(`4/${API_PLANS.free.perDay}`);
    expect(res.headers.get("X-Calls-Month")).toBe(`31/${API_PLANS.free.perMonth}`);
    expect(res.headers.get("Cache-Control")).toBe("private, no-cache");
    expect(countCall).toHaveBeenCalledExactlyOnceWith("acct_a", "KEY00001");
    expect(countToolCall).toHaveBeenCalledExactlyOnceWith("v1", "/queue", false);
  });

  describe("asked again with the answer's ETag", () => {
    const ask = (data: unknown, tag?: string, opts = {}) =>
      apiGet(async () => ({ ok: true, data, meta }), opts)(
        new Request("https://permtracker.app/v1/queue", { headers: tag ? { "If-None-Match": tag } : {} }),
        { params: Promise.resolve({}) },
      );

    it("answers 304 with no body while nothing changed: one of the minute's calls, none of the day's", async () => {
      const etag = (await ask({ a: 1 })).headers.get("ETag")!;
      expect(etag).toMatch(/^W\/"[\w-]{27}"$/);
      countCall.mockClear();
      countToolCall.mockClear();
      takeMinute.mockClear();

      for (const sent of [etag, etag.slice(2), `"other", ${etag}`]) {
        const res = await ask({ a: 1 }, sent);
        expect(res.status, sent).toBe(304);
        expect(await res.text()).toBe("");
        expect(res.headers.get("ETag")).toBe(etag);
        expect(res.headers.get("X-Calls-Today")).toBe(`3/${API_PLANS.free.perDay}`);
      }
      expect(takeMinute).toHaveBeenCalledTimes(3);
      expect(countCall).not.toHaveBeenCalled();
      expect(countToolCall).not.toHaveBeenCalled();
    });

    it("answers in full, and counts, once the data or its day changed, and to a bare *", async () => {
      const etag = (await ask({ a: 1 })).headers.get("ETag")!;
      countCall.mockClear();
      const changed = await ask({ a: 2 }, etag);
      expect(changed.status).toBe(200);
      expect(await changed.json()).toEqual({ data: { a: 2 }, meta });
      const newDay = apiGet(async () => ({ ok: true, data: { a: 1 }, meta: { ...meta, asOf: "2026-10-02" } }));
      const req = new Request("https://permtracker.app/v1/queue", { headers: { "If-None-Match": etag } });
      expect((await newDay(req, { params: Promise.resolve({}) })).status).toBe(200);
      expect((await ask({ a: 1 }, "*")).status).toBe(200);
      expect(countCall).toHaveBeenCalledTimes(3);
    });

    it("never answers 304 past the day's allowance", async () => {
      const etag = (await ask({ a: 1 })).headers.get("ETag")!;
      checkAllowance.mockResolvedValue({ ok: false, which: "day", retryAfter: 60 });
      expect((await ask({ a: 1 }, etag)).status).toBe(429);
    });

    it("leaves an answer that opts out untagged, counted and not kept", async () => {
      const res = await ask({ a: 1 }, undefined, { tagged: () => false });
      expect(res.headers.get("ETag")).toBeNull();
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(countCall).toHaveBeenCalledOnce();
    });

    it("tags a stored case and never one asked of DOL live", () => {
      const src = readFileSync("src/app/v1/cases/[caseNumber]/route.ts", "utf8");
      expect(src).toContain('tagged: (url) => url.searchParams.get("live") !== "1"');
    });
  });

  it("counts a lookup that found nothing by its documented path, never the number asked", async () => {
    const GET = apiGet(async () => ({ ok: false, status: 404, code: "not_found", message: "none" }));
    await GET(new Request("https://permtracker.app/v1/cases/G-100-24001-000001"), { params: Promise.resolve({ caseNumber: "G-100-24001-000001" }) });
    expect(countToolCall).toHaveBeenCalledExactlyOnceWith("v1", "/cases/{caseNumber}", true);
  });

  it("refuses a call with no key, naming where to get one, and runs nothing", async () => {
    authenticate.mockResolvedValue({ ok: true, caller: { kind: "anonymous" } });
    const read = vi.fn();
    const res = await call(read);
    expect(res.status).toBe(401);
    expect((await res.json()).error).toMatchObject({ code: "missing_key" });
    expect(read).not.toHaveBeenCalled();
    expect(countCall).not.toHaveBeenCalled();
  });

  it("refuses a bad key with 401 and an unchecked one with 503", async () => {
    authenticate.mockResolvedValueOnce({ ok: false, code: "invalid_key", message: "no" });
    expect((await call(vi.fn())).status).toBe(401);
    authenticate.mockResolvedValueOnce({ ok: false, code: "key_check_failed", message: "later" });
    const res = await call(vi.fn());
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("60");
  });

  it("refuses past the minute limit with Retry-After, before reading", async () => {
    takeMinute.mockReturnValue({ ok: false, remaining: 0, reset: 17 });
    const read = vi.fn();
    const res = await call(read);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("17");
    expect((await res.json()).error.code).toBe("rate_limited");
    expect(read).not.toHaveBeenCalled();
  });

  it("answers a refusal as a problem document that still carries the error object version 1.0 sent", async () => {
    // Arrange
    takeMinute.mockReturnValue({ ok: false, remaining: 0, reset: 42 });
    // Act
    const res = await call(async () => ({ ok: true, data: {}, meta }));
    const body = (await res.json()) as Record<string, unknown>;
    // Assert: the standard's members, the stable code, and the old object word for word.
    expect(res.status).toBe(429);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
    expect(ProblemSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      type: "https://permtracker.app/developers#error-rate-limited",
      title: "Too many calls this minute",
      status: 429,
      code: "rate_limited",
      retryAfter: 42,
    });
    expect(body.detail).toBe((body.error as { message: string }).message);
    expect(body.error).toMatchObject({ code: "rate_limited", retryAfter: 42, docs: "https://permtracker.app/developers" });
    expect(res.headers.get("Retry-After")).toBe("42");
  });

  it("refuses past the day's allowance, saying when it resets", async () => {
    checkAllowance.mockResolvedValue({ ok: false, which: "day", today: 300, month: 900, retryAfter: 3600 });
    const res = await call(vi.fn());
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error.code).toBe("daily_limit");
    expect(body.error.message).toContain("midnight UTC");
    expect(res.headers.get("Retry-After")).toBe("3600");
  });

  it("counts a not-found, because the lookup ran", async () => {
    const res = await call(async () => ({ ok: false, status: 404, code: "not_found", message: "none" }));
    expect(res.status).toBe(404);
    expect(countCall).toHaveBeenCalledTimes(1);
  });

  it("doesn't count a malformed request", async () => {
    const res = await call(async () => ({ ok: false, status: 400, code: "bad_request", message: "bad" }));
    expect(res.status).toBe(400);
    expect(countCall).not.toHaveBeenCalled();
    expect(countToolCall).not.toHaveBeenCalled();
  });

  it("answers our own failure as 500 and doesn't count it", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call(async () => {
      throw new Error("db down");
    });
    expect(res.status).toBe(500);
    expect((await res.json()).error.message).toContain("Nothing was counted");
    expect(countCall).not.toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("scopes and sandbox keys", () => {
  it("refuses a key without the scope a call needs, before reading or counting", async () => {
    const read = vi.fn();
    const GET = apiGet(read, { scope: "export" });
    const res = await GET(new Request("https://permtracker.app/v1/exports/employers"), { params: Promise.resolve({}) });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe("missing_scope");
    expect(body.error.message).toContain('"export"');
    expect(read).not.toHaveBeenCalled();
    expect(takeMinute).not.toHaveBeenCalled();
  });

  it("answers a sandbox key from the samples, never the live read, and counts nothing", async () => {
    authenticate.mockResolvedValue({ ok: true, caller: { ...KEY_CALLER, sandbox: true } });
    const read = vi.fn();
    const GET = apiGet<{ caseNumber: string }>(read);
    const res = await GET(new Request("https://permtracker.app/v1/cases/G-100-26000-000101"), {
      params: Promise.resolve({ caseNumber: "G-100-26000-000101" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.employer).toBe("Example Robotics LLC");
    expect(body.meta.source).toMatch(/sandbox/i);
    expect(res.headers.get("X-Sandbox")).toBe("true");
    expect(read).not.toHaveBeenCalled();
    expect(checkAllowance).not.toHaveBeenCalled();
    expect(countCall).not.toHaveBeenCalled();
  });

  it("still holds a sandbox key to the minute limit", async () => {
    authenticate.mockResolvedValue({ ok: true, caller: { ...KEY_CALLER, sandbox: true } });
    takeMinute.mockReturnValue({ ok: false, remaining: 0, reset: 9 });
    expect((await call(vi.fn())).status).toBe(429);
  });
});


describe("the front door's own refusals under /v1", () => {
  // nginx answers these before the app is asked, so each body is typed into its file. It has to be the body the
  // API itself sends for the same code, or a client reading `error.code` gets nothing from the front door.
  const conf = readFileSync("scripts/oracle/nginx/permtracker.conf", "utf8");

  function typed(location: string): { status: number; body: Record<string, unknown> } {
    const m = new RegExp(`location ${location} \\{[^']*return (\\d{3}) '([^']+)';`).exec(conf);
    if (!m) throw new Error(`no ${location} in the front door's file`);
    return { status: Number(m[1]), body: JSON.parse(m[2]!) as Record<string, unknown> };
  }

  it.each([
    ["@pt_slow_down_v1", 429, "rate_limited", 30],
    ["@pt_busy_v1", 503, "unavailable", 15],
  ])("%s sends what the API sends for the same code", async (location, status, code, retryAfter) => {
    // Arrange: the body typed into nginx's file.
    const sent = typed(location);
    // Act: the API's own refusal for that code, words and wait, with the live site's address.
    const ours = await apiError(status, code, String(sent.body.detail), { retryAfter }).json();
    // The front door answers before the app, so it has no request id to send.
    delete ours.requestId;
    delete ours.error.requestId;
    const expected = JSON.parse(JSON.stringify(ours).replaceAll(DOCS_URL, "https://permtracker.app/developers"));
    // Assert
    expect(sent.status).toBe(status);
    expect(sent.body).toEqual(expected);
    expect(ProblemSchema.safeParse(sent.body).success).toBe(true);
  });

  it("is where /v1 sends a caller it turns away", () => {
    const v1 = /location ~ \^\/v1\(\/\|\$\) \{[^}]*\}/.exec(conf)?.[0] ?? "";
    expect(v1).toContain("error_page 429 @pt_slow_down_v1;");
    expect(v1).toContain("error_page 503 @pt_busy_v1;");
  });
});

describe("the request id", () => {
  it("is the same in the header and the body of a refusal, and new for each", async () => {
    const [a, b] = [apiError(404, "not_found", "No."), apiError(404, "not_found", "No.")];
    const body = await a.json();
    expect(body.requestId).toBe(a.headers.get("X-Request-Id"));
    expect(body.error.requestId).toBe(body.requestId);
    expect(a.headers.get("X-Request-Id")).not.toBe(b.headers.get("X-Request-Id"));
  });
});
