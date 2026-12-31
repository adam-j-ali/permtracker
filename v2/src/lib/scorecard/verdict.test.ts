import { describe, expect, it } from "vitest";

import type { Cell, HeadToHead, Horizon } from "./score";
import {
  chanceOfSplit,
  chanceWords,
  letterFor,
  parseNextCutoff,
  parseSupplyDivision,
  readMethods,
  countsAsCurrent,
  readNextCutoff,
  readOurs,
  readRival,
  readSupplyDivision,
  readWithoutPace,
  settlesFrom,
} from "./verdict";

const h2h = (over: Partial<HeadToHead>): HeadToHead => ({
  shared: 203,
  decided: 13,
  oursTypicalDays: 6,
  rivalTypicalDays: 1,
  oursCloser: 4,
  rivalCloser: 8,
  ties: 1,
  settledWhileWaiting: 0,
  oursLateWaiting: 0,
  rivalLateWaiting: 18,
  ...over,
});

const cell = (over: Partial<Cell>): Cell => ({
  recorded: 483,
  graded: 33,
  typicalMissDays: 6,
  biasDays: -6,
  inBandShare: 0.43,
  within14Share: 0.79,
  settled: 0,
  settledHitShare: null,
  overdue: 6,
  overdueDays: 5,
  missAtLeastDays: 6,
  biasAtLeastDays: -6,
  ...over,
});

const empty = cell({ recorded: 0, graded: 0, typicalMissDays: null, biasDays: null, inBandShare: null });

describe("chanceOfSplit", () => {
  it("is the two-sided sign test", () => {
    // 8 of 12: (495 + 220 + 66 + 12 + 1) / 4096, doubled.
    expect(chanceOfSplit(4, 8)).toBeCloseTo((2 * 794) / 4096, 6);
    expect(chanceOfSplit(11, 0)).toBeCloseTo(2 / 2048, 6);
    expect(chanceOfSplit(5, 5)).toBe(1);
    expect(chanceOfSplit(0, 0)).toBeNull();
  });

  it("stays finite on a long-running scorecard", () => {
    const p = chanceOfSplit(1200, 1000);
    expect(p).not.toBeNull();
    expect(p!).toBeGreaterThan(0);
    expect(p!).toBeLessThan(0.001);
  });
});

describe("chanceWords", () => {
  it("says a chance in words", () => {
    expect(chanceWords(0.388)).toBe("about 4 times in 10");
    expect(chanceWords(0.05)).toBe("about 1 time in 20");
    expect(chanceWords(0.0098)).toBe("about 1 time in 100");
    expect(chanceWords(0.0002)).toBe("less than 1 time in 1,000");
    expect(chanceWords(1)).toBe("almost always");
  });
});

describe("readRival", () => {
  it("calls no lead on fewer than 30 cases, however lopsided", () => {
    const r = readRival("rival-b", h2h({ decided: 29, oursCloser: 29, rivalCloser: 0, ties: 0, oursMornings: 29, rivalMornings: 0 }));
    expect(r.clear).toBe(false);
    expect(r.headline).toBe("Against Rival B: too early to read");
    expect(r.points.join(" ")).not.toMatch(/luck|Typical miss/);
  });

  it("counts a morning's decisions once: thirty cases from two mornings are no clear lead", () => {
    const r = readRival("rival-b", h2h({ decided: 34, oursCloser: 32, rivalCloser: 2, ties: 0, oursMornings: 2, rivalMornings: 0 }));
    expect(r.leader).toBe("ours");
    expect(r.clear).toBe(false);
    expect(r.headline).toBe("We lead Rival B so far, not clearly yet");
    expect(r.points.join(" ")).toContain("we were closer on 2 mornings and Rival B on 0. That could still be luck");
  });

  it("calls a small lead a lead, not a win, and names what grading the decided hides", () => {
    const r = readRival("rival-a", h2h({ decided: 31, oursCloser: 10, rivalCloser: 20, oursMornings: 4, rivalMornings: 8 }));
    expect(r.leader).toBe("rival");
    expect(r.clear).toBe(false);
    expect(r.headline).toBe("Rival A leads so far, not clearly yet");
    const text = r.points.join(" ");
    expect(text).toContain("we were closer on 10, Rival A on 20, 1 tied");
    expect(text).toContain("us 6 days, Rival A 1 day");
    expect(text).toContain("we were closer on 4 mornings and Rival A on 8. That could still be luck");
    expect(text).toContain("Rival A has 18 dates on these cases already passed with no decision, against none of ours");
    expect(text).toContain("so its lead can shrink");
  });

  it("calls a lopsided split clear", () => {
    const r = readRival("rival-b", h2h({ decided: 40, oursCloser: 38, rivalCloser: 0, ties: 2, oursMornings: 11, rivalMornings: 0, rivalTypicalDays: 15, rivalLateWaiting: 0 }));
    expect(r.leader).toBe("ours");
    expect(r.clear).toBe(true);
    expect(r.headline).toBe("We're ahead of Rival B");
    expect(r.points.join(" ")).toContain("closer on 11 mornings and Rival B on 0. That's unlikely to be luck");
    expect(r.points.join(" ")).not.toContain("already passed");
  });

  it("says when our own late dates flatter us", () => {
    const r = readRival("rival-c", h2h({ oursCloser: 8, rivalCloser: 5, oursLateWaiting: 6, rivalLateWaiting: 1 }));
    expect(r.points.join(" ")).toContain("We have 6 dates on these cases already passed with no decision, against 1 of Rival C's");
    expect(r.points.join(" ")).toContain("so our lead can shrink");
  });

  it("has nothing to say before DOL decides a shared case", () => {
    const r = readRival("rival-a", h2h({ decided: 0, oursCloser: 0, rivalCloser: 0, ties: 0, oursTypicalDays: null, rivalTypicalDays: null }));
    expect(r.leader).toBe("none");
    expect(r.headline).toBe("Nothing to compare with Rival A yet");
  });

  it("reads a doc written before the late-and-waiting counts existed", () => {
    const old = h2h({});
    delete old.oursLateWaiting;
    delete old.rivalLateWaiting;
    expect(readRival("rival-a", old).points.join(" ")).not.toContain("already passed");
  });
});

