import { describe, expect, it } from "vitest";
import { monthsToReach, paceByLine, type BulletinMonth, type Cutoff } from "@/lib/perm";
import {
  sameMonthMoves,
  summariseMoves,
  scenarioMonths,
  cutoffGap,
  gapLabel,
  cutoffFaqs,
  cutoffSentences,
  moveSincePrior,
} from "@/lib/bulletinNext";

function month(bulletinMonth: string, fa: Record<string, Record<string, string>>): BulletinMonth {
  return { bulletinMonth, finalAction: fa, datesForFiling: {} } as BulletinMonth;
}

// Four fiscal-year starts, deliberately mixed: a date advance, a hold, a
// retrogression, an opening from unavailable, and a category that is current.
const SERIES: BulletinMonth[] = [
  month("2023-09", { EB2: { india: "01JAN11", china: "U", worldwide: "C" } }),
  month("2023-10", { EB2: { india: "01JAN12", china: "01JAN19", worldwide: "C" } }),
  month("2024-09", { EB2: { india: "15MAR12", china: "01MAR20", worldwide: "C" } }),
  month("2024-10", { EB2: { india: "15MAR12", china: "22MAR20", worldwide: "C" } }),
  month("2025-09", { EB2: { india: "01JAN13", china: "01OCT20", worldwide: "C" } }),
  month("2025-10", { EB2: { india: "01OCT12", china: "01DEC20", worldwide: "01JAN24" } }),
  month("2026-09", { EB2: { india: "01FEB13", china: "01FEB21", worldwide: "C" } }),
];

describe("sameMonthMoves", () => {
  it("lists every October in the series with the September before it", () => {
    const moves = sameMonthMoves(SERIES, "finalAction", "EB2", "india", 10);
    expect(moves.map((m) => m.bulletinMonth)).toEqual(["2023-10", "2024-10", "2025-10"]);
  });

  it("measures a date-to-date move in days, signed", () => {
    const moves = sameMonthMoves(SERIES, "finalAction", "EB2", "india", 10);
    expect(moves[0]).toMatchObject({ kind: "advanced", movedDays: 365 });
    expect(moves[1]).toMatchObject({ kind: "held", movedDays: 0 });
    expect(moves[2]).toMatchObject({ kind: "retrogressed", movedDays: -92 });
  });

  it("names the non-date transitions instead of inventing a number", () => {
    const china = sameMonthMoves(SERIES, "finalAction", "EB2", "china", 10);
    expect(china[0]).toMatchObject({ kind: "opened", movedDays: null });
    const world = sameMonthMoves(SERIES, "finalAction", "EB2", "worldwide", 10);
    expect(world[0]).toMatchObject({ kind: "current", movedDays: null });
    expect(world[2]).toMatchObject({ kind: "retrogressed-from-current", movedDays: null });
  });

  it("skips a year whose September is missing rather than pairing across a gap", () => {
    const gappy = SERIES.filter((b) => b.bulletinMonth !== "2024-09");
    const moves = sameMonthMoves(gappy, "finalAction", "EB2", "india", 10);
    expect(moves.map((m) => m.bulletinMonth)).toEqual(["2023-10", "2025-10"]);
  });
});

describe("summariseMoves", () => {
  it("counts kinds and takes the median of the measured days only", () => {
    const s = summariseMoves(sameMonthMoves(SERIES, "finalAction", "EB2", "india", 10));
    expect(s).toMatchObject({ count: 3, advanced: 1, held: 1, retrogressed: 1, medianDays: 0, minDays: -92, maxDays: 365 });
  });

  it("has no median when nothing was a date-to-date move", () => {
    const s = summariseMoves(sameMonthMoves(SERIES, "finalAction", "EB2", "worldwide", 10));
    expect(s.medianDays).toBeNull();
    expect(s.count).toBe(3);
  });
});

