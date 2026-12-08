import { beforeEach, describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({
  getChangeDay: vi.fn(),
  getProcessingTimes: vi.fn(),
  getPermLine: vi.fn(),
  getDayDecisions: vi.fn(),
  getNewestBulletin: vi.fn(),
}));
vi.mock("@/lib/db/changes", () => ({ getChangeDay: reads.getChangeDay }));
vi.mock("@/lib/db/processingTimes", () => ({ getProcessingTimes: reads.getProcessingTimes }));
vi.mock("@/lib/db/permLine", () => ({ getPermLine: reads.getPermLine }));
vi.mock("@/lib/db/uscisDecisions", () => ({ getDayDecisions: reads.getDayDecisions }));
vi.mock("@/lib/db/bulletin", () => ({ getNewestBulletin: reads.getNewestBulletin }));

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
    const body = (await res.json()) as { day: string; parts: { part: string; text: string }[] };
    // Assert
    expect(res.status).toBe(200);
    expect(body.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.parts.map((p) => p.part)).toEqual(["uscis", "bulletin"]);
    expect(JSON.stringify(body)).not.toMatch(/IOE\d{10}/);
  });

  it("answers what it could read when one reading fails", async () => {
    reads.getDayDecisions.mockRejectedValue(new Error("db down"));
    const body = (await (await call()).json()) as { parts: { part: string }[] };
    expect(body.parts.map((p) => p.part)).toEqual(["bulletin"]);
  });
});
