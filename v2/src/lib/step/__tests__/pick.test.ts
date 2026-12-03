import { describe, expect, it } from "vitest";

import { againstOf, defaultPick, pickWords, readPick, writePick, type Pick } from "../pick";

const BOUNDS = { today: "2026-12-02", first: "2007-10-01", last: "2026-12-01" };
const read = (q: string, bounds = BOUNDS) => readPick(new URLSearchParams(q), bounds);

describe("the default pick", () => {
  it("is the month the last whole day falls in once it holds ten working days", () => {
    const p = defaultPick({ ...BOUNDS, today: "2026-11-20", last: "2026-11-19" });
    expect(p.grain).toBe("month");
    expect(p.period).toEqual({ grain: "month", start: "2026-11-01", end: "2026-11-30" });
    expect(p.vs).toBe("before");
  });

  it("is the month before while the new month is young, so the page opens on a whole month", () => {
    // Dec 1 2026 is the only working day of December so far.
    expect(defaultPick(BOUNDS).period).toEqual({ grain: "month", start: "2026-11-01", end: "2026-11-30" });
  });

  it("reads as the empty address", () => {
    expect(read("")).toEqual(defaultPick(BOUNDS));
  });
});

describe("reading the address", () => {
  it("takes every grain at a day, a month or a year inside it", () => {
    expect(read("pick=day&at=2026-11-30").period).toEqual({ grain: "day", start: "2026-11-30", end: "2026-11-30" });
    expect(read("pick=week&at=2026-12-01").period).toEqual({ grain: "week", start: "2026-11-30", end: "2026-12-06" });
    expect(read("pick=month&at=2026-10").period).toEqual({ grain: "month", start: "2026-10-01", end: "2026-10-31" });
    expect(read("pick=quarter&at=2026-11").period).toEqual({ grain: "quarter", start: "2026-10-01", end: "2026-12-31" });
    expect(read("pick=year&at=2025").period).toEqual({ grain: "year", start: "2025-01-01", end: "2025-12-31" });
    expect(read("pick=fy&at=FY2026").period).toEqual({ grain: "fy", start: "2025-10-01", end: "2026-09-30" });
    expect(read("pick=fy&at=2025-10-01").period).toEqual({ grain: "fy", start: "2025-10-01", end: "2026-09-30" });
  });

  it("puts a week crossing the new year in the week its Monday starts", () => {
    expect(read("pick=week&at=2027-01-01", { ...BOUNDS, today: "2027-01-04" }).period).toEqual({
      grain: "week",
      start: "2026-12-28",
      end: "2027-01-03",
    });
  });

  it("takes Feb 29 only in a leap year", () => {
    expect(read("pick=day&at=2024-02-29").period.start).toBe("2024-02-29");
    const bad = read("pick=day&at=2026-02-29");
    expect(bad.period).toEqual(defaultPick(BOUNDS).period);
    expect(bad.notes.join(" ")).toMatch(/couldn.t be read/);
  });

  it("turns a range picked backwards around, and says so", () => {
    const p = read("pick=range&at=2026-11-20..2026-11-02");
    expect(p.period).toEqual({ grain: "range", start: "2026-11-02", end: "2026-11-20" });
    expect(p.notes.join(" ")).toMatch(/backwards/);
  });

  it("starts a range reaching before the record where the record starts, and says where", () => {
    const p = read("pick=range&at=2007-01-01..2008-01-31");
    expect(p.period).toEqual({ grain: "range", start: "2007-10-01", end: "2008-01-31" });
    expect(p.notes.join(" ")).toContain("Oct 1, 2007");
  });

  it("shows the record's first period for one wholly before it", () => {
    const p = read("pick=month&at=2001-05");
    expect(p.period).toEqual({ grain: "month", start: "2007-10-01", end: "2007-10-31" });
    expect(p.notes.join(" ")).toContain("Oct 1, 2007");
  });

  it("brings a period that hasn't come yet back to today's", () => {
    const p = read("pick=month&at=2027-03");
    expect(p.period).toEqual({ grain: "month", start: "2026-12-01", end: "2026-12-31" });
    expect(p.notes.join(" ")).toMatch(/hasn.t come yet/);
    expect(read("pick=range&at=2026-11-20..2027-01-10").period.end).toBe("2026-12-02");
  });

  it("reads the comparison, and falls back to the period before for one it can't read", () => {
    expect(read("pick=month&at=2026-10&vs=year").vs).toBe("year");
    expect(read("pick=month&at=2026-10&vs=off").vs).toBe("off");
    const other = read("pick=month&at=2026-10&vs=other&other=2026-06");
    expect(other.other).toEqual({ grain: "month", start: "2026-06-01", end: "2026-06-30" });
    // "Pick another" with nothing picked yet compares with the period before until a period is picked.
    expect(read("pick=month&at=2026-10&vs=other").other).toBeNull();
    expect(read("pick=month&at=2026-10&vs=sideways").vs).toBe("before");
  });

  it("reads another range for a range, of any length", () => {
    const p = read("pick=range&at=2026-11-01..2026-11-20&vs=other&other=2026-10-05..2026-10-09");
    expect(p.other).toEqual({ grain: "range", start: "2026-10-05", end: "2026-10-09" });
  });

  it("ignores an unknown grain", () => {
    expect(read("pick=fortnight&at=2026-10").grain).toBe("month");
  });
});