describe("monthsToReach", () => {
  it("divides the gap by the measured pace and carries the basis", () => {
    const r = monthsToReach({ latest: { kind: "date", iso: "2013-02-01" }, movedDays: 365, spanMonths: 12, retrogressions: ["2025-10"] }, "2014-02-01");
    expect(r).toMatchObject({ months: 12, gapDays: 365, basis: { movedDays: 365, spanMonths: 12, retrogressions: 1 } });
  });

  it("withholds when the category is shut, current, or has not advanced", () => {
    expect(monthsToReach({ latest: { kind: "unavailable" }, movedDays: 365, spanMonths: 12, retrogressions: [] }, "2014-02-01")).toBeNull();
    expect(monthsToReach({ latest: { kind: "current" }, movedDays: 365, spanMonths: 12, retrogressions: [] }, "2014-02-01")).toBeNull();
    expect(monthsToReach({ latest: { kind: "date", iso: "2013-02-01" }, movedDays: 0, spanMonths: 12, retrogressions: [] }, "2014-02-01")).toBeNull();
  });

  it("says zero when the date is already behind the cutoff", () => {
    expect(monthsToReach({ latest: { kind: "date", iso: "2013-02-01" }, movedDays: 365, spanMonths: 12, retrogressions: [] }, "2012-01-01")).toMatchObject({ months: 0 });
  });
});

describe("paceByLine", () => {
  it("keys each cell's four pace fields and skips the cells keyOf rejects", () => {
    // Arrange
    const cells = [
      { category: "EB2", country: "india", latest: { kind: "unavailable" as const }, movedDays: null, spanMonths: null, retrogressions: ["2025-10"], states: [1, 2, 3] },
      { category: "EB1", country: "india", latest: { kind: "current" as const }, movedDays: null, spanMonths: null, retrogressions: [], states: [] },
    ];
    // Act
    const pace = paceByLine(cells, (c) => (c.category === "EB2" ? `${c.category}|${c.country}` : null));
    // Assert
    expect(Object.keys(pace)).toEqual(["EB2|india"]);
    expect(pace["EB2|india"]).toEqual({ latest: { kind: "unavailable" }, movedDays: null, spanMonths: null, retrogressions: ["2025-10"] });
  });
});

describe("scenarioMonths", () => {
  it("divides the queue ahead by a monthly share of the supply", () => {
    expect(scenarioMonths(5911, 7235)).toBeCloseTo(9.8, 1);
    expect(scenarioMonths(0, 2803)).toBe(0);
  });
  it("refuses a supply that is not a positive number", () => {
    expect(scenarioMonths(5911, 0)).toBeNull();
    expect(scenarioMonths(5911, -5)).toBeNull();
    expect(scenarioMonths(5911, Number.NaN)).toBeNull();
  });
});

describe("cutoffGap and gapLabel", () => {
  it("counts whole months from the cutoff to its bulletin's month", () => {
    expect(cutoffGap("2026-11", { kind: "date", iso: "2013-11-01" })).toEqual({ months: 156, years: 13, rest: 0 });
    // A cutoff after the 1st doesn't reach its month's start.
    expect(cutoffGap("2026-11", { kind: "date", iso: "2015-01-15" })).toEqual({ months: 141, years: 11, rest: 9 });
    expect(cutoffGap("2026-11", { kind: "date", iso: "2026-03-01" })).toEqual({ months: 8, years: 0, rest: 8 });
  });

  it("is null for Current, Unavailable and a missing cutoff", () => {
    expect(cutoffGap("2026-11", { kind: "current" })).toBeNull();
    expect(cutoffGap("2026-11", { kind: "unavailable" })).toBeNull();
    expect(cutoffGap("2026-11", null)).toBeNull();
  });

  it("says the gap in words", () => {
    expect(gapLabel({ years: 13, rest: 0 })).toBe("13 years");
    expect(gapLabel({ years: 11, rest: 9 })).toBe("11 years, 9 months");
    expect(gapLabel({ years: 1, rest: 1 })).toBe("1 year, 1 month");
    expect(gapLabel({ years: 0, rest: 0 })).toBe("less than a month");
  });
});

