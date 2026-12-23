import { describe, expect, it } from "vitest";

import { readRecordsAsk } from "@convex/lib/telegramRecords";
import type { IceDetentionDoc } from "@/lib/iceDetention";
import { borderAnswer, courtsAnswer, detentionAnswer, layoffsAnswer } from "@/lib/telegramRecords";
import type { EoirDoc } from "@/lib/eoirCourts";

const TODAY = "2026-12-23";

describe("reading /records", () => {
  it("names one list, and a month however it's written", () => {
    expect(readRecordsAsk("layoffs", TODAY)).toEqual({ list: "layoffs", month: null, fy: null });
    expect(readRecordsAsk("WARN notices in October", TODAY)).toEqual({ list: "layoffs", month: "2026-10", fy: null });
    expect(readRecordsAsk("ICE detention 2025-03", TODAY)?.month).toBe("2025-03");
    expect(readRecordsAsk("border last month", TODAY)?.month).toBe("2026-11");
    expect(readRecordsAsk("courts FY2025", TODAY)).toEqual({ list: "courts", month: null, fy: "2025" });
  });
  it("reads nothing from no list, two lists, or words that aren't a time", () => {
    for (const w of ["October", "layoffs border", "layoffs Texas", "courts Miami", "detention 2026-13"]) expect(readRecordsAsk(w, TODAY), w).toBeNull();
  });
});

const ice = {
  pulled: "2026-12-10",
  months: [
    { month: "2025-11", adp: 50000, partial: false },
    { month: "2026-11", adp: 60000, partial: false, adpConvicted: 15000, adpPending: 15000, adpOther: 30000, alos: 44.4 },
    { month: "2026-12", adp: 61000, partial: true },
  ],
} as unknown as IceDetentionDoc;

describe("a month's figures", () => {
  it("gives the newest whole month unless a month is asked, and says when a month is partly counted or not held", () => {
    expect(detentionAnswer(null, ice).lines).toEqual([
      "ICE held 60,000 people on an average day in November 2026, 20% more than a year earlier.",
      "25% had a criminal conviction, 25% had charges pending and 50% had neither.",
      "Stays that ended that month lasted 44 days on average.",
      "From ICE's detention statistics, pulled on December 10, 2026.",
    ]);
    expect(detentionAnswer("2026-12", ice).lines[1]).toContain("only the month's days before");
    expect(detentionAnswer("2019-01", ice).lines).toEqual(["ICE's figures here run from November 2025 to December 2026, so January 2019 isn't in them."]);
  });

  it("gives CBP's month with each border", () => {
    const doc = { months: [{ month: "2026-10", total: 30, regions: { Other: 10, "Southwest Land Border": 20 }, groups: {} }] } as never;
    expect(borderAnswer(null, doc).lines.slice(0, 3)).toEqual(["CBP recorded 30 encounters in October 2026.", "Southwest border: 20", "Airports and seaports: 10"]);
  });

  it("adds the states' notices, and says how many of them give a number of workers", () => {
    const states = [
      { state: "CA", notices: 3, sponsors: 1, workers: 90, counted: 2 },
      { state: "TX", notices: 5, sponsors: 1, workers: 10, counted: 5 },
    ];
    expect(layoffsAnswer({ month: "2026-12", states }, TODAY).lines.slice(0, 4)).toEqual([
      "States published 8 layoff notices dated December 2026 so far.",
      "The 7 that give a number name 100 workers.",
      "2 are from companies that sponsored green cards.",
      "The most: Texas 5, California 3.",
    ]);
    expect(layoffsAnswer({ month: "2026-10", states: [] }, TODAY).lines).toEqual(["The states' lists we read hold no layoff notices dated October 2026."]);
  });

  it("gives the newest full year's median and asylum share only for that year", () => {
    const doc = {
      as_of: "2026-12-01",
      fy: 2026,
      national: { pending: 9, received_by_fy: { "2025": 4, "2026": 5 }, completed_by_fy: { "2025": 6, "2026": 7 }, median_days: 800, asylum: { decided: 4, granted: 1 } },
    } as unknown as EoirDoc;
    expect(courtsAnswer(null, doc).lines).toContain("Half were decided within 800 days.");
    expect(courtsAnswer("2025", doc).lines.join(" ")).not.toMatch(/800|Asylum/);
    expect(courtsAnswer("2001", doc).lines[0]).toContain("FY2001 isn't in them");
  });
});
