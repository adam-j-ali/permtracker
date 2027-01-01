import { beforeEach, describe, expect, it, vi } from "vitest";

import { API_PLANS } from "@convex/lib/apiPlans";

const authenticate = vi.fn();
const takeMinute = vi.fn();
const checkAllowance = vi.fn();
const countCall = vi.fn();
const chargeCalls = vi.fn();
const readQueue = vi.fn();
const readCase = vi.fn();
const findCases = vi.fn();
const readEntity = vi.fn();
const searchEntities = vi.fn();
const readEstimate = vi.fn();
const readBulletin = vi.fn();
const lookupEmployer = vi.fn();
vi.mock("@/lib/connector/open", () => ({ connectorOpen: async () => false }));
vi.mock("../auth", () => ({ authenticate: (...a: unknown[]) => authenticate(...a) }));
vi.mock("../usage", () => ({
  ANONYMOUS_ACCOUNT: "anonymous",
  takeMinute: (...a: unknown[]) => takeMinute(...a),
  checkAllowance: (...a: unknown[]) => checkAllowance(...a),
  countCall: (...a: unknown[]) => countCall(...a),
  chargeCalls: (...a: unknown[]) => chargeCalls(...a),
}));
const countToolCall = vi.fn();
vi.mock("../toolUsage", () => ({ countToolCall: (...a: unknown[]) => countToolCall(...a), documentedPath: () => "other" }));
const readCases = vi.fn();
vi.mock("../reads", () => ({
  readCases: (...a: unknown[]) => readCases(...a),
  caseAsked: (n: string) =>
    n.startsWith("G-") ? { ok: true, ref: { caseNumber: n, program: "perm" } } : { ok: false, status: 400, code: "bad_request", message: "That isn't a case number." },
  readQueue: (...a: unknown[]) => readQueue(...a),
  readCase: (...a: unknown[]) => readCase(...a),
  findCases: (...a: unknown[]) => findCases(...a),
  readBulletin: (...a: unknown[]) => readBulletin(...a),
  readEntity: (...a: unknown[]) => readEntity(...a),
  readEstimate: (...a: unknown[]) => readEstimate(...a),
  searchEntities: (...a: unknown[]) => searchEntities(...a),
  findGroups: vi.fn(async () => ({ ok: true, data: {}, meta: { source: "DOL", asOf: null, url: "https://permtracker.app/perm-countries" } })),
  readGroup: vi.fn(async () => ({ ok: true, data: {}, meta: { source: "DOL", asOf: null, url: "https://permtracker.app/perm-countries/india" } })),
}));
vi.mock("../recordReads", () => ({
  readRecordLists: vi.fn(async () => ({ ok: true, data: { lists: [] }, meta: { source: "PERM Tracker", asOf: null, url: "https://permtracker.app/case-search" } })),
  searchRecordList: vi.fn(async () => ({ ok: true, data: {}, meta: { source: "PERM Tracker", asOf: null, url: "https://permtracker.app/case-search" } })),
}));
vi.mock("../employerLookup", () => ({ lookupEmployer: (...a: unknown[]) => lookupEmployer(...a) }));
const lookupSoc = vi.fn();
vi.mock("../socLookup", () => ({ lookupSoc: (...a: unknown[]) => lookupSoc(...a) }));
const figures = vi.hoisted(() => ({
  readReceiptBlocks: vi.fn(),
  readReceiptBlock: vi.fn(),
  readReceiptMonths: vi.fn(),
  readUscisI140: vi.fn(),
  readUscisI130: vi.fn(),
  readUscisAsylum: vi.fn(),
  readUscisI485: vi.fn(),
  readConsulates: vi.fn(),
  readCourt: vi.fn(),
  readCourts: vi.fn(),
  readJudge: vi.fn(),
  readJudges: vi.fn(),
  readConsulate: vi.fn(),
  readTimelines: vi.fn(),
  readStepTimes: vi.fn(),
  readAccuracy: vi.fn(),
  readUscisProcessingTimes: vi.fn(),
  readUscisRfeRates: vi.fn(),
  readUscisQuarterlyFigures: vi.fn(),
  readH1bLimit: vi.fn(),
  readLcaWages: vi.fn(),
  readUscisFilingCharts: vi.fn(),
  readUscisMonthSoFar: vi.fn(),
  readUscisDecisions: vi.fn(),
  readUscisPremium: vi.fn(),
  readWageLevels: vi.fn(),
  readBorderWaits: vi.fn(),
  readN400Offices: vi.fn(),
  readAirportWaits: vi.fn(),
  readImmigrationPrograms: vi.fn(),
  readNextCodes: vi.fn(),
  readAccountUpdates: vi.fn(),
}));
vi.mock("../figureReads", () =>
  Object.fromEntries(Object.entries(figures).map(([name, f]) => [name, (...a: unknown[]) => f(...a)])),
);
const logMcpError = vi.fn();
const logShapeMiss = vi.fn();
vi.mock("../mcpLog", () => ({
  logMcpError: (...a: unknown[]) => logMcpError(...a),
  logShapeMiss: (...a: unknown[]) => logShapeMiss(...a),
}));

