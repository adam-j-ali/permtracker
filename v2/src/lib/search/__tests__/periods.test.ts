import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { dayFromNumber, dayNumber } from "@/lib/time";
import {
  bucketSql,
  GRAINS,
  isCurrent,
  MAX_PERIODS,
  periodLabel,
  periodOf,
  periodsCovering,
  sameTimeLastYear,
  shiftPeriod,
  type Grain,
} from "../periods";

/** Every day from 2023-01-01 to 2028-12-31: leap days, year ends, fiscal-year turns and weeks across a year. */
const ALL_DAYS = (() => {
  const out: string[] = [];
  for (let n = dayNumber("2023-01-01"); n <= dayNumber("2028-12-31"); n++) out.push(dayFromNumber(n));
  return out;
})();

describe("periodOf", () => {
  it("places a day in each grain's period, ends inclusive", () => {
    expect(periodOf("2026-12-01", "day")).toEqual({ grain: "day", start: "2026-12-01", end: "2026-12-01" });
    // Weeks start on Monday: Tuesday Dec 1 2026 is in the week of Monday Nov 30.
    expect(periodOf("2026-12-01", "week")).toEqual({ grain: "week", start: "2026-11-30", end: "2026-12-06" });
    expect(periodOf("2026-02-17", "month")).toEqual({ grain: "month", start: "2026-02-01", end: "2026-02-28" });
    expect(periodOf("2028-02-17", "month").end).toBe("2028-02-29");
    expect(periodOf("2026-11-15", "quarter")).toEqual({ grain: "quarter", start: "2026-10-01", end: "2026-12-31" });
    // FY2027 runs Oct 1 2026 to Sep 30 2027.
    expect(periodOf("2026-10-01", "fy")).toEqual({ grain: "fy", start: "2026-10-01", end: "2027-09-30" });
    expect(periodOf("2026-09-30", "fy")).toEqual({ grain: "fy", start: "2025-10-01", end: "2026-09-30" });
    expect(periodOf("2026-07-04", "year")).toEqual({ grain: "year", start: "2026-01-01", end: "2026-12-31" });
  });

  it("puts a week that crosses a year in the year its Monday falls in", () => {
    // Friday Jan 1 2027: its week starts Monday Dec 28 2026.
    expect(periodOf("2027-01-01", "week")).toEqual({ grain: "week", start: "2026-12-28", end: "2027-01-03" });
  });

  it("every day of six years lands in exactly one period of each grain, inside it", () => {
    for (const grain of GRAINS) {
      for (const day of ALL_DAYS) {
        const p = periodOf(day, grain);
        expect(p.start <= day && day <= p.end, `${day} ${grain}`).toBe(true);
      }
    }
  });
});

describe("bucketSql", () => {
  it("SQLite groups every day into the same period start as periodOf, for every grain", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE d (filed_on TEXT)");
    const insert = db.prepare("INSERT INTO d VALUES (?)");
    for (const day of ALL_DAYS) insert.run(day);
    for (const grain of GRAINS) {
      const rows = db.prepare(`SELECT filed_on AS day, ${bucketSql(grain, "filed_on")} AS b FROM d`).all() as {
        day: string;
        b: string;
      }[];
      const wrong = rows.filter((r) => r.b !== periodOf(r.day, grain).start).slice(0, 3);
      expect(wrong, grain).toEqual([]);
    }
    db.close();
  });

  it("only takes a plain column name, so nothing from an address reaches the SQL", () => {
    expect(() => bucketSql("month", "filed_on; DROP TABLE x")).toThrow();
    expect(() => bucketSql("nonsense" as Grain, "filed_on")).toThrow();
  });
});

describe("shiftPeriod", () => {
  it("steps whole periods, months keeping whole months", () => {
    expect(shiftPeriod(periodOf("2026-03-31", "month"), -1)).toEqual({ grain: "month", start: "2026-02-01", end: "2026-02-28" });
    expect(shiftPeriod(periodOf("2026-01-15", "quarter"), -1)).toEqual({ grain: "quarter", start: "2025-10-01", end: "2025-12-31" });
    expect(shiftPeriod(periodOf("2026-12-01", "week"), 1).start).toBe("2026-12-07");
    expect(shiftPeriod(periodOf("2026-12-01", "fy"), -1)).toEqual({ grain: "fy", start: "2025-10-01", end: "2026-09-30" });
    expect(shiftPeriod(periodOf("2026-03-01", "day"), -1).start).toBe("2026-02-28");
  });

  it("steps a custom range by its own length, so the two ranges touch and don't overlap", () => {
    const r = { grain: "range" as const, start: "2026-11-01", end: "2026-11-30" };
    expect(shiftPeriod(r, -1)).toEqual({ grain: "range", start: "2026-10-02", end: "2026-10-31" });
  });
});

