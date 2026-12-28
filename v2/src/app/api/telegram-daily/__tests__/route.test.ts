import { beforeEach, describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({
  getChangeDay: vi.fn(),
  getProcessingTimes: vi.fn(),
  getPermLine: vi.fn(),
  getDayDecisions: vi.fn(),
  getWholeDecisionDay: vi.fn(),
  getLcaDayReading: vi.fn(),
  getNewestBulletin: vi.fn(),
  listPolicyNotices: vi.fn(),
  getBlockReceivedSpans: vi.fn(),
  getNvcReadings: vi.fn(),
  getSchedulingMoves: vi.fn(),
}));
vi.mock("@/lib/db/changes", () => ({ getChangeDay: reads.getChangeDay }));
vi.mock("@/lib/db/processingTimes", () => ({ getProcessingTimes: reads.getProcessingTimes }));
vi.mock("@/lib/db/permLine", () => ({ getPermLine: reads.getPermLine }));
vi.mock("@/lib/db/uscisDecisions", () => ({ getDayDecisions: reads.getDayDecisions, getWholeDecisionDay: reads.getWholeDecisionDay }));
vi.mock("@/lib/db/bulletin", () => ({ getNewestBulletin: reads.getNewestBulletin }));
vi.mock("@/lib/db/nvcTimes", () => ({ getNvcReadings: reads.getNvcReadings }));
vi.mock("@/lib/db/consularPosts", () => ({ getSchedulingMoves: reads.getSchedulingMoves }));
vi.mock("@/lib/db/policyNotices", () => ({ listPolicyNotices: reads.listPolicyNotices }));
vi.mock("@/lib/db/uscisSample", () => ({ getBlockReceivedSpans: reads.getBlockReceivedSpans }));
vi.mock("@/lib/db/lcaBoard", () => ({ getLcaDayReading: reads.getLcaDayReading }));

const { POST } = await import("../route");

const SECRET = "test-secret-value";
const call = (secret: string | null = SECRET) =>
  POST(new Request("http://localhost/api/telegram-daily", { method: "POST", headers: secret === null ? {} : { "x-revalidate-secret": secret } }));

beforeEach(() => {
  vi.stubEnv("REVALIDATE_SECRET", SECRET);
  reads.getChangeDay.mockResolvedValue({ changes: [], byProgram: { perm: 0, pwd: 0, lca: 0, seasonal: 0 } });
  reads.getProcessingTimes.mockResolvedValue(null);
  reads.getPermLine.mockResolvedValue(null);
  reads.getDayDecisions.mockResolvedValue([
    { receipt: "IOE0000000001", grp: "approved", status: "Case Was Approved", form: "I-485" },
  ]);
  reads.getWholeDecisionDay.mockResolvedValue("2020-01-02");
  reads.getLcaDayReading.mockImplementation(async (d: string) => ({ day: d, certified: 0, denied: 0, withdrawn: 0, read: true }));
  reads.getNewestBulletin.mockResolvedValue({ month: "2026-12", finalAction: {} });
  reads.listPolicyNotices.mockResolvedValue([]);
  reads.getBlockReceivedSpans.mockResolvedValue({});
  reads.getNvcReadings.mockResolvedValue([]);
  reads.getSchedulingMoves.mockResolvedValue(null);
});

