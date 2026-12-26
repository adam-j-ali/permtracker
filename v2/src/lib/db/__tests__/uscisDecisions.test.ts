import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A decision's day is the one USCIS's own notice gives (decided_on). A change just loaded has none until its notice is
 * read, and no day counts it until then: counted on the day the sample saw it, 10,027 approvals stood on Dec 24 2026, a
 * day USCIS was closed, of which it had dated 57.
 */
vi.mock("server-only", () => ({}));
vi.mock("react", async (orig) => ({ ...(await orig<object>()), cache: <T>(f: T) => f }));
const rows = vi.fn();
const one = vi.fn();
vi.mock("../client", () => ({ rows, one }));
vi.mock("../uscisMonthly", () => ({ getUscisMonthly: async () => null }));
const getBlockReceivedSpans = vi.fn();
vi.mock("../uscisSample", () => ({ getBlockReceivedSpans }));

const decisions = await import("../uscisDecisions");
const { getDayDecisions, getDecisionDays } = decisions;

beforeEach(() => {
  rows.mockReset();
  getBlockReceivedSpans.mockReset();
  decisions.forgetDecisions();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("getDayDecisions", () => {
  it("reads a day's decisions by USCIS's own date, and counts none whose date hasn't been read", async () => {
    // Arrange
    rows.mockResolvedValueOnce([{ receipt: "R1", from_grp: "waiting", grp: "approved", status: "Case Was Approved", form: "I-140" }]);
    // Act
    const got = await getDayDecisions("2026-12-05");
    // Assert
    const [sql, args] = rows.mock.calls.at(-1)!;
    expect(sql).toMatch(/WHERE decided_on = \? AND/);
    expect(sql).not.toMatch(/on_day/);
    expect(args[0]).toBe("2026-12-05");
    expect(got).toEqual([{ receipt: "R1", grp: "approved", status: "Case Was Approved", form: "I-140" }]);
  });
});

describe("getDecisionDays", () => {
  it("lists the days USCIS dated a decision, never a day the sample only saw one", async () => {
    rows.mockResolvedValueOnce([{ d: "2026-12-06" }, { d: "2026-12-05" }]);
    const got = await getDecisionDays();
    const [sql, args] = rows.mock.calls.at(-1)!;
    // Each calendar day asked of the index once: never a read of every event of three weeks.
    expect(sql).toMatch(/EXISTS \(SELECT 1 FROM uscis_sample_events WHERE decided_on = days\.d\)/);
    expect(sql).not.toMatch(/on_day/);
    expect(sql).not.toMatch(/GROUP BY|>=/);
    expect(args).toHaveLength(23);
    expect(got).toEqual(["2026-12-06", "2026-12-05"]);
  });
});

/**
 * The page is rendered per request and crawlers walk every filter address (Dec 14 2026: 209,578 requests in 38 hours),
 * so its reads are kept in the copy: read per request, they held the main database's two readers while the employer
 * pages' reads queued past their deadline. A new Eastern day still lists at once.
 */
describe("getWholeDecisionDay", () => {
  const doc = (settled: string) => ({ json: JSON.stringify({ form: "", from: "2026-12-01", to: "2026-12-24", settled, months: { "2026-12": Array.from({ length: 24 }, () => [1, 1]) } }) });
  const days = ["2026-12-24", "2026-12-23", "2026-12-22", "2026-12-21", "2026-12-20", "2026-12-19", "2026-12-18", "2026-12-17", "2026-12-16"];

  it("is the newest working day that's fully counted, past the listed seven when the checks run behind", async () => {
    rows.mockResolvedValue(days.map((d) => ({ d })));
    one.mockResolvedValue(doc("2026-12-19"));
    expect(await decisions.getWholeDecisionDay()).toBe("2026-12-18");
    decisions.forgetDecisions();
    one.mockResolvedValue(doc("2026-12-16"));
    expect(await decisions.getWholeDecisionDay()).toBe("2026-12-16");
  });

  it("is no day when none is known to be whole", async () => {
    rows.mockResolvedValue(days.map((d) => ({ d })));
    one.mockResolvedValue(null);
    expect(await decisions.getWholeDecisionDay()).toBeNull();
    decisions.forgetDecisions();
    one.mockResolvedValue(doc("2026-12-01"));
    expect(await decisions.getWholeDecisionDay()).toBeNull();
  });
});

describe("the page's reads, kept in this copy", () => {
  it("reads the listed days once, and again as soon as the Eastern day turns", async () => {
    // Arrange: 11:55 PM Eastern on Dec 15
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T04:55:00Z"));
    rows.mockResolvedValue([{ d: "2026-12-15" }]);
    // Act
    await getDecisionDays();
    await getDecisionDays();
    const sameDay = rows.mock.calls.length;
    vi.setSystemTime(new Date("2026-12-16T05:01:00Z")); // 12:01 AM Eastern on Dec 16, six minutes on
    await getDecisionDays();
    // Assert
    expect(sameDay).toBe(1);
    expect(rows).toHaveBeenCalledTimes(2);
    expect(rows.mock.calls[1]![1]!.slice(0, 2)).toEqual(["2026-12-16", "2026-12-15"]);
  });

  it("keeps every listed day's decisions, so a walk across the days reads each once", async () => {
    rows.mockResolvedValue([]);
    const days = ["2026-12-15", "2026-12-14", "2026-12-12", "2026-12-11", "2026-12-10", "2026-12-09", "2026-12-08"];
    for (const d of days) await getDayDecisions(d);
    for (const d of days) await getDayDecisions(d);
    expect(rows).toHaveBeenCalledTimes(days.length);
  });

  it("reads the blocks' received days once for many requests", async () => {
    getBlockReceivedSpans.mockResolvedValue({ IOE09: { _received_from: "2026-01-02", _received_to: "2026-01-09" } });
    const spans = decisions.getDecisionSpans;
    const [a, b] = await Promise.all([spans(), spans()]);
    await spans();
    expect(getBlockReceivedSpans).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  it("never keeps an empty answer", async () => {
    rows.mockResolvedValue([]);
    getBlockReceivedSpans.mockResolvedValue({});
    await getDecisionDays();
    await getDecisionDays();
    await decisions.getDecisionSpans();
    await decisions.getDecisionSpans();
    expect(rows).toHaveBeenCalledTimes(2);
    expect(getBlockReceivedSpans).toHaveBeenCalledTimes(2);
  });
});