describe("sameTimeLastYear", () => {
  it("a month, a quarter, a fiscal year and a year go back one year", () => {
    expect(sameTimeLastYear(periodOf("2026-11-03", "month")).start).toBe("2025-11-01");
    expect(sameTimeLastYear(periodOf("2026-11-03", "quarter")).start).toBe("2025-10-01");
    // Nov 3 2026 is in FY2027, so a year earlier is FY2026.
    expect(sameTimeLastYear(periodOf("2026-11-03", "fy"))).toEqual({ grain: "fy", start: "2025-10-01", end: "2026-09-30" });
    expect(sameTimeLastYear(periodOf("2026-11-03", "year")).start).toBe("2025-01-01");
  });

  it("a day goes back a calendar year, Feb 29 to Feb 28", () => {
    expect(sameTimeLastYear(periodOf("2028-02-29", "day"))).toEqual({ grain: "day", start: "2027-02-28", end: "2027-02-28" });
  });

  it("a week goes back 52 weeks, so it starts on a Monday too", () => {
    const w = sameTimeLastYear(periodOf("2026-12-01", "week"));
    expect(w.start).toBe("2025-12-01");
    expect(new Date(`${w.start}T00:00:00Z`).getUTCDay()).toBe(1);
  });

  it("a custom range goes back a calendar year at both ends", () => {
    expect(sameTimeLastYear({ grain: "range", start: "2028-02-01", end: "2028-02-29" })).toEqual({
      grain: "range",
      start: "2027-02-01",
      end: "2027-02-28",
    });
  });
});

describe("periodsCovering", () => {
  it("lists every period from the first day's to the last day's, in order", () => {
    const months = periodsCovering("2026-01-15", "2026-04-02", "month").map((p) => p.start);
    expect(months).toEqual(["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"]);
    expect(periodsCovering("2026-09-30", "2026-10-01", "fy").map((p) => p.start)).toEqual(["2025-10-01", "2026-10-01"]);
  });

  it("takes the range either way round", () => {
    expect(periodsCovering("2026-04-02", "2026-01-15", "quarter").map((p) => p.start)).toEqual(["2026-01-01", "2026-04-01"]);
  });

  it("refuses a range of more periods than a chart can show", () => {
    expect(() => periodsCovering("2000-01-01", "2026-12-31", "day")).toThrow(/periods/);
    expect(periodsCovering("2000-01-01", "2026-12-31", "month").length).toBeLessThanOrEqual(MAX_PERIODS);
  });

  it("refuses a day that isn't real", () => {
    expect(() => periodsCovering("2026-02-30", "2026-03-01", "day")).toThrow();
  });
});

describe("periodLabel", () => {
  it("names each period in words", () => {
    expect(periodLabel(periodOf("2026-12-01", "day"))).toBe("Dec 1, 2026");
    expect(periodLabel(periodOf("2026-12-01", "week"))).toBe("Week of Nov 30, 2026");
    expect(periodLabel(periodOf("2026-12-01", "month"))).toBe("Dec 2026");
    expect(periodLabel(periodOf("2026-12-01", "quarter"))).toBe("Oct to Dec 2026");
    expect(periodLabel(periodOf("2026-12-01", "fy"))).toBe("FY2027");
    expect(periodLabel(periodOf("2026-12-01", "year"))).toBe("2026");
    expect(periodLabel({ grain: "range", start: "2026-11-02", end: "2026-12-01" })).toBe("Nov 2 to Dec 1, 2026");
    expect(periodLabel({ grain: "range", start: "2025-12-15", end: "2026-01-10" })).toBe("Dec 15, 2025 to Jan 10, 2026");
  });
});

describe("isCurrent", () => {
  it("is true only for the period that holds today, whose counts are still growing", () => {
    expect(isCurrent(periodOf("2026-12-01", "month"), "2026-12-01")).toBe(true);
    expect(isCurrent(periodOf("2026-11-30", "month"), "2026-12-01")).toBe(false);
    expect(isCurrent(periodOf("2026-12-01", "fy"), "2026-12-01")).toBe(true);
  });
});
