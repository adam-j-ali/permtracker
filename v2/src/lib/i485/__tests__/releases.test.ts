import { describe, expect, it } from "vitest";

import { i485Releases, releaseAnswer, shortNote, wholeBefore } from "../releases";

// USCIS's own days, read from its data page on Dec 26 2026.
const POSTED = {
  "2026-08-05": "2026-08-25",
  "2026-11-09": "2026-12-01",
  "2026-10-05": "2026-10-26",
  "2026-09-03": "2026-10-26",
};

describe("when USCIS posts its I-485 inventory", () => {
  it("lists each count with the days it took to come out, newest first", () => {
    expect(i485Releases(POSTED).map((r) => [r.asOf, r.days])).toEqual([
      ["2026-11-09", 22],
      ["2026-10-05", 21],
      ["2026-09-03", 53],
      ["2026-08-05", 20],
    ]);
  });

  it("answers from the days USCIS took, and names the newest", () => {
    expect(releaseAnswer(i485Releases(POSTED))).toBe(
      "There's no set day. USCIS counts its pending I-485s about once a month and posts each count weeks or months later. It posted the last 4 counts 20 to 53 days after the day they cover, sometimes two or three on the same day. The newest was counted on November 9, 2026 and posted on December 1, 2026. Every figure here carries the day USCIS counted.",
    );
  });

  it("gives no days until it knows at least two", () => {
    expect(releaseAnswer(i485Releases({ "2026-11-09": "2026-12-01" }))).not.toMatch(/\d{4}/);
  });

  it("never compares a count with one whose file came short, and says why that one is low", () => {
    const totals = [
      { asOf: "2026-09-03", total: 266_012 },
      { asOf: "2026-10-05", total: 225_211, short: [{ category: "EB4", count: 2_798, before: 47_372 }] },
      { asOf: "2026-11-09", total: 299_810 },
    ];
    expect(wholeBefore(totals, totals[2]!)?.asOf).toBe("2026-09-03");
    expect(wholeBefore(totals, totals[1]!)).toBeNull();
    expect(totals.map(shortNote)).toEqual([
      null,
      "USCIS's October 5, 2026 file printed only 2,798 EB-4 cases, against 47,372 in the release before it, so that day's total is low.",
      null,
    ]);
  });
});
