import { generateText, stepCountIs } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The chat answers from the same public records as the /v1 API and the MCP server, through the same reads, and a
 * conversation with a fake model shows each step: the model asks for a record, the tool reads it, and the next step
 * sees the source, the date and the page to cite. No model quota is spent.
 */

vi.mock("server-only", () => ({}));
vi.mock("convex/nextjs", () => ({ fetchQuery: vi.fn(), fetchAction: vi.fn(), fetchMutation: vi.fn() }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));
const readCase = vi.fn();
const readEstimate = vi.fn();
const readQueue = vi.fn();
const readBulletin = vi.fn();
const readEntity = vi.fn();
const searchEntities = vi.fn();
const findCases = vi.fn();
vi.mock("@/lib/api/reads", () => ({ readCase, readEstimate, readQueue, readBulletin, readEntity, searchEntities, findCases }));
const lookupSoc = vi.fn();
vi.mock("@/lib/api/socLookup", () => ({ lookupSoc }));
const figures = {
  readReceiptBlocks: vi.fn(),
  readReceiptBlock: vi.fn(),
  readReceiptMonths: vi.fn(),
  readUscisI130: vi.fn(),
  readUscisAsylum: vi.fn(),
  readUscisI140: vi.fn(),
  readUscisI485: vi.fn(),
  readUscisMonthSoFar: vi.fn(),
  readUscisDecisions: vi.fn(),
  readConsulates: vi.fn(),
  readConsulate: vi.fn(),
  readTimelines: vi.fn(),
  readStepTimes: vi.fn(),
  readAirportWaits: vi.fn(),
  readImmigrationPrograms: vi.fn(),
  readNextCodes: vi.fn(),
  readAccountUpdates: vi.fn(),
  readAccuracy: vi.fn(),
  readUscisRfeRates: vi.fn(),
  readUscisQuarterlyFigures: vi.fn(),
  readH1bLimit: vi.fn(),
  readLcaWages: vi.fn(),
};
vi.mock("@/lib/api/figureReads", () => figures);

const { createTools, publicRecord, PUBLIC_RECORD_TOOLS } = await import("../create-tools");
const { CHAT_TOOL_NAMES } = await import("@convex/lib/chatTools");
const { TOOL_ENDPOINTS, toolName } = await import("@/lib/api/openapi");
const { chatRecordWords } = await import("@/lib/api/readWords");
const { getToolPermission } = await import("@/lib/ai/tool-permissions");

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};
const call = (toolName: string, input: object) => ({
  content: [{ type: "tool-call" as const, toolCallId: "call-1", toolName, input: JSON.stringify(input) }],
  finishReason: { unified: "tool-calls" as const, raw: "tool_calls" },
  usage,
  warnings: [],
});
const say = (text: string) => ({
  content: [{ type: "text" as const, text }],
  finishReason: { unified: "stop" as const, raw: "stop" },
  usage,
  warnings: [],
});

describe("what the chat is told about account updates", () => {
  it("says an update is no sign of an approval and gives no day for theirs", async () => {
    const { SYSTEM_PROMPT } = await import("@/lib/ai/system-prompt");
    expect(chatRecordWords.accountUpdates).toContain("gives no day for anyone's next update or decision");
    expect(chatRecordWords.accountUpdates).toContain("doesn't mean an approval is near");
    expect(SYSTEM_PROMPT).toContain("never say an update means an approval is near");
  });
});

describe("the names a tool's count is filed under", () => {
  it("are the chat's own tools, every one", () => {
    // A case page and words that ask for everything bring every tool there is.
    const page = { path: "/cases/x", pageType: "case-detail", timestamp: 1 } as never;
    const said = "all my cases, notifications, settings, templates, calendar, refresh, documents, my road, by number, follow, export, remind, invite, undo, bulletin, spouse, recruitment, suggested";
    // Each side has a tool of its own: the waiting side's home, the managing side's cases from DOL numbers.
    const names = (["waiting", "managing"] as const).flatMap((side) => Object.keys(createTools("token", null, undefined, "confirm", page, side, said)));
    expect([...CHAT_TOOL_NAMES].sort()).toEqual([...new Set(names)].sort());
  });
});