describe("readOurs", () => {
  const horizons = (near: number, far: number): Record<Horizon, Cell> => ({
    "0-30": cell({ graded: near }),
    "31-90": cell({ graded: far }),
    "91-180": empty,
    "181+": empty,
  });
  const backtest = {
    t0: "2026-09-14",
    end: "2026-10-04",
    current: { decided: 11473, typicalMissDays: 4, biasDays: -4, within7Share: 0.781 },
    rangeCoverage: { judged: 8023, insideShare: 0.287 },
  };

  it("leads with the backtest and says both checks lean the same way", () => {
    const out = readOurs(cell({}), horizons(31, 2), "2026-09-26", backtest, "2026-10-20");
    expect(out[0]).toBe("On 11,473 real DOL decisions (the backtest), our dates were typically 4 days off, and 78% landed within a week.");
    expect(out[1]).toContain("Both checks agree that DOL usually decides before our date");
    expect(out.join(" ")).toContain("Only 29% of 8,023 decisions landed inside the range");
    expect(out.join(" ")).toContain("31 of our 33 grades are for dates within a month; 2 are further out");
    expect(out.join(" ")).toContain("begins about October 27");
  });

  it("says nothing about a lean under two days, or from a handful of grades", () => {
    expect(readOurs(cell({ biasDays: -1 }), null, null, null).join(" ")).not.toContain("run late");
    expect(readOurs(cell({ graded: 29 }), null, null, null).join(" ")).not.toContain("run late");
  });

  it("drops the fair-test date once predictions have settled", () => {
    expect(readOurs(cell({ settled: 12 }), null, "2026-09-26", null).join(" ")).not.toContain("fair test");
  });

  it("never prints the fair-test date as coming once it has passed", () => {
    // It said "begins about October 27" on November 9.
    expect(readOurs(cell({}), null, "2026-09-26", null, "2026-11-09").join(" ")).not.toContain("fair test");
    expect(readOurs(cell({}), null, "2026-09-26", null, "2026-10-26").join(" ")).toContain("begins about October 27");
  });
});

describe("letterFor and settlesFrom", () => {
  it("grades on the printed scale", () => {
    expect([1, 3, 4, 7, 8, 14, 15, 30, 31].map(letterFor)).toEqual(["A", "A", "B", "B", "C", "C", "D", "D", "F"]);
    expect(letterFor(null)).toBeNull();
  });

  it("puts the first settled day a month and a day after the first recording", () => {
    expect(settlesFrom("2026-09-26")).toBe("2026-10-27");
  });
});