describe("POST /api/telegram-daily", () => {
  it("refuses no secret, a wrong one, and a server without one", async () => {
    expect((await call(null)).status).toBe(403);
    expect((await call("wrong")).status).toBe(403);
    vi.stubEnv("REVALIDATE_SECRET", "");
    expect((await call()).status).toBe(403);
  });

  it("answers the day and its worded parts, never a whole receipt number", async () => {
    // Act
    const res = await call();
    const body = (await res.json()) as { day: string; parts: { part: string; text: string; empty?: boolean }[] };
    // Assert: every part it read, in the road's order; the programs with nothing yet marked empty, so /today says so
    expect(res.status).toBe(200);
    expect(body.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.parts.map((p) => p.part)).toEqual(["pwd", "perm", "lca", "seasonal", "uscis", "bulletin", "policy", "employers"]);
    expect(body.parts.filter((p) => p.empty).map((p) => p.part)).toEqual(["pwd", "perm", "lca", "seasonal", "policy", "employers"]);
    expect(JSON.stringify(body)).not.toMatch(/IOE\d{10}/);
  });

  it("counts LCAs by the LCA board's rule: this morning's batch is today's (Dec 8 2026)", async () => {
    reads.getLcaDayReading.mockImplementation(async (d: string) => ({ day: d, certified: 1801, denied: 7, withdrawn: 17, read: true }));
    const body = (await (await call()).json()) as { parts: { part: string; text: string }[] };
    const lca = body.parts.find((p) => p.part === "lca")!;
    expect(lca.text).toMatch(/1,825 applications decided today: 1,801 certified, 7 denied, 17 withdrawn/);
    expect(lca.text).not.toMatch(/once a day/);
  });

  it("names the last working day for LCAs before the morning pass has read today", async () => {
    // Today: nothing yet, and the morning pass hasn't run. The working day before: 9.
    let asked = 0;
    reads.getLcaDayReading.mockImplementation(async (d: string) => {
      asked += 1;
      return asked === 1 ? { day: d, certified: 0, denied: 0, withdrawn: 0, read: false } : { day: d, certified: 9, denied: 0, withdrawn: 0, read: true };
    });
    const body = (await (await call()).json()) as { parts: { part: string; text: string }[] };
    const lca = body.parts.find((p) => p.part === "lca")!;
    expect(lca.text).toMatch(/[A-Z][a-z]+day, [A-Z][a-z]+ \d+: 9 applications decided: all certified/);
    expect(lca.text).toMatch(/Today's come tomorrow/);
  });

  it("names Christmas Eve's LCAs on Christmas, a day DOL's other work was closed by order", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-25T15:00:00Z"), toFake: ["Date"] });
    try {
      reads.getLcaDayReading.mockImplementation(async (d: string) =>
        d === "2026-12-25" ? { day: d, certified: 0, denied: 0, withdrawn: 0, read: false } : { day: d, certified: 9, denied: 0, withdrawn: 0, read: true },
      );
      const body = (await (await call()).json()) as { parts: { part: string; text: string }[] };
      expect(body.parts.find((p) => p.part === "lca")!.text).toContain("Thursday, December 24");
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives H-2 its newest whole day, and USCIS its newest fully counted day, when today's aren't read yet", async () => {
    // A morning's H-2 moves are the working day before's decisions: the DOL day before. A USCIS day is whole
    // once its cases have been checked again.
    const h2Move = { program: "seasonal", caseNumber: "H-300-00000-000000", fromStatus: "IN PROCESS", toStatus: "DENIED", filingDate: null };
    let calls = 0;
    reads.getChangeDay.mockImplementation(async () => {
      calls += 1;
      return calls === 1
        ? { changes: [], byProgram: { perm: 0, pwd: 0, lca: 0, seasonal: 0 } }
        : { changes: [h2Move], byProgram: { perm: 0, pwd: 0, lca: 0, seasonal: 1 } };
    });
    reads.getDayDecisions.mockImplementation(async (d: string) =>
      d === "2020-01-02" ? [{ receipt: "IOE0000000001", grp: "approved", status: "Case Was Approved", form: "I-485" }] : [],
    );
    const body = (await (await call()).json()) as { parts: { part: string; text: string; empty?: boolean }[] };
    const byPart = Object.fromEntries(body.parts.map((p) => [p.part, p]));
    expect(byPart.seasonal!.text).toMatch(/[A-Z][a-z]+day, [A-Z][a-z]+ \d+: 1 application decided: 1 denied/);
    expect(byPart.seasonal!.text).toMatch(/Today's come tomorrow/);
    expect(byPart.uscis!.text).toMatch(/1 decision dated Thursday, January 2: 1 approved/);
    expect(byPart.uscis!.text).toMatch(/Later days are still filling in/);
  });

  it("answers what it could read when one reading fails, and names the part it couldn't", async () => {
    reads.getDayDecisions.mockRejectedValue(new Error("db down"));
    const body = (await (await call()).json()) as { parts: { part: string }[]; unread: string[] };
    expect(body.parts.map((p) => p.part)).toEqual(["pwd", "perm", "lca", "seasonal", "bulletin", "policy", "employers"]);
    expect(body.unread).toEqual(["uscis"]);
  });

  it("names nothing unread when every reading answered, an empty bulletin archive included", async () => {
    reads.getNewestBulletin.mockResolvedValue(null);
    const body = (await (await call()).json()) as { parts: { part: string }[]; unread: string[] };
    expect(body.parts.map((p) => p.part)).toEqual(["pwd", "perm", "lca", "seasonal", "uscis", "policy", "employers"]);
    expect(body.unread).toEqual([]);
  });

  it("names every program when the change feed failed, a program the feed capped, and a failed bulletin", async () => {
    reads.getChangeDay.mockRejectedValue(new Error("db down"));
    reads.getNewestBulletin.mockRejectedValue(new Error("db down"));
    const failed = (await (await call()).json()) as { unread: string[] };
    // The sponsors part is read from the same feed, so it's unread with it. LCAs read from their own board's reader.
    expect(failed.unread).toEqual(["perm", "pwd", "seasonal", "bulletin", "employers"]);
    // And when that reader fails too, LCAs are named unread.
    reads.getLcaDayReading.mockRejectedValue(new Error("db down"));
    const both = (await (await call()).json()) as { unread: string[] };
    expect(both.unread).toContain("lca");
    reads.getLcaDayReading.mockImplementation(async (d: string) => ({ day: d, certified: 0, denied: 0, withdrawn: 0, read: true }));
    // A program whose day holds more rows than the feed returned would undercount, so it's unread too.
    reads.getChangeDay.mockResolvedValue({ changes: [], byProgram: { perm: 5, pwd: 0, lca: 0, seasonal: 0 } });
    reads.getNewestBulletin.mockResolvedValue({ month: "2026-12", finalAction: {} });
    const capped = (await (await call()).json()) as { unread: string[] };
    expect(capped.unread).toEqual(["perm", "employers"]);
  });

  it("names the policy part when the policy feed couldn't be read, never a day with nothing new", async () => {
    reads.listPolicyNotices.mockRejectedValue(new Error("db down"));
    const body = (await (await call()).json()) as { parts: { part: string }[]; unread: string[] };
    expect(body.unread).toEqual(["policy"]);
    expect(body.parts.map((x) => x.part)).not.toContain("policy");
  });
});