describe("the chat's public-record tools", () => {
  beforeEach(() => {
    for (const f of [readCase, readEstimate, readQueue, readBulletin, readEntity, searchEntities, findCases, lookupSoc, ...Object.values(figures)]) f.mockReset();
  });

  it("covers every MCP tool, read-only, under the chat's own name", () => {
    // lookup_answer needs no tool here: the route reads the same list of questions before every reply (siteAnswer).
    // The record lists, the date calculations, the grouped PERM records and many cases at once are the API's and /mcp's
    // alone: the chat answers from the tools it has, one case at a time. The form finder asks one question at a time,
    // which is its page's work (/tools/which-uscis-form).
    const elsewhere = ["lookup_answer", "list_record_lists", "search_records", "calculate_date", "search_groups", "get_group", "get_cases", "lookup_uscis_form"];
    expect([...Object.keys(PUBLIC_RECORD_TOOLS), ...elsewhere].sort()).toEqual(TOOL_ENDPOINTS.map((e) => toolName(e.id)).sort());
    const tools = createTools("token");
    for (const name of Object.values(PUBLIC_RECORD_TOOLS)) {
      expect(tools[name], name).toBeDefined();
      expect(getToolPermission(name), name).toBe("autonomous");
      // One description, from the words /mcp uses (src/lib/api/readWords.ts), never typed again here.
      expect(tools[name]?.description, name).toBe(chatRecordWords[name]);
    }
  });

  it("runs a conversation: the model asks for a case, reads DOL's record, and answers citing it", async () => {
    readCase.mockResolvedValue({
      ok: true,
      data: { caseNumber: "G-100-26045-123456", status: "ANALYST REVIEW", isFinal: false },
      meta: { source: "U.S. Department of Labor, FLAG case status", asOf: "2026-10-31", url: "https://permtracker.app/perm-case-status?case=G-100-26045-123456" },
    });
    const model = new MockLanguageModelV4({
      doGenerate: [call("lookupDolCase", { caseNumber: "G-100-26045-123456" }), say("DOL's record shows it in analyst review as of October 31, 2026.")],
    });
    const result = await generateText({ model, tools: createTools("token"), prompt: "Where is G-100-26045-123456?", stopWhen: stepCountIs(4) });
    expect(readCase).toHaveBeenCalledWith("G-100-26045-123456");
    expect(result.text).toBe("DOL's record shows it in analyst review as of October 31, 2026.");
    // The second step saw the record with its source, date and page.
    const second = JSON.stringify(model.doGenerateCalls[1]!.prompt);
    expect(second).toContain("U.S. Department of Labor, FLAG case status");
    expect(second).toContain("2026-10-31");
    expect(second).toContain("perm-case-status?case=G-100-26045-123456");
  });

  it("finds a case for someone with no number: the model asks by employer and day, and the next step sees the cases", async () => {
    findCases.mockResolvedValue({
      ok: true,
      data: { filed: "2026-01-30", matched: 1, cases: [{ caseNumber: "G-100-26030-000123", status: "ANALYST REVIEW", jobTitle: "Controls Engineer" }] },
      meta: { source: "U.S. Department of Labor, FLAG case status", asOf: "2026-11-09", url: "https://permtracker.app/perm-queue/2026-01/30" },
    });
    const model = new MockLanguageModelV4({
      doGenerate: [call("findDolCase", { employer: "Acme Robotics", filed: "2026-01-30" }), say("Acme Robotics filed one PERM case that day: G-100-26030-000123.")],
    });
    const result = await generateText({ model, tools: createTools("token"), prompt: "I don't have my case number. Acme Robotics filed it on January 30.", stopWhen: stepCountIs(4) });
    // What the model left out goes to the read as missing: every part of the ask is optional.
    expect(findCases).toHaveBeenCalledExactlyOnceWith({ employer: "Acme Robotics", job: null, firm: null, filed: "2026-01-30", from: null, to: null, program: null, state: null, city: null, decidedFrom: null, decidedTo: null, wageMin: null, wageMax: null, sort: null });
    expect(result.text).toContain("G-100-26030-000123");
    const second = JSON.stringify(model.doGenerateCalls[1]!.prompt);
    expect(second).toContain("G-100-26030-000123");
    expect(second).toContain("perm-queue/2026-01/30");
  });

  it("passes a refusal on in words, with the page, instead of a record", async () => {
    readEstimate.mockResolvedValue({ ok: false, status: 404, code: "not_found", message: "No record of this case yet, so no estimate.", url: "https://permtracker.app/perm-case-status?case=G-100-26300-000001" });
    const model = new MockLanguageModelV4({ doGenerate: [call("estimateDecision", { caseNumber: "G-100-26300-000001" }), say("Not found yet.")] });
    await generateText({ model, tools: createTools("token"), prompt: "When will it be decided?", stopWhen: stepCountIs(4) });
    expect(readEstimate).toHaveBeenCalledWith({ caseNumber: "G-100-26300-000001", filed: null });
    const second = JSON.stringify(model.doGenerateCalls[1]!.prompt);
    expect(second).toContain("No record of this case yet");
    expect(second).toContain("Tell the person what was not found");
  });

  it("a name that fits several places comes back as a choice to put to the person, not an error", async () => {
    const r = await publicRecord(async () => ({ ok: false, status: 404, code: "not_found", message: "More than one place fits.", choices: ["Portland, Maine", "Portland, Oregon"] }));
    expect(r).not.toHaveProperty("error");
    expect(r).toMatchObject({ choices: ["Portland, Maine", "Portland, Oregon"], suggestion: expect.stringMatching(/ask/i) });
  });

  it("says a failed read plainly and never invents a record", async () => {
    readQueue.mockRejectedValue(new Error("SQLITE_BUSY"));
    const model = new MockLanguageModelV4({ doGenerate: [call("dolQueue", {}), say("The records couldn't be read just now.")] });
    await generateText({ model, tools: createTools("token"), prompt: "Processing times?", stopWhen: stepCountIs(4) });
    expect(JSON.stringify(model.doGenerateCalls[1]!.prompt)).toContain("couldn't be read just now");
  });

  it("reads a receipt block's figures, never asking for a whole receipt", async () => {
    figures.readReceiptBlock.mockResolvedValue({ ok: true, data: { block: "IOE09366", forms: [] }, meta: { source: "PERM Tracker's sample", asOf: "2026-11-25", url: "https://permtracker.app/uscis-receipt-blocks/IOE09366" } });
    const model = new MockLanguageModelV4({ doGenerate: [call("receiptSample", { block: "IOE09366" }), say("Done.")] });
    await generateText({ model, tools: createTools("token"), prompt: "How is IOE09366 moving?", stopWhen: stepCountIs(4) });
    expect(figures.readReceiptBlock).toHaveBeenCalledWith("IOE09366", undefined);
    expect(JSON.stringify(model.doGenerateCalls[1]!.prompt)).toContain("uscis-receipt-blocks/IOE09366");
  });

  it("maps the sponsor kinds to the API's", async () => {
    searchEntities.mockResolvedValue({ ok: true, data: [], meta: { source: "DOL", asOf: null, url: "https://permtracker.app/perm-attorneys" } });
    const model = new MockLanguageModelV4({ doGenerate: [call("searchSponsors", { kind: "law firm", name: "Fragomen" }), say("Done.")] });
    await generateText({ model, tools: createTools("token"), prompt: "Find Fragomen", stopWhen: stepCountIs(4) });
    expect(searchEntities).toHaveBeenCalledWith("attorney", "Fragomen", 10);
  });
});

describe("the knowledge search carries our own guides", () => {
  it("beside what the regulation search found, and on their own when it didn't answer", async () => {
    const { withGuides } = await import("../create-tools");
    const found = withGuides({ context: "656.40", sources: [{ title: "PWD", source: "20 CFR" }] }, "travel while my I-485 is pending") as Record<string, unknown[]>;
    expect(found.sources).toHaveLength(1);
    expect(found.guides!.length).toBeGreaterThan(0);
    const alone = withGuides({ error: "The knowledge base didn't answer just now.", suggestion: "" }, "travel while my I-485 is pending") as Record<string, unknown>;
    expect(alone).not.toHaveProperty("error");
    expect(alone.guides).toEqual(found.guides);
  });

  it("a question our guides say nothing about keeps the search's own answer", async () => {
    const { withGuides } = await import("../create-tools");
    const limited = { error: "Wait a minute.", reason: "rate_limited" };
    expect(withGuides(limited, "???")).toBe(limited);
  });
});
