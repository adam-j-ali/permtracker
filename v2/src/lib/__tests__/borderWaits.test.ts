import { describe, expect, it } from "vitest";

import { chartStart, crossingAnswer, crossingBySlug, crossingNamed, isCurrent, laneSays, portNow, readWords, usualByHour, type LaneNow } from "../borderWaits";

const sanYsidro = crossingBySlug("san-ysidro")!;
/** 9:30 UTC on Tuesday Dec 29 2026: 1:30 a.m. in San Diego. */
const now = new Date("2026-12-29T09:30:00Z");

describe("border waits: the crossing's own day and hour", () => {
  it("reads the clock at the crossing, Sunday as 0", () => {
    expect(portNow("America/Los_Angeles", now)).toEqual({ day: "2026-12-29", hour: 1, weekday: 2 });
    expect(portNow("America/Los_Angeles", new Date("2026-12-29T07:00:00Z"))).toEqual({ day: "2026-12-28", hour: 23, weekday: 1 });
    expect(readWords("2026-12-29T01", "America/Los_Angeles")).toBe("1\u00a0AM PST on Dec 29");
    expect(readWords("2027-07-01T12", "America/Phoenix")).toBe("noon MST on Jul 1");
  });

  it("says a reading as now only while it's recent, across midnight too", () => {
    expect(isCurrent("2026-12-28T23", "America/Los_Angeles", now)).toBe(true);
    expect(isCurrent("2026-12-28T22", "America/Los_Angeles", now)).toBe(false);
  });

  it("never says an old or missing wait as the wait now", () => {
    const lane = (over: Partial<LaneNow>): LaneNow => ({ lane: "car", status: "open", minutes: 30, lanesOpen: 2, readAt: "2026-12-29T01", ...over });
    expect(crossingAnswer(sanYsidro, [lane({})], now)).toBe("At San Ysidro, cars wait 30 minutes with 2 lanes open, CBP said at 1\u00a0AM PST on Dec 29.");
    expect(crossingAnswer(sanYsidro, [lane({ readAt: "2026-12-28T20" })], now)).toMatch(/^CBP's last car wait at San Ysidro was 30 minutes/);
    expect(crossingAnswer(sanYsidro, [lane({ status: "pending", minutes: null })], now)).toBe("CBP has no current car wait posted for San Ysidro.");
    expect(crossingAnswer(sanYsidro, [], now)).toBe("CBP's wait at San Ysidro isn't in yet.");
  });

  it("calls an old figure old, gives its hour and keeps it out of any ranking", () => {
    const old: LaneNow = { lane: "car", status: "open", minutes: 30, lanesOpen: 1, readAt: "2026-12-28T20" };
    expect(laneSays(old, "America/Los_Angeles", now)).toEqual({ words: "30 minutes (old)", minutes: null, at: "last read 8\u00a0PM PST on Dec 28" });
  });

  it("averages the readings at each hour and waits two weeks before drawing them", () => {
    expect(usualByHour([{ lane: "car", hour: 8, readings: 3, minutesTotal: 50 }, { lane: "walk", hour: 8, readings: 1, minutesTotal: 9 }], "car")).toEqual([
      { hour: 8, readings: 3, minutes: 17 },
    ]);
    expect(chartStart("2026-12-29")).toBe("2027-01-12");
  });
});

describe("border waits: what a typed line opens", () => {
  it("opens a crossing only when the line means the border", () => {
    expect(crossingNamed("tijuana border wait")?.slug).toBe("san-ysidro");
    expect(crossingNamed("peace arch wait")?.slug).toBe("peace-arch");
    expect(crossingNamed("columbus field office wait time")).toBeUndefined();
    expect(crossingNamed("san diego processing wait")).toBeUndefined();
  });
});