describe("writing the address", () => {
  const roundTrip = (q: string) => {
    const p = read(q);
    const patch = writePick(p, BOUNDS);
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(patch)) if (v) params.set(k, v);
    return { params: params.toString(), back: read(params.toString()) };
  };

  it("writes nothing for the default view", () => {
    expect(writePick(defaultPick(BOUNDS), BOUNDS)).toEqual({ pick: null, at: null, vs: null, other: null });
  });

  it("writes each grain in its shortest form and reads it back the same", () => {
    for (const [q, at] of [
      ["pick=day&at=2026-11-30", "2026-11-30"],
      ["pick=week&at=2026-12-02", "2026-11-30"],
      ["pick=month&at=2026-10-17", "2026-10"],
      ["pick=quarter&at=2026-11-30", "2026-10"],
      ["pick=year&at=2025-06-01", "2025"],
      ["pick=fy&at=2026-01-01", "FY2026"],
      ["pick=range&at=2026-11-20..2026-11-02", "2026-11-02..2026-11-20"],
    ] as const) {
      const { params, back } = roundTrip(q);
      expect(new URLSearchParams(params).get("at"), q).toBe(at);
      expect(back.period, q).toEqual(read(q).period);
    }
  });

  it("keeps the comparison and the other period", () => {
    const { params } = roundTrip("pick=month&at=2026-10&vs=other&other=2026-06-14");
    expect(params).toBe("pick=month&at=2026-10&vs=other&other=2026-06");
    expect(roundTrip("pick=month&at=2026-10&vs=year").params).toBe("pick=month&at=2026-10&vs=year");
  });
});

describe("the period a pick is set beside", () => {
  const pick = (q: string): Pick => read(q);

  it("is the period before, or the same period a year earlier", () => {
    expect(againstOf(pick("pick=month&at=2026-11"), true)).toEqual({ grain: "month", start: "2026-10-01", end: "2026-10-31" });
    expect(againstOf(pick("pick=month&at=2026-11&vs=year"), true)).toEqual({ grain: "month", start: "2025-11-01", end: "2025-11-30" });
    expect(againstOf(pick("pick=fy&at=FY2026&vs=before"), true)).toEqual({ grain: "fy", start: "2024-10-01", end: "2025-09-30" });
    expect(againstOf(pick("pick=month&at=2026-11&vs=off"), true)).toBeNull();
  });

  it("is the working day before a day, and the same weekday 52 weeks back a year earlier, when DOL's days count", () => {
    // Monday Nov 30 2026: the working day before is Friday Nov 27, over the weekend.
    expect(againstOf(pick("pick=day&at=2026-11-30"), true)?.start).toBe("2026-11-27");
    // Friday Nov 27 2026: Thanksgiving was the day before, so the working day before is Wednesday Nov 25.
    expect(againstOf(pick("pick=day&at=2026-11-27"), true)?.start).toBe("2026-11-25");
    expect(againstOf(pick("pick=day&at=2026-11-30&vs=year"), true)?.start).toBe("2025-12-01");
    // A Saturday is set beside the Saturday before, and Thanksgiving beside the Thursday before.
    expect(againstOf(pick("pick=day&at=2026-11-28"), true)?.start).toBe("2026-11-21");
    expect(againstOf(pick("pick=day&at=2026-11-26"), true)?.start).toBe("2026-11-19");
    // A record of filings counts every calendar day.
    expect(againstOf(pick("pick=day&at=2026-11-30"), false)?.start).toBe("2026-11-29");
    expect(againstOf(pick("pick=day&at=2026-11-30&vs=year"), false)?.start).toBe("2025-11-30");
  });

  it("is a range of the same length straight before a range", () => {
    expect(againstOf(pick("pick=range&at=2026-11-10..2026-11-19"), true)).toEqual({ grain: "range", start: "2026-10-31", end: "2026-11-09" });
  });

  it("is the period picked for another, or the period before until one is picked", () => {
    expect(againstOf(pick("pick=month&at=2026-11&vs=other&other=2026-02"), true)).toEqual({ grain: "month", start: "2026-02-01", end: "2026-02-28" });
    expect(againstOf(pick("pick=month&at=2026-11&vs=other"), true)).toEqual({ grain: "month", start: "2026-10-01", end: "2026-10-31" });
  });
});

describe("a pick in words", () => {
  it("names the period and its comparison", () => {
    expect(pickWords(read("pick=month&at=2026-11"), true)).toBe("Nov 2026, compared with Oct 2026");
    expect(pickWords(read("pick=day&at=2026-12-01&vs=year"), true)).toBe("Dec 1, 2026, compared with Dec 2, 2025");
    expect(pickWords(read("pick=month&at=2026-11&vs=off"), true)).toBe("Nov 2026");
  });
});

describe("the period set beside the pick, outside the record", () => {
  // Dec 2 2026: on a record from Oct 1, "other=2026-08" showed October beside the pick with nothing said, so the
  // page and its address named different months.
  const SHORT = { today: "2026-12-02", first: "2026-10-01", last: "2026-12-01" };

  it("says which period it asked for and which it shows instead", () => {
    const p = read("pick=month&at=2026-11&vs=other&other=2026-08", SHORT);
    expect(p.other).toMatchObject({ grain: "month", start: "2026-10-01" });
    expect(p.notes).toContain("Aug 2026 is outside our record, so Oct 2026 is set beside it instead.");
  });

  it("says nothing when the period asked for is inside the record", () => {
    const p = read("pick=month&at=2026-11&vs=other&other=2026-10", SHORT);
    expect(p.other).toMatchObject({ start: "2026-10-01" });
    expect(p.notes).toEqual([]);
  });
});
