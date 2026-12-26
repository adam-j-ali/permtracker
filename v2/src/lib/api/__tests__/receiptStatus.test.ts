/**
 * The receipt lookup with its switch on: both doors (the /v1 endpoint and the assistants' tool), the real usage
 * counting, and only the key check, the database and the receipt reads faked.
 *
 * What it holds: a number is in the request and nowhere else, one is asked at a time, the day's count is charged
 * before anything is read, and no refusal says whether a number is one we hold.
 */
import { lintFromString, createConfig } from "@redocly/openapi-core";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { API_PLANS, API_RECEIPT_DAILY_CAP } from "@convex/lib/apiPlans";

const authenticate = vi.fn();
const bump = vi.fn();
const exec = vi.fn();
const lastStatus = vi.fn();
const visits = vi.fn();
vi.mock("../auth", () => ({ authenticate: (...a: unknown[]) => authenticate(...a) }));
vi.mock("@/lib/db/embedLookup", () => ({ bumpDocCount: (...a: unknown[]) => bump(...a) }));
vi.mock("@/lib/db/client", async (orig) => ({ ...(await orig<object>()), exec: (...a: unknown[]) => exec(...a), one: async () => null, rows: async () => [] }));
vi.mock("@/lib/db/uscisSample", async (orig) => ({
  ...(await orig<object>()),
  getReceiptLastStatus: (...a: unknown[]) => lastStatus(...a),
  getReceiptVisits: (...a: unknown[]) => visits(...a),
}));

// The registry reads the switch as it loads, and test files share a process: load it afresh with the switch on, and
// leave neither the switch nor the open registry behind.
vi.resetModules();
vi.stubEnv("RECEIPT_LOOKUP_API_OPEN", "on");
const { POST } = await import("@/app/v1/uscis/receipt-status/route");
const { POST: MCP } = await import("@/app/mcp/route");
const { ENDPOINTS, MCP_TOOLS, openApiDocument } = await import("../openapi");
const { API_ERRORS } = await import("../errors");
const { ReceiptStatusSchema } = await import("../figureSchemas");
const { flushToolUsageForTests, resetToolUsageForTests } = await import("../toolUsage");
const { EXAMPLE_ONLINE_RECEIPT, EXAMPLE_RECEIPT } = await import("@/lib/uscis/exampleReceipts");

const NUMBER = "SRC3512312345";
const ACCOUNT = "acct_ABCDEFGHIJKLMNOPQRST";
const key = (over: Record<string, unknown> = {}) => ({
  ok: true,
  caller: { kind: "key", keyId: "KEY00001", keyHash: "h", account: ACCOUNT, plan: API_PLANS.free, accountPlan: "free", paywall: true, scopes: ["read"], sandbox: false, expiresAt: null, ...over },
});
const SEEN = { form: "I-765", grp: "approved", status: "Card Was Mailed To Me", checked_on: "2026-12-20", since_on: "2026-12-18", month: "2026-09" };

/** Everything written anywhere while a test runs: every console line, and every statement and counter sent to the database. */
const said: string[] = [];
const record = (...a: unknown[]) => void said.push(a.map((x) => (x instanceof Error ? `${x.name} ${x.message} ${x.stack}` : typeof x === "string" ? x : JSON.stringify(x))).join(" "));

