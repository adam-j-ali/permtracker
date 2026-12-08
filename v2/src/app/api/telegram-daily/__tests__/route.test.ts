import { beforeEach, describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({
  getChangeDay: vi.fn(),
  getProcessingTimes: vi.fn(),
  getPermLine: vi.fn(),
  getDayDecisions: vi.fn(),
  getNewestBulletin: vi.fn(),
  listPolicyNotices: vi.fn(),
  getBlockReceivedSpans: vi.fn(),
}));
vi.mock("@/lib/db/changes", () => ({ getChangeDay: reads.getChangeDay }));
vi.mock("@/lib/db/processingTimes", () => ({ getProcessingTimes: reads.getProcessingTimes }));
vi.mock("@/lib/db/permLine", () => ({ getPermLine: reads.getPermLine }));
vi.mock("@/lib/db/uscisDecisions", () => ({ getDayDecisions: reads.getDayDecisions }));
vi.mock("@/lib/db/bulletin", () => ({ getNewestBulletin: reads.getNewestBulletin }));
vi.mock("@/lib/db/policyNotices", () => ({ listPolicyNotices: reads.listPolicyNotices }));
vi.mock("@/lib/db/uscisSample", () => ({ getBlockReceivedSpans: reads.getBlockReceivedSpans }));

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
  reads.getNewestBulletin.mockResolvedValue({ month: "2026-12", finalAction: {} });
  reads.listPolicyNotices.mockResolvedValue([]);
  reads.getBlockReceivedSpans.mockResolvedValue({});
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
    // The sponsors part is read from the same feed, so it's unread with it.
    expect(failed.unread).toEqual(["perm", "pwd", "lca", "seasonal", "bulletin", "employers"]);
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