import { OPTIONS, POST } from "@/app/mcp/route";
import { ASSISTANT_TOOLS, currentToolCall, RETIRED_TOOLS, toolParams } from "../mcpTools";
import { ENDPOINTS, MCP_TOOLS, TOOL_ENDPOINTS, toolName } from "../openapi";

const meta = { source: "DOL", asOf: "2026-09-22", url: "https://permtracker.app/perm-processing-times" };

let id = 0;
async function rpc(method: string, params: unknown = {}, headers: Record<string, string> = {}) {
  const res = await POST(
    new Request("https://permtracker.app/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    }),
  );
  const text = await res.text();
  const line = text.split("\n").find((l) => l.startsWith("data: "));
  return { res, body: line ? JSON.parse(line.slice(6)) : text ? JSON.parse(text) : null };
}

beforeEach(() => {
  authenticate.mockReset().mockResolvedValue({ ok: true, caller: { kind: "anonymous" } });
  takeMinute.mockReset().mockReturnValue({ ok: true, remaining: 100, reset: 30 });
  checkAllowance.mockReset().mockResolvedValue({ ok: true, today: 0, month: 0 });
  countCall.mockReset();
  chargeCalls.mockReset().mockResolvedValue({ ok: true, today: 1, month: 1 });
  countToolCall.mockReset();
  readQueue.mockReset().mockResolvedValue({ ok: true, data: { perm: { asOf: "2026-09-22" } }, meta });
  readCase.mockReset();
  readCases.mockReset().mockImplementation(async (refs: { caseNumber: string }[]) => new Map(refs.map((r) => [r.caseNumber, { ok: true, data: {}, meta }])));
  logMcpError.mockReset();
  logShapeMiss.mockReset();
  // Every read starts each test clean and answering: a call count left by another test made one of these
  // order-dependent, which the gate's shuffled run found.
  for (const f of [readEntity, searchEntities, readEstimate, readBulletin, lookupEmployer, lookupSoc, findCases, ...Object.values(figures)]) {
    f.mockReset().mockResolvedValue({ ok: true, data: {}, meta });
  }
});

describe("the MCP server at /mcp", () => {
  it("lists the documented tools, every one read-only", async () => {
    const { body } = await rpc("tools/list");
    const tools = body.result.tools as { name: string; annotations?: { readOnlyHint?: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(MCP_TOOLS.map((t) => t.name).sort());
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
  });

  it("answers a tool call with the source and page first, and counts it to the shared pool", async () => {
    const { body } = await rpc("tools/call", { name: "get_queue", arguments: {} });
    const out = JSON.parse(body.result.content[0].text);
    expect(out).toMatchObject({ source: "DOL", asOf: "2026-09-22", page: meta.url });
    expect(countCall).toHaveBeenCalledWith("anonymous", "mcp");
    expect(countToolCall).toHaveBeenCalledExactlyOnceWith("mcp", "get_queue", false);
    // The same object as typed output, for clients that take it.
    expect(body.result.structuredContent).toEqual(out);
  });

  it("finds a job's SOC code through the same read as /v1/lookup/soc", async () => {
    lookupSoc.mockResolvedValue({ ok: true, data: { query: "data scientist", code: null, titles: [{ title: "Data Scientist" }], codes: [] }, meta });
    const { body } = await rpc("tools/call", { name: "lookup_soc", arguments: { q: "data scientist" } });
    expect(lookupSoc).toHaveBeenCalledExactlyOnceWith("data scientist");
    expect(JSON.parse(body.result.content[0].text)).toMatchObject({ page: meta.url });
  });

  it("finds a case without its number through the same read as /v1/cases", async () => {
    findCases.mockReset().mockResolvedValue({ ok: true, data: { matched: 1, cases: [{ caseNumber: "G-100-26030-000001" }] }, meta });
    const { body } = await rpc("tools/call", { name: "find_cases", arguments: { employer: "Acme Robotics", filed: "2026-01-30" } });
    // What the assistant left out goes to the read as missing, and the read picks PERM.
    expect(findCases).toHaveBeenCalledExactlyOnceWith({ employer: "Acme Robotics", job: null, firm: null, filed: "2026-01-30", from: null, to: null, program: null, state: null, city: null, decidedFrom: null, decidedTo: null, wageMin: null, wageMax: null, sort: null });
    expect(JSON.parse(body.result.content[0].text)).toMatchObject({ page: meta.url, data: { matched: 1 } });

    await rpc("tools/call", { name: "find_cases", arguments: { employer: "Acme", filed: "2026-01-30", program: "pwd", job: "controls" } });
    await rpc("tools/call", { name: "find_cases", arguments: { state: "TX", decidedFrom: "2026-11-02", wageMin: 150000, sort: "wage-desc", program: "h2b" } });
    expect(findCases).toHaveBeenLastCalledWith(expect.objectContaining({ state: "TX", decidedFrom: "2026-11-02", wageMin: "150000", sort: "wage-desc", program: "h2b" }));
    await rpc("tools/call", { name: "find_cases", arguments: { employer: "Acme", filed: "2026-01-30", program: "pwd", job: "controls" } });
    expect(findCases).toHaveBeenLastCalledWith({ employer: "Acme", job: "controls", firm: null, filed: "2026-01-30", from: null, to: null, program: "pwd", state: null, city: null, decidedFrom: null, decidedTo: null, wageMin: null, wageMax: null, sort: null });

    // No employer at all: a job title and a law firm over a range of days is an ask of its own.
    await rpc("tools/call", { name: "find_cases", arguments: { job: "controls engineer", firm: "Smith Immigration", from: "2026-01-05", to: "2026-02-28" } });
    expect(findCases).toHaveBeenLastCalledWith({ employer: null, job: "controls engineer", firm: "Smith Immigration", filed: null, from: "2026-01-05", to: "2026-02-28", program: null, state: null, city: null, decidedFrom: null, decidedTo: null, wageMin: null, wageMax: null, sort: null });
  });

  it("answers the figure tools through the same reads as their /v1 endpoints", async () => {
    await rpc("tools/call", { name: "get_receipt_block", arguments: { block: "IOE09366" } });
    expect(figures.readReceiptBlock).toHaveBeenCalledExactlyOnceWith("IOE09366", null);
    await rpc("tools/call", { name: "get_receipt_blocks", arguments: {} });
    expect(figures.readReceiptBlocks).toHaveBeenCalledExactlyOnceWith(null, null);
    await rpc("tools/call", { name: "get_receipt_months", arguments: { form: "I-765" } });
    expect(figures.readReceiptMonths).toHaveBeenCalledExactlyOnceWith("I-765");
    await rpc("tools/call", { name: "get_timelines", arguments: { office: "SFV" } });
    expect(figures.readTimelines).toHaveBeenCalledExactlyOnceWith({ office: "SFV", consulate: null, basis: null, step: null, time: null, countedBy: null, view: null, center: null });
    await rpc("tools/call", { name: "get_timelines", arguments: { office: "SFV", basis: "family" } });
    expect(figures.readTimelines).toHaveBeenLastCalledWith({ office: "SFV", consulate: null, basis: "family", step: null, time: null, countedBy: null, view: null, center: null });
    await rpc("tools/call", { name: "get_uscis_step_times", arguments: { form: "I-485" } });
    expect(figures.readStepTimes).toHaveBeenCalledExactlyOnceWith({ form: "I-485", office: null });
    await rpc("tools/call", { name: "get_consulate", arguments: { slug: "mumbai" } });
    expect(figures.readConsulate).toHaveBeenCalledExactlyOnceWith("mumbai");
    for (const [tool, read] of [
      ["get_uscis_petitions", figures.readUscisI140],
      ["get_uscis_adjustments", figures.readUscisI485],
      ["list_consulates", figures.readConsulates],
      ["get_accuracy", figures.readAccuracy],
    ] as const) {
      const { body } = await rpc("tools/call", { name: tool, arguments: {} });
      expect(read, tool).toHaveBeenCalledTimes(1);
      expect(JSON.parse(body.result.content[0].text), tool).toMatchObject({ page: meta.url });
    }
  });

  it("tells the assistant when the shared pool is full, and reads nothing", async () => {
    takeMinute.mockReturnValue({ ok: false, remaining: 0, reset: 12 });
    const { body } = await rpc("tools/call", { name: "get_queue", arguments: {} });
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain("12 seconds");
    expect(readQueue).not.toHaveBeenCalled();
  });

  it("holds a key to its own plan and counts the call to it", async () => {
    authenticate.mockResolvedValue({
      ok: true,
      caller: { kind: "key", keyId: "KEY00001", account: "acct_a", plan: API_PLANS.free, accountPlan: "free", paywall: true },
    });
    checkAllowance.mockResolvedValue({ ok: false, which: "month", today: 1, month: 3000, retryAfter: 99 });
    const { body } = await rpc("tools/call", { name: "get_queue", arguments: {} }, { authorization: "Bearer x" });
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain("this month are used");
    expect(takeMinute).toHaveBeenCalledWith("KEY00001", API_PLANS.free.perMinute);
  });

  describe("get_case with several numbers", () => {
    const key = { kind: "key", keyId: "KEY00001", account: "acct_a", plan: API_PLANS.free, accountPlan: "free", paywall: true };
    const found = { ok: true, data: { caseNumber: "G-1" }, meta };
    const missing = { ok: false, status: 404, code: "not_found", message: "No record of G-2 yet." };
    const unread = { ok: false, status: 503, code: "unavailable", message: "Couldn't be read." };
    const ask = (caseNumbers: string) => rpc("tools/call", { name: "get_case", arguments: { caseNumbers } }, { authorization: "Bearer x" });

    it("charges a key for each distinct number, gives back what couldn't be read and says each one's answer", async () => {
      authenticate.mockResolvedValue({ ok: true, caller: key });
      readCases.mockResolvedValue(new Map<string, unknown>([["G-1", found], ["G-2", missing], ["G-3", unread]]));
      const { body } = await ask("G-1, G-2, G-3, G-1, nonsense");
      expect(chargeCalls).toHaveBeenCalledExactlyOnceWith("acct_a", "KEY00001", API_PLANS.free, 3);
      expect(countCall).toHaveBeenCalledExactlyOnceWith("acct_a", "KEY00001", expect.any(Date), -1);
      const data = body.result.structuredContent.data;
      expect(data.counted).toBe(2);
      expect(data.cases.map((c: { error: { code: string } | null }) => c.error?.code ?? null)).toEqual([null, "not_found", "unavailable", null, "bad_request"]);
    });

    it("reads nothing when the plan has fewer calls left than the numbers asked, and gives all back on a failed read", async () => {
      authenticate.mockResolvedValue({ ok: true, caller: key });
      chargeCalls.mockResolvedValueOnce({ ok: false, which: "day", left: 1, retryAfter: 60 });
      expect((await ask("G-1,G-2")).body.result.isError).toBe(true);
      expect(readCases).not.toHaveBeenCalled();
      readCases.mockRejectedValue(new Error("down"));
      expect((await ask("G-1,G-2")).body.result.isError).toBe(true);
      expect(countCall).toHaveBeenCalledExactlyOnceWith("acct_a", "KEY00001", expect.any(Date), -2);
    });

    it("spends one of the shared minute for each number without a key, and refuses more than a batch takes", async () => {
      // A full batch of real-length numbers fits the argument.
      const full = Array.from({ length: 25 }, (_, i) => `G-100-26045-${String(i).padStart(6, "0")}`).join(", ");
      expect((await rpc("tools/call", { name: "get_case", arguments: { caseNumbers: full } })).body.result.isError).toBeUndefined();
      takeMinute.mockClear();
      countCall.mockClear();
      readCases.mockResolvedValue(new Map([["G-1", found], ["G-2", missing]]));
      await rpc("tools/call", { name: "get_case", arguments: { caseNumbers: "G-1 G-2" } });
      expect(takeMinute).toHaveBeenCalledTimes(2);
      expect(countCall).toHaveBeenCalledExactlyOnceWith("anonymous", "mcp", expect.any(Date), 2);
      const over = Array.from({ length: 26 }, (_, i) => `G-${i}`).join(",");
      const { body } = await rpc("tools/call", { name: "get_case", arguments: { caseNumbers: over } });
      expect(body.result.content[0].text).toContain("1 to 25 case numbers");
    });
  });

  it("leaves the quota untouched when 26 case numbers are sent", async () => {
    authenticate.mockResolvedValue({ ok: true, caller: { kind: "key", keyId: "KEY00001", account: "acct_a", plan: API_PLANS.free, accountPlan: "free", paywall: true } });
    const caseNumbers = Array.from({ length: 26 }, (_, i) => `G-100-26045-${String(i).padStart(6, "0")}`).join(",");
    const { body } = await rpc("tools/call", { name: "get_case", arguments: { caseNumbers } }, { authorization: "Bearer x" });
    expect(body.result.content[0].text).toContain("1 to 25 case numbers");
    for (const f of [chargeCalls, countCall, takeMinute, readCases]) expect(f).not.toHaveBeenCalled();
  });

  it("refuses a sandbox key's tool call, reading and counting nothing", async () => {
    authenticate.mockResolvedValue({
      ok: true,
      caller: { kind: "key", keyId: "TEST0001", account: "acct_a", plan: API_PLANS.plus, accountPlan: "free", paywall: false, sandbox: true },
    });
    const { body } = await rpc("tools/call", { name: "get_queue", arguments: {} }, { authorization: "Bearer x" });
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain("Sandbox keys");
    expect(readQueue).not.toHaveBeenCalled();
    expect(takeMinute).not.toHaveBeenCalled();
  });

  it("returns a not-found as an answer, not an error", async () => {
    readCase.mockResolvedValue({ ok: false, status: 404, code: "not_found", message: "No record of this case yet.", url: "u" });
    const { body } = await rpc("tools/call", { name: "get_case", arguments: { caseNumber: "G-100-26045-123456" } });
    expect(body.result.isError).toBeUndefined();
    expect(body.result.content[0].text).toContain("No record");
    // In the same shape as any answer, saying nothing was found, so typed output carries it too.
    expect(body.result.structuredContent).toMatchObject({ page: "u", data: { found: false } });
    expect(countToolCall).toHaveBeenCalledExactlyOnceWith("mcp", "get_case", true);
  });

  it("refuses a call whose arguments hold thousands of elements before validating them", async () => {
    const big = Array.from({ length: 5_000 }, () => 0);
    const { body } = await rpc("tools/call", { name: "get_case", arguments: { caseNumber: "G-100-26045-123456", big } });
    expect(body.result.isError).toBe(true);
    expect(readCase).not.toHaveBeenCalled();
  });

  it("refuses a wrong key outright with 401", async () => {
    authenticate.mockResolvedValue({ ok: false, code: "invalid_key", message: "That isn't a key." });
    const { res } = await rpc("tools/list", {}, { authorization: "Bearer nope" });
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
  });

  it("answers a browser's preflight", () => {
    const res = OPTIONS();
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
  });
});

describe("the tools are the API's read operations", () => {
  type Listed = { name: string; title?: string; description?: string; inputSchema: { properties?: Record<string, { description?: string }>; required?: string[] }; outputSchema?: unknown };

  it("answers every read operation from exactly one tool, with a title and typed output", async () => {
    const { body } = await rpc("tools/list");
    const tools = body.result.tools as Listed[];
    expect(tools.map((t) => t.name)).toEqual(ASSISTANT_TOOLS.map((t) => t.name));
    expect(ASSISTANT_TOOLS.flatMap((t) => Object.keys(t.ops)).sort()).toEqual(TOOL_ENDPOINTS.map((e) => e.id).sort());
    for (const t of tools) {
      expect(t.title, t.name).toBeTruthy();
      expect(t.outputSchema, t.name).toBeTruthy();
    }
  });

  it("keeps the whole list small: an assistant reads it before every conversation", async () => {
    // It had grown to 211 KB over 34 tools. search_records names every record list in its description (about 1 KB).
    // The H-1B six-year limit's three dates of its own added 350 bytes. The receipt lookup, once open, adds 1.2 KB.
    // calculate_date (ten date rules) and the city, industry and country records added about 2 KB (Dec 2026).
    const { body } = await rpc("tools/list");
    expect(JSON.stringify(body.result.tools).length).toBeLessThan(30_000);
    expect(body.result.tools.length).toBeLessThanOrEqual(18);
  });

  it("says what each tool returns: no other tool's name and no order to the model", async () => {
    // Directory review: a description may not steer the model toward or away from another tool, or tell it how to behave.
    const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    const { body } = await rpc("tools/list");
    const tools = body.result.tools as Listed[];
    const names = [...tools.map((t) => t.name), ...Object.keys(RETIRED_TOOLS), "get_receipt_status", "look_up"];
    const texts = (node: unknown): string[] =>
      node && typeof node === "object"
        ? Object.entries(node).flatMap(([k, v]) => (k === "description" && typeof v === "string" ? [v] : texts(v)))
        : [];
    const said: [string, string][] = [
      ["instructions", init.body.result.instructions as string],
      ...tools.flatMap((t) => texts(t).map((d): [string, string] => [t.name, d])),
    ];
    const order = /(^|[.;:!?]\s+)(Use|Call|Always|Never|Cite|Read|Send|Pass|Say|Ask|Quote|Show|Tell|Prefer|Avoid|Check|Give|Leave|Find)\b/;
    const steering = said.filter(([tool, text]) => order.test(text) || names.some((n) => n !== tool && new RegExp(`\\b${n}\\b`).test(text)));
    expect(steering).toEqual([]);
  });

  it("titles every tool, says each safety hint outright and keeps names within the directories' 64 characters", async () => {
    const { body } = await rpc("tools/list");
    for (const t of body.result.tools as { name: string; title?: string; annotations?: Record<string, unknown> }[]) {
      expect(t.name.length, t.name).toBeLessThanOrEqual(64);
      expect(t.title, t.name).toBeTruthy();
      expect(t.annotations, t.name).toMatchObject({ title: t.title, readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    }
  });

  it("takes its operations' own parameters, and marks required what every one of them needs", async () => {
    const { body } = await rpc("tools/list");
    const tools = body.result.tools as Listed[];
    for (const tool of ASSISTANT_TOOLS) {
      const t = tools.find((x) => x.name === tool.name)!;
      const offered = toolParams(tool, Object.keys(tool.ops).map((id) => TOOL_ENDPOINTS.find((e) => e.id === id)!));
      expect(Object.keys(t.inputSchema.properties ?? {}).sort(), tool.name).toEqual(offered.map((p) => p.name).sort());
      expect([...(t.inputSchema.required ?? [])].sort(), tool.name).toEqual(offered.filter((p) => p.required).map((p) => p.name).sort());
      for (const p of offered) expect(t.inputSchema.properties?.[p.name]?.description, `${tool.name} ${p.name}`).toBeTruthy();
      // Its words name parameters it has, and its example picks an operation it answers.
      for (const w of Object.keys({ ...tool.words, ...tool.example })) expect(offered.map((p) => p.name), `${tool.name} ${w}`).toContain(w);
      if (tool.pick) expect(Object.keys(tool.ops), tool.name).toContain(tool.pick(tool.example));
    }
    // A live DOL lookup needs a scope a tool call can't hold, so the tool doesn't offer it.
    expect(Object.keys(tools.find((t) => t.name === "get_case")!.inputSchema.properties ?? {})).toEqual(["caseNumber", "caseNumbers"]);
    expect(tools.find((t) => t.name === "get_wages")!.inputSchema.required!.sort()).toEqual(["soc", "source"]);
  });

  it("says what a call left out when only the figures it picked need it", async () => {
    const { body } = await rpc("tools/call", { name: "get_wages", arguments: { source: "levels", soc: "15-1252" } });
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain("state");
    expect(figures.readWageLevels).not.toHaveBeenCalled();
  });

  it("reads what each shared tool's arguments pick", async () => {
    for (const [name, args, read, asked] of [
      ["search_perm_records", { kind: "law_firm", q: "fragomen" }, searchEntities, ["attorney", "fragomen", 10]],
      ["get_perm_record", { kind: "occupation", slug: "software-developers" }, readEntity, ["occupation", "software-developers"]],
      ["get_wages", { source: "levels", soc: "15-1252", state: "TX" }, figures.readWageLevels, [{ soc: "15-1252", state: "TX", area: null }]],
      ["get_wages", { source: "lca", soc: "15-1252" }, figures.readLcaWages, [{ soc: "15-1252", state: null, fiscalYear: null, employer: null }]],
      ["get_receipt_sample", { by: "month" }, figures.readReceiptMonths, [null]],
      ["get_receipt_sample", {}, figures.readReceiptBlocks, [null, null]],
      ["get_receipt_sample", { block: "EAC359021" }, figures.readReceiptBlock, ["EAC359021", null]],
      ["get_uscis_figures", { about: "step_times", form: "I-485", office: "NBC" }, figures.readStepTimes, [{ form: "I-485", office: "NBC" }]],
      ["get_uscis_figures", { about: "i130" }, figures.readUscisI130, []],
      ["get_uscis_figures", { about: "asylum" }, figures.readUscisAsylum, []],
      ["get_uscis_figures", { about: "month_so_far", form: "I-485" }, figures.readUscisMonthSoFar, ["I-485"]],
      ["get_timelines", { step: "i485-ap", time: "2026-10", countedBy: "started" }, figures.readTimelines, [{ office: null, consulate: null, basis: null, step: "i485-ap", time: "2026-10", countedBy: "started", view: null, center: null }]],
      ["get_uscis_figures", { about: "decisions", form: "I-485", time: "2026-11" }, figures.readUscisDecisions, ["I-485", "2026-11"]],
      ["get_uscis_figures", { about: "premium", form: "I-140" }, figures.readUscisPremium, ["I-140"]],
      ["get_uscis_figures", { about: "filing_charts" }, figures.readUscisFilingCharts, []],
      ["get_consulates", {}, figures.readConsulates, []],
      ["get_consulates", { slug: "mumbai" }, figures.readConsulate, ["mumbai"]],
      ["get_courts", { kind: "judge", court: "miami-florida" }, figures.readJudges, ["miami-florida"]],
      ["get_courts", { kind: "court", slug: "miami-florida" }, figures.readCourt, ["miami-florida"]],
      ["look_up", { what: "employer", q: "Google" }, lookupEmployer, ["Google"]],
      ["look_up", { what: "soc_code", q: "data scientist" }, lookupSoc, ["data scientist"]],
    ] as const) {
      const { body } = await rpc("tools/call", { name, arguments: args });
      expect(body.result?.isError, `${name} ${JSON.stringify(args)}: ${JSON.stringify(body.error ?? "")}`).toBeUndefined();
      expect(read, name).toHaveBeenLastCalledWith(...asked);
    }
  });

  it("has a runner for every read operation: each still answers under its own older name", async () => {
    readCase.mockResolvedValue({ ok: true, data: {}, meta });
    findCases.mockReset().mockResolvedValue({ ok: true, data: {}, meta });
    lookupSoc.mockReset().mockResolvedValue({ ok: true, data: {}, meta });
    for (const e of TOOL_ENDPOINTS) {
      const args = Object.fromEntries((e.params ?? []).filter((p) => p.required && !p.apiOnly).map((p) => [p.name, p.example]));
      // Its dates are optional one by one: each calculation asks for its own.
      if (e.id === "calculateDate") args.values = "determined=2026-03-10";
      if (e.id === "calculateDate") args.calculation = "pwd_validity";
      const { body } = await rpc("tools/call", { name: toolName(e.id), arguments: args });
      expect(body.result?.isError, `${e.id}: ${JSON.stringify(body.error ?? body.result?.content)}`).toBeUndefined();
    }
  });

  it("reads the right kind for each search and get tool", async () => {
    await rpc("tools/call", { name: "search_law_firms", arguments: { q: "fragomen" } });
    expect(searchEntities).toHaveBeenLastCalledWith("attorney", "fragomen", 10);
    await rpc("tools/call", { name: "search_occupations", arguments: { q: "software", limit: 3 } });
    expect(searchEntities).toHaveBeenLastCalledWith("occupation", "software", 3);
    await rpc("tools/call", { name: "get_employer", arguments: { slug: "google-llc" } });
    expect(readEntity).toHaveBeenLastCalledWith("employer", "google-llc");
    await rpc("tools/call", { name: "get_occupation", arguments: { slug: "software-developers" } });
    expect(readEntity).toHaveBeenLastCalledWith("occupation", "software-developers");
    await rpc("tools/call", { name: "lookup_employer", arguments: { name: "Google" } });
    expect(lookupEmployer).toHaveBeenLastCalledWith("Google");
    await rpc("tools/call", { name: "estimate_decision", arguments: { case: "G-100-26045-123456" } });
    expect(readEstimate).toHaveBeenLastCalledWith({ caseNumber: "G-100-26045-123456", filed: null });
  });

  it("offers no tool for an operation that changes something or needs a scope", () => {
    const tools = new Set(MCP_TOOLS.map((t) => t.name));
    const answered = new Set(ASSISTANT_TOOLS.flatMap((t) => Object.keys(t.ops)));
    // getCases and getReceiptStatus are reads that send what they ask for in a body.
    for (const e of ENDPOINTS.filter((x) => (x.method || x.scope) && !["getCases", "getReceiptStatus"].includes(x.id))) {
      expect(tools.has(toolName(e.id)), e.id).toBe(false);
      expect(answered.has(e.id), e.id).toBe(false);
    }
  });
});

describe("a call under a name a tool used to have is still answered", () => {
  it("answers each old name as the tool it is now, with its arguments renamed", async () => {
    readCase.mockResolvedValue({ ok: true, data: {}, meta });
    await rpc("tools/call", { name: "lookup_case", arguments: { case_number: "G-100-26045-123456" } });
    expect(readCase).toHaveBeenLastCalledWith("G-100-26045-123456");
    await rpc("tools/call", { name: "queue_status", arguments: {} });
    expect(readQueue).toHaveBeenCalled();
    await rpc("tools/call", { name: "visa_bulletin", arguments: { month: "2026-10" } });
    expect(readBulletin).toHaveBeenLastCalledWith("2026-10");
    await rpc("tools/call", { name: "search_sponsors", arguments: { kind: "law firm", name: "Fragomen" } });
    expect(searchEntities).toHaveBeenLastCalledWith("attorney", "Fragomen", 10);
    await rpc("tools/call", { name: "employer_profile", arguments: { kind: "occupation", slug: "software-developers" } });
    expect(readEntity).toHaveBeenLastCalledWith("occupation", "software-developers");
    await rpc("tools/call", { name: "employer_profile", arguments: { kind: "employer", slug: "google-llc" } });
    expect(readEntity).toHaveBeenLastCalledWith("employer", "google-llc");
    lookupSoc.mockResolvedValue({ ok: true, data: {}, meta });
    await rpc("tools/call", { name: "find_soc_code", arguments: { query: "data scientist" } });
    expect(lookupSoc).toHaveBeenLastCalledWith("data scientist");
    findCases.mockReset().mockResolvedValue({ ok: true, data: {}, meta });
    await rpc("tools/call", { name: "find_case", arguments: { employer: "Acme" } });
    expect(findCases).toHaveBeenCalledTimes(1);
    await rpc("tools/call", { name: "estimate_decision", arguments: { case_number: "G-100-26045-123456" } });
    expect(readEstimate).toHaveBeenLastCalledWith({ caseNumber: "G-100-26045-123456", filed: null });
  });

  it("maps every retired name to a current tool that takes the call, and leaves a current name alone", () => {
    const names = MCP_TOOLS.map((t) => t.name);
    for (const [old, now] of Object.entries(RETIRED_TOOLS)) {
      expect(currentToolCall(old, { kind: "employer" })?.name, old).toBe(now);
      expect(names, old).toContain(now);
    }
    for (const name of names) expect(currentToolCall(name, { q: "x" }), name).toBeNull();
  });

  it("still knows every name a tool ever had, in the list the docs print and in the mapping", () => {
    // The eight tools version 1.0 registered and the 34 of version 1.11, written out: a name leaving either place
    // breaks whoever learned it.
    const shipped = [
      ..."lookup_case find_case estimate_decision queue_status visa_bulletin search_sponsors employer_profile find_soc_code".split(" "),
      ..."get_case find_cases get_queue get_visa_bulletin get_uscis_filing_charts search_employers get_employer search_law_firms get_law_firm".split(" "),
      ..."search_occupations get_occupation get_lca_wages get_wage_levels get_receipt_blocks get_receipt_block get_uscis_step_times".split(" "),
      ..."get_uscis_processing_times get_receipt_months get_uscis_petitions get_uscis_adjustments get_uscis_premium get_uscis_rfe_rates".split(" "),
      ..."list_consulates get_consulate list_courts get_court list_judges get_judge get_timelines get_accuracy lookup_employer lookup_soc lookup_answer".split(" "),
      // An endpoint added since answers under its own name too, though no list ever printed it.
      "get_uscis_month_so_far",
      "get_uscis_decisions",
      "get_uscis_relatives",
      "get_uscis_asylum",
      "get_uscis_quarterly_figures",
      "get_border_waits",
      "get_airport_waits",
      "get_immigration_programs",
      "get_account_next_codes",
      "get_account_updates",
      "get_citizenship_waits",
      "get_six_year_limit",
      "list_record_lists",
      "search_groups",
      "get_group",
      "get_cases",
      "lookup_uscis_form",
    ];
    const current = new Set(MCP_TOOLS.map((t) => t.name));
    expect(Object.keys(RETIRED_TOOLS).sort()).toEqual(shipped.filter((n) => !current.has(n)).sort());
  });

  it("lists only the current names", async () => {
    const { body } = await rpc("tools/list");
    const names = (body.result.tools as { name: string }[]).map((t) => t.name);
    for (const old of Object.keys(RETIRED_TOOLS)) expect(names, old).not.toContain(old);
  });

  it("leaves every other message as it was sent", async () => {
    const { body } = await rpc("tools/call", { name: "no_such_tool", arguments: {} });
    expect(JSON.stringify(body)).toMatch(/no_such_tool|not found|Unknown/i);
  });
});

describe("each tool says what its answer looks like", () => {
  it("advertises the envelope, and names each answer's shape in the OpenAPI document", async () => {
    const { body } = await rpc("tools/list");
    const tools = body.result.tools as { name: string; outputSchema: { type: string; properties: Record<string, { description: string }> } }[];
    for (const tool of ASSISTANT_TOOLS) {
      const out = tools.find((t) => t.name === tool.name)!.outputSchema;
      expect(out.type, tool.name).toBe("object");
      expect(Object.keys(out.properties).sort(), tool.name).toEqual(["asOf", "data", "page", "source"]);
      for (const id of Object.keys(tool.ops)) {
        expect(out.properties.data!.description, id).toContain(TOOL_ENDPOINTS.find((e) => e.id === id)!.response.schemaName);
      }
    }
  });

  it("never refuses a real answer for its shape, and says so in the log when one misses", async () => {
    // Arrange: an answer that doesn't fit the published shape (a number where the case number belongs).
    readCase.mockResolvedValue({ ok: true, data: { caseNumber: 5, somethingNew: true }, meta });
    // Act
    const { body } = await rpc("tools/call", { name: "get_case", arguments: { caseNumber: "G-100-26045-123456" } });
    // Assert: the assistant still gets the answer, and we hear that the shape drifted, with where.
    expect(body.result?.isError, JSON.stringify(body.error ?? "")).toBeUndefined();
    expect(body.result.structuredContent.data).toEqual({ caseNumber: 5, somethingNew: true });
    expect(logShapeMiss).toHaveBeenCalledTimes(1);
    expect(logShapeMiss.mock.calls[0]![0]).toBe("get_case");
    expect(String(logShapeMiss.mock.calls[0]![1])).toContain("caseNumber");
  });

  it("logs nothing when the answer fits", async () => {
    const example = TOOL_ENDPOINTS.find((e) => e.id === "getQueue")!.response.example;
    readQueue.mockResolvedValue({ ok: true, data: example, meta });
    await rpc("tools/call", { name: "get_queue", arguments: {} });
    expect(logShapeMiss).not.toHaveBeenCalled();
  });
});