const ask = (body: unknown, query = "") =>
  POST(new Request(`https://permtracker.app/v1/uscis/receipt-status${query}`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

async function tool(args: Record<string, unknown>, method = "tools/call") {
  const res = await MCP(
    new Request("https://permtracker.app/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: method === "tools/call" ? { name: "get_receipt_status", arguments: args } : {} }),
    }),
  );
  const text = await res.text();
  const line = text.split("\n").find((l) => l.startsWith("data: "));
  return JSON.parse(line ? line.slice(6) : text).result;
}

afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

let keys = 0;
beforeEach(() => {
  said.length = 0;
  resetToolUsageForTests();
  for (const level of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, level).mockImplementation(record);
  // A key of its own for each call: the minute's limit isn't what these test.
  authenticate.mockReset().mockImplementation(async () => key({ keyId: `KEY${++keys}` }));
  bump.mockReset().mockImplementation(async (...a: unknown[]) => (record(...a), 1));
  exec.mockReset().mockImplementation(async (...a: unknown[]) => (record(...a), 1));
  lastStatus.mockReset().mockResolvedValue(SEEN);
  visits.mockReset().mockResolvedValue({ source: "history", visits: [{ status: SEEN.status, grp: "approved", firstSeen: "2026-12-18", uscOn: "2026-12-17" }] });
});

describe("one receipt number's last status", () => {
  it("answers what we last saw, with USCIS's own day and ours apart, and the sentence that says so", async () => {
    const res = await ask({ receipt: "src-35-123-12345" });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(lastStatus).toHaveBeenCalledWith(NUMBER);
    expect(body.data).toEqual({
      checked: true,
      form: "I-765",
      status: "Card Was Mailed To Me",
      group: "approved",
      checkedOn: "2026-12-20",
      statusSince: "2026-12-17",
      firstSeenOn: "2026-12-18",
      receivedMonth: "2026-09",
      note: "This is the last status we saw, on December 20, 2026. USCIS's own page is the authority.",
      uscisUrl: "https://egov.uscis.gov/casestatus/landing.do",
      unreadable: [],
    });
    expect(body.meta.asOf).toBe("2026-12-20");
    expect(ReceiptStatusSchema.safeParse(body.data).success).toBe(true);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("never passes our first sight of a status off as USCIS's day, and says when the day couldn't be read", async () => {
    visits.mockResolvedValue(null);
    expect((await (await ask({ receipt: NUMBER })).json()).data).toMatchObject({ statusSince: null, firstSeenOn: "2026-12-18", unreadable: [] });
    // The history's newest status is an older one: its day belongs to that status.
    visits.mockResolvedValue({ source: "history", visits: [{ status: "Case Was Received", grp: "waiting", firstSeen: "2026-09-02", uscOn: "2026-09-01" }] });
    expect((await (await ask({ receipt: NUMBER })).json()).data.statusSince).toBeNull();
    visits.mockRejectedValue(new Error(`no ${NUMBER}`));
    expect((await (await ask({ receipt: NUMBER })).json()).data).toMatchObject({ checked: true, statusSince: null, unreadable: ["statusSince"] });
  });

  it("says we haven't checked a number, with USCIS's page, never that there's no such case", async () => {
    lastStatus.mockResolvedValue(null);
    const res = await ask({ receipt: NUMBER });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({ checked: false, status: null, note: "We haven't checked this one. USCIS's own page has its status.", uscisUrl: "https://egov.uscis.gov/casestatus/landing.do" });
    expect(JSON.stringify(body)).not.toMatch(/no such|not found|doesn't exist|no record/i);
    // It asks for nothing to be checked: the count is the only thing written.
    expect(bump.mock.calls.map((c) => c[1])).toEqual([ACCOUNT, "all"]);
    expect(exec).not.toHaveBeenCalled();
  });
});

describe("the number stays in the request", () => {
  it("is in no answer, log line, count or usage row, whatever happens to the call", async () => {
    const quoting = () => new Error(`SQLITE_ERROR near ${NUMBER}`);
    const answers: string[] = [];
    const both = async () => {
      answers.push(await (await ask({ receipt: NUMBER })).text(), JSON.stringify(await tool({ receipt: NUMBER })));
    };
    await both(); // answered
    lastStatus.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    await both(); // not checked
    lastStatus.mockRejectedValueOnce(quoting()).mockRejectedValueOnce(quoting());
    await both(); // the read failed
    visits.mockRejectedValueOnce(quoting()).mockRejectedValueOnce(quoting());
    await both(); // its history failed
    bump.mockRejectedValueOnce(quoting()).mockRejectedValueOnce(quoting());
    await both(); // the count failed
    bump.mockResolvedValueOnce(9_999).mockResolvedValueOnce(9_999);
    await both(); // the day is used
    answers.push(await (await ask({ receipt: NUMBER }, `?receipt=${NUMBER}`)).text());
    answers.push(await (await ask({ receipt: `${NUMBER}, ${NUMBER}` })).text());
    answers.push(await (await ask(`{"receipt": "${NUMBER}"`)).text());
    await flushToolUsageForTests();

    // The control: the failures were logged, and the usage was written under the endpoint's and the tool's names.
    expect(said.filter((l) => l.includes("[apiReceipt]"))).toHaveLength(6);
    expect(said.join("\n")).toContain("/uscis/receipt-status");
    expect(said.join("\n")).toContain("get_receipt_status");
    expect(answers).toHaveLength(15);
    for (const line of [...said, ...answers]) expect(line).not.toMatch(/3512312345/);
  });

  it("is refused in the address, and a list, a range or a block is refused in the body, before the day's count", async () => {
    for (const [body, query] of [
      [{ receipt: NUMBER }, `?receipt=${NUMBER}`],
      [{ receipt: [NUMBER] }, ""],
      [{ receipts: [NUMBER] }, ""],
      [{ receipt: NUMBER, to: "SRC3512312399" }, ""],
      [{ receipt: `${NUMBER} SRC3512312399` }, ""],
      [{ receipt: `${NUMBER}-SRC3512312399` }, ""],
      [{ receipt: "SRC35123" }, ""],
      [{ receipt: "SRC*512312345" }, ""],
      [{ receipt: "G-100-26045-123456" }, ""],
      [[NUMBER], ""],
      ["", ""],
    ] as const) {
      const res = await ask(body, query);
      expect(res.status, JSON.stringify(body) + query).toBe(400);
    }
    expect(bump).not.toHaveBeenCalled();
    expect(lastStatus).not.toHaveBeenCalled();
  });
});

describe("the day's count", () => {
  it("is 25 on Free and 200 on Plus, charged to the account before the read", async () => {
    expect([API_PLANS.free.receiptLookupsPerDay, API_PLANS.plus.receiptLookupsPerDay]).toEqual([25, 200]);
    await ask({ receipt: NUMBER });
    expect(bump.mock.calls[0]!.slice(0, 2)).toEqual([expect.stringMatching(/^api_receipt_\d{4}-\d\d-\d\d$/), ACCOUNT]);
    expect(bump.mock.invocationCallOrder[0]!).toBeLessThan(lastStatus.mock.invocationCallOrder[0]!);
    for (const plan of [API_PLANS.free, API_PLANS.plus]) {
      authenticate.mockResolvedValue(key({ plan, keyId: `KEY${plan.id}` }));
      bump.mockResolvedValueOnce(plan.receiptLookupsPerDay);
      expect((await ask({ receipt: NUMBER })).status, plan.id).toBe(200);
      bump.mockResolvedValueOnce(plan.receiptLookupsPerDay + 1);
      expect((await ask({ receipt: NUMBER })).status, plan.id).toBe(429);
    }
  });

  it("refuses in the same words whether or not we hold the number, without looking", async () => {
    bump.mockResolvedValue(26);
    const held = await (await ask({ receipt: NUMBER })).json();
    lastStatus.mockResolvedValue(null);
    const not = await (await ask({ receipt: "LIN3523412345" })).json();
    // The wait and the answer's random id differ between any two calls.
    const same = { retryAfter: 0, requestId: "" };
    expect({ ...held, ...same, error: { ...held.error, ...same } }).toEqual({ ...not, ...same, error: { ...not.error, ...same } });
    expect(held.code).toBe("receipt_daily_limit");
    expect(held.detail).toMatch(/^This account has used its 25 receipt lookups for today on the Free plan\. It resets at .+ Eastern \(midnight UTC\)\.$/);
    const said = await tool({ receipt: NUMBER });
    expect(said).toMatchObject({ isError: true, content: [{ text: held.detail }] });
    expect(lastStatus).not.toHaveBeenCalled();
  });

  it("stops every account together at one ceiling, which an account past its own count never spends", async () => {
    bump.mockImplementation(async (_key: string, who: string) => (who === "all" ? API_RECEIPT_DAILY_CAP : 1));
    expect((await ask({ receipt: NUMBER })).status).toBe(200);
    lastStatus.mockClear();
    bump.mockImplementation(async (_key: string, who: string) => (who === "all" ? API_RECEIPT_DAILY_CAP + 1 : 1));
    const res = await ask({ receipt: NUMBER });
    const body = await res.json();
    expect([res.status, body.code]).toEqual([429, "receipt_api_limit"]);
    expect(body.detail).toMatch(/^The API's receipt lookups for today are used up \(20,000 across every account\)\. It resets at .+ Eastern \(midnight UTC\)\.$/);
    expect(lastStatus).not.toHaveBeenCalled();
    bump.mockReset().mockResolvedValue(9_999);
    await ask({ receipt: NUMBER });
    expect(bump.mock.calls.map((c) => c[1])).toEqual([ACCOUNT]);
  });

  it("looks nothing up when it can't be charged", async () => {
    bump.mockRejectedValue(new Error("down"));
    const res = await ask({ receipt: NUMBER });
    expect(res.status).toBe(503);
    expect(lastStatus).not.toHaveBeenCalled();
  });
});

describe("who may ask", () => {
  it("needs a key at both doors, and says it's free", async () => {
    authenticate.mockResolvedValue({ ok: true, caller: { kind: "anonymous" } });
    const res = await ask({ receipt: NUMBER });
    expect(res.status).toBe(401);
    expect((await res.json()).detail).toMatch(/needs an API key\. Make one free/);
    const refused = await tool({ receipt: NUMBER });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toMatch(/^This needs a free key\./);
    expect(bump).not.toHaveBeenCalled();
    expect(lastStatus).not.toHaveBeenCalled();
  });

  it("gives a sandbox key the made-up samples and never reads or counts, a real number included", async () => {
    authenticate.mockResolvedValue(key({ sandbox: true }));
    const sample = await (await ask({ receipt: EXAMPLE_RECEIPT })).json();
    expect(sample.data).toMatchObject({ checked: true, status: "Case Was Received" });
    expect(sample.meta.source).toContain("not a real record");
    expect((await (await ask({ receipt: EXAMPLE_ONLINE_RECEIPT })).json()).data.checked).toBe(false);
    const other = await ask({ receipt: NUMBER });
    expect(other.status).toBe(404);
    expect((await other.json()).detail).toContain("It never looks up a real number.");
    expect((await tool({ receipt: NUMBER })).isError).toBe(true);
    expect(bump).not.toHaveBeenCalled();
    expect(lastStatus).not.toHaveBeenCalled();
  });
});

describe("the assistants' tool", () => {
  it("is listed, reads only, and answers what the endpoint answers", async () => {
    const { tools } = await tool({}, "tools/list");
    // The list as it's served once the lookup is open, held to the ceiling mcp.test.ts holds without it.
    expect(JSON.stringify(tools).length).toBeLessThan(28_000);
    expect(tools.length).toBeLessThanOrEqual(17);
    const listed = tools.find((t: { name: string }) => t.name === "get_receipt_status");
    expect(listed).toMatchObject({ annotations: { readOnlyHint: true }, inputSchema: { required: ["receipt"] } });
    expect(tools.find((t: { name: string }) => t.name === "get_case").description).toContain("get_receipt_status");
    const got = await tool({ receipt: NUMBER });
    expect(got.structuredContent.data).toEqual((await (await ask({ receipt: NUMBER })).json()).data);
    expect(got.structuredContent.page).toBe("https://permtracker.app/uscis-case-status");
  });
});

describe("the documents, once it's open", () => {
  it("describes the number as the body, never a parameter, and stays a valid document", async () => {
    const doc = openApiDocument() as { paths: Record<string, Record<string, { parameters: unknown[]; requestBody: { content: Record<string, { schema: { required: string[]; additionalProperties: boolean } }> } }>> };
    const op = doc.paths["/uscis/receipt-status"]!.post!;
    expect(op.parameters).toEqual([]);
    expect(op.requestBody.content["application/json"]!.schema).toMatchObject({ required: ["receipt"], additionalProperties: false });
    const config = await createConfig({ rules: { struct: "error", "no-invalid-media-type-examples": "error", "operation-operationId-unique": "error", "no-unused-components": "error" } });
    expect((await lintFromString({ source: JSON.stringify(doc), config })).map((p) => p.message)).toEqual([]);
  });

  it("holds the example to its schema, and lists the endpoint, the tool and the error", () => {
    const e = ENDPOINTS.find((x) => x.id === "getReceiptStatus")!;
    expect(e.response.schema.safeParse(e.response.example).success).toBe(true);
    expect(MCP_TOOLS.map((t) => t.name)).toContain("get_receipt_status");
    expect(API_ERRORS.map((x) => x.code)).toContain("receipt_daily_limit");
  });
});