describe("readMethods", () => {
  it("names each method, busiest first, with its misses and lean", () => {
    const out = readMethods({
      "decision-pace-yearend": cell({ graded: 31, typicalMissDays: 4, biasDays: -4, within14Share: 1 }),
      "dol-average": cell({ graded: 39, typicalMissDays: 6, biasDays: -6, within14Share: 32 / 39 }),
      "rfi-clock": cell({ graded: 29, typicalMissDays: 1 }),
      stragglers: cell({ graded: 2, typicalMissDays: 7 }),
    });
    expect(out).toHaveLength(3);
    expect(out[2]).toMatch(/: 29 graded, too early to read\.$/);
    expect(out[0]).toBe(
      "DOL's published average, which the case page used for cases DOL's queue had just passed: 39 graded, typically 6 days off, 7 more than two weeks off, and its dates run late. Retired October 7, 2026: the case page no longer dates cases this way.",
    );
    expect(out[1]).toBe("Our main method (cases ahead of yours, at DOL's measured speed, late December counted slower): 31 graded, typically 4 days off, and its dates run late.");
  });

  it("reads the calendar walk as the earlier version of the one in use, replaced Dec 14", () => {
    const out = readMethods({ "decision-pace-calendar": cell({ graded: 195, typicalMissDays: 6 }) });
    expect(out[0]).toContain("Our main method from Nov 4 to Dec 14 2026");
    expect(out[0]).toContain("Replaced December 14, 2026 by the refined version of the same method");
  });

  it("reads the flat-pace main method as the earlier version of the one in use", () => {
    const out = readMethods({ "decision-pace": cell({ graded: 30, typicalMissDays: 3 }) });
    expect(out[0]).toContain("Replaced November 4, 2026 by the refined version of the same method");
  });

  it("keeps an earlier version of a method in use on the public page, where retired ones are left out", () => {
    const out = readMethods(
      { "decision-pace": cell({ graded: 30, typicalMissDays: 3 }), "dol-average": cell({ graded: 19, typicalMissDays: 6 }) },
      3,
      { retired: false },
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("Our main method before Nov 4 2026");
  });

  it("counts an earlier version of a method in use as today's, and a retired one not", () => {
    expect(countsAsCurrent("decision-pace")).toBe(true);
    expect(countsAsCurrent("decision-pace-calendar")).toBe(true);
    expect(countsAsCurrent("decision-pace-yearend")).toBe(true);
    expect(countsAsCurrent("dol-average")).toBe(false);
  });

  it("leaves the retired methods out when asked, for the public page", () => {
    const out = readMethods(
      {
        "decision-pace-yearend": cell({ graded: 11, typicalMissDays: 4 }),
        "dol-average": cell({ graded: 19, typicalMissDays: 6 }),
      },
      3,
      { retired: false },
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("Our main method");
    expect(out.join(" ")).not.toContain("Retired");
  });
});

describe("readWithoutPace", () => {
  it("gives them one line, never the per-method list", () => {
    expect(readWithoutPace(cell({ recorded: 1, graded: 0 }))[0]).toMatch(/^1 date was made without DOL's measured speed.*None graded yet\.$/);
    expect(readWithoutPace(cell({ recorded: 40, graded: 12 }))[0]).toContain("12 graded, too early to read");
    expect(readWithoutPace(cell({ recorded: 60, graded: 33 }))[0]).toContain("33 graded, typically 6 days off");
    expect(readWithoutPace(undefined)).toEqual([]);
    expect(readMethods({ "queue-advance": cell({ graded: 50 }) })).toEqual([]);
  });
});

describe("readOurs on the cases the queue had passed", () => {
  it("sets our rate against answering today, waiting cases counted", () => {
    const bt = {
      t0: "2026-09-24", end: "2026-10-08", current: null,
      passed: {
        rate: { cases: 1180, decided: 600, missAtLeastDays: 6 },
        today: { cases: 1180, decided: 600, missAtLeastDays: 11 },
      },
    };
    const out = readOurs(cell({ graded: 0 }), null, null, bt).join(" ");
    expect(out).toContain('On 1,180 cases DOL\'s queue had already passed, our way of dating them was at least 6 days off, against 11 days for answering "today". That counts the ones still waiting at the days they\'re late.');
  });
});

describe("readRival on the waiting cases and by kind", () => {
  it("states a floor once waiting cases are counted, and splits by kind", () => {
    const r = readRival("rival-a", h2h({
      oursCloser: 6, rivalCloser: 12, ties: 0, decided: 17, settledWhileWaiting: 1,
      floorCases: 40, oursAtLeastDays: 3, rivalAtLeastDays: 9,
      byKind: {
        working: h2h({ decided: 31, oursCloser: 5, rivalCloser: 1, ties: 0, oursTypicalDays: 4, rivalTypicalDays: 12 }),
        passed: h2h({ oursCloser: 1, rivalCloser: 11, ties: 0, oursTypicalDays: 9, rivalTypicalDays: 2 }),
      },
    }));
    const text = r.points.join(" ");
    expect(text).toContain("DOL can no longer decide nearer the earlier date");
    expect(text).toContain("the typical miss on 40 cases is at least 3 days for us and 9 days for Rival A");
    expect(text).toContain("On cases in DOL's ordinary line when dated: we were closer on 5, Rival A on 1 (typical miss on the decided: us 4 days, Rival A 12 days).");
    expect(text).toContain("On cases whose filing month DOL's queue had already passed: we were closer on 1, Rival A on 11");
  });

  it("says nothing about a floor of zero, which only means dates not yet due", () => {
    const r = readRival("rival-a", h2h({ floorCases: 40, decided: 17, oursAtLeastDays: 0, rivalAtLeastDays: 2 }));
    expect(r.points.join(" ")).not.toContain("still waiting past a date");
  });

  it("says nothing about floors when every compared case is decided", () => {
    const r = readRival("rival-b", h2h({ floorCases: 13, decided: 13, oursAtLeastDays: 6, rivalAtLeastDays: 1 }));
    expect(r.points.join(" ")).not.toContain("still waiting past a date");
  });
});

describe("readSupplyDivision", () => {
  const gap = (pace: number, supply: number, tie = 0) => ({
    pace: { reached: pace + supply + tie, readers: 136, typicalMissMonths: 1.3, stillWaitingPastEstimate: 43 },
    supply: { reached: pace + supply + tie, typicalMissMonths: 5.1, stillWaitingPastEstimate: 17 },
    closerWhenReached: { pace, supply, tie },
  });
  const doc = (byGap: Record<string, ReturnType<typeof gap>>) =>
    JSON.stringify({ byGap: {}, supplyDivision: { tableVYear: 2024, inventoryReports: ["2025-12-03", "2026-08-05"], byGap } });

  it("says who was closer, whether it could be luck, and what is still waiting", () => {
    const lines = readSupplyDivision(parseSupplyDivision(doc({ "90": gap(66, 8) })));
    expect(lines[0]).toContain("2 inventory reports since 2025-12-03");
    expect(lines[0]).toContain("robots.txt");
    expect(lines[1]).toContain("the pace was closer on 66, the division on 8");
    expect(lines[1]).toContain("unlikely to be luck");
    expect(lines[1]).toContain("43 by the pace, 17 by the division");
  });

  it("calls a close split possible luck, and a gap with nothing current says so", () => {
    const lines = readSupplyDivision(parseSupplyDivision(doc({ "180": gap(5, 4), "365": gap(0, 0) })));
    expect(lines.find((l) => l.startsWith("Dates 6 months"))).toContain("could still be luck");
    expect(lines.find((l) => l.startsWith("Dates a year"))).toBe("Dates a year past the cutoff: none has come current yet.");
  });

  it("reads nothing from a doc without the comparison, or one that isn't JSON", () => {
    expect(readSupplyDivision(parseSupplyDivision(JSON.stringify({ byGap: {} })))).toEqual([]);
    expect(readSupplyDivision(parseSupplyDivision("not json"))).toEqual([]);
    expect(readSupplyDivision(parseSupplyDivision(null))).toEqual([]);
  });
});

describe("readNextCutoff", () => {
  const doc = JSON.stringify({
    nextCutoff: {
      months: 1936,
      movedShare: 0.556,
      wentCurrentOrUnavailable: 55,
      guesses: {
        hold: { typicalMissDays: 7, exactShare: 0.444, within30Share: 0.604 },
        pace: { typicalMissDays: 32, exactShare: 0.04, within30Share: 0.467 },
        recent: { typicalMissDays: 28, exactShare: 0.105, within30Share: 0.537 },
      },
    },
  });

  it("names the three guesses, their grades and the closest, and says it's never shown", () => {
    const [line] = readNextCutoff(parseNextCutoff(doc));
    expect(line).toContain("1,936 months since October 2016");
    expect(line).toContain("holding still 7 days off typically, exact 44%, within 30 days 60%");
    expect(line).toContain("Closest typically: holding still.");
    expect(line).toContain("Never shown on the site.");
  });

  it("reads nothing from a backtest without the section", () => {
    expect(readNextCutoff(parseNextCutoff(JSON.stringify({ byGap: {} })))).toEqual([]);
    expect(readNextCutoff(parseNextCutoff("not json"))).toEqual([]);
  });
});