describe("cutoffFaqs: the cutoffs people ask about, as plain answers", () => {
  const cell = (category: string, country: string, latest: object) => ({ category, country, latest }) as never;
  const board = {
    lastMonth: "2026-12",
    finalAction: [cell("EB2", "india", { kind: "date", iso: "2013-01-01" }), cell("EB3", "india", { kind: "current" }), cell("EB2", "china", { kind: "date", iso: "2021-04-08" })],
    datesForFiling: [cell("EB2", "india", { kind: "date", iso: "2013-08-15" })],
  };

  it("answers each from the newest bulletin, naming its month and both charts where both are printed", () => {
    const faqs = cutoffFaqs(board);
    expect(faqs.map((f) => f.q)).toEqual([
      "What is the EB-2 India cutoff date in the latest visa bulletin?",
      "What is the EB-3 India cutoff date in the latest visa bulletin?",
      "What is the EB-2 China cutoff date in the latest visa bulletin?",
    ]);
    expect(faqs[0]!.a).toContain("December 2026");
    expect(faqs[0]!.a).toContain("Jan 1, 2013");
    expect(faqs[0]!.a).toContain("Aug 15, 2013");
    expect(faqs[1]!.a).toContain("current");
  });

  it("leaves out a line the bulletin doesn't print", () => {
    expect(cutoffFaqs({ ...board, finalAction: [] })).toEqual([]);
  });
});

describe("cutoffSentences: the newest bulletin in words", () => {
  const cell = (category: string, country: string, latest: object) => ({ category, country, latest }) as never;
  const on = (iso: string) => ({ kind: "date", iso });
  const finalAction = [
    cell("EB2", "worldwide", on("2026-01-01")), cell("EB2", "india", on("2014-09-01")), cell("EB2", "china", on("2021-11-01")),
    cell("EB3", "worldwide", { kind: "current" }), cell("EB3", "india", { kind: "unavailable" }), cell("EB3", "china", on("2021-06-15")),
  ];

  it("gives EB-2 and EB-3 for most countries, India and China, naming the month and a line with no date as State does", () => {
    expect(cutoffSentences({ lastMonth: "2027-01", finalAction })).toBe(
      "Final action dates in the January 2027 bulletin: EB-2 is Jan 1, 2026 for most countries, Sep 1, 2014 for India and Nov 1, 2021 for China. " +
        "EB-3 is current for most countries, unavailable for India and Jun 15, 2021 for China.",
    );
  });

  it("says nothing when one of the six is missing", () => {
    expect(cutoffSentences({ lastMonth: "2027-01", finalAction: finalAction.slice(1) })).toBeNull();
  });
});

describe("moveSincePrior", () => {
  const date = (iso: string): Cutoff => ({ kind: "date", iso });
  const line = (prior: Cutoff | null, now: Cutoff, latestMonth = "2027-01") => ({
    latest: now,
    latestMonth,
    states: [{ month: "2026-11", cutoff: date("2010-01-01") }, ...(prior ? [{ month: "2026-12", cutoff: prior }] : []), { month: "2027-01", cutoff: now }],
  });
  const read = (prior: Cutoff | null, now: Cutoff, latestMonth?: string) => moveSincePrior(line(prior, now, latestMonth), "2027-01");

  it("says how far a date moved, forward as good and back as bad", () => {
    expect(read(date("2014-05-01"), date("2014-05-22"))).toEqual({ dir: "up", tone: "good", text: "+21 days" });
    expect(read(date("2014-05-02"), date("2014-05-01"))).toEqual({ dir: "down", tone: "bad", text: "-1 day" });
  });
  it("reads a category that shut, reopened, or turned current", () => {
    expect(read(date("2014-05-01"), { kind: "unavailable" })).toEqual({ dir: "down", tone: "bad", text: "became unavailable" });
    expect(read({ kind: "unavailable" }, date("2014-05-01"))?.tone).toBe("good");
    expect(read(date("2014-05-01"), { kind: "current" })?.text).toBe("became current");
    expect(read({ kind: "current" }, date("2014-05-01"))?.tone).toBe("bad");
  });
  it("says nothing for a line that stayed put, whose bulletin before is missing, or that the newest bulletin leaves out", () => {
    expect(read(date("2014-05-01"), date("2014-05-01"))).toBeNull();
    expect(read({ kind: "current" }, { kind: "current" })).toBeNull();
    expect(read(null, date("2014-05-01"))).toBeNull();
    expect(read(date("2014-04-01"), date("2014-05-01"), "2026-12")).toBeNull();
  });
});
