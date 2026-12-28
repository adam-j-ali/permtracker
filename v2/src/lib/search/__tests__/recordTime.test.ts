import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";

import { EMPTY_RECORDS, fieldOf, recordSet, type RecordAsk, type RecordReader } from "@/lib/search/records";
import { RECORD_SETS } from "@/lib/search/recordSets";
import {
  grainFor,
  grainsFor,
  narrowedTo,
  planRecordTime,
  presetsFor,
  recordCompare,
  recordSeries,
  timeDateOf,
  type Held,
} from "@/lib/search/recordTime";
import { MONTH_PRESETS } from "@/lib/search/compare";
import { finestOfSearch } from "@/lib/search/plan";
import { parseSearch, searchToParams } from "@/lib/search/query";
import { makeRecords } from "./recordsFixture";

/**
 * A list over time: which date it counts by, the windows a period and a comparison read, a period the data hasn't
 * reached the end of, and that a stock is never added across periods. Figures are worked out from recordsFixture.ts.
 */

const db = new DatabaseSync(":memory:");
makeRecords(db);
afterAll(() => db.close());

const read: RecordReader = async (sql, args) => db.prepare(sql).all(...(args as never[])) as Record<string, unknown>[];
const ask = (set: string, over: Partial<RecordAsk> = {}): RecordAsk => ({ ...EMPTY_RECORDS, set, ...over });
const TIMED = RECORD_SETS.filter((s) => s.time);

describe("the dates a set declares", () => {
  it("are fields of the set that hold a date or a fiscal year, and no other field's bound cuts them", () => {
    for (const set of TIMED) {
      for (const d of set.time!.dates) {
        const f = fieldOf(set, d.field);
        expect(f, `${set.key} ${d.field}`).toBeTruthy();
        expect(f!.kind === "date" || !!f!.firstYear, `${set.key} ${d.field}`).toBe(true);
        expect(d.finest === "fy", `${set.key} ${d.field}`).toBe(!!f!.firstYear && f!.kind === "choice");
      }
      // A list read a few values of a field at a time is only counted by that field.
      if (set.bound) expect(set.time!.dates.map((d) => d.field), set.key).toEqual([set.bound.field]);
      if (set.time!.figure) expect(fieldOf(set, set.time!.figure)?.sum, set.key).toBe(true);
      // The address's time keys are never a field's own.
      expect(set.fields.map((f) => f.key), set.key).not.toContain("on");
      expect(set.fields.map((f) => f.key), set.key).not.toContain("bars");
    }
  });

  it("is the first declared unless the address names another, and travels in the address", () => {
    const set = recordSet("warn-notices")!;
    expect(timeDateOf(set, ask(set.key))!.field.key).toBe("notice_date");
    expect(timeDateOf(set, ask(set.key, { on: "effective_date" }))!.field.key).toBe("effective_date");
    const parsed = parseSearch(new URLSearchParams("programs=warn-notices&warn-notices.on=effective_date&warn-notices.bars=employees"));
    expect(parsed.query.records).toMatchObject({ on: "effective_date", bars: "employees" });
    expect(searchToParams(parsed.query).toString()).toContain("warn-notices.on=effective_date");
    expect(parseSearch(new URLSearchParams("programs=warn-notices&warn-notices.on=company")).refused.join()).toContain("isn't a date");
  });

  it("offers no grain finer than the date is printed, and no cohort", () => {
    expect(grainsFor("month")).toEqual(["month", "quarter", "fy", "year"]);
    expect(grainsFor("fy")).toEqual(["fy"]);
    expect(grainFor("month", "day")).toBe("month");
    expect(grainFor("day", "week")).toBe("week");
    expect(presetsFor("month")).not.toContain("last-30");
    expect(presetsFor("day")).not.toContain("cohort");
  });
});

describe("every dated list", () => {
  it("reads its bars and a comparison without a fault", async () => {
    const held: Held = { since: "2020-01-01", asOf: "2026-09-30" };
    for (const set of TIMED) {
      for (const d of set.time!.dates) {
        const a = ask(set.key, { on: d.field });
        for (const grain of grainsFor(d.finest)) {
          const { sql, args, empty } = planRecordTime(a, null, grain, { from: "2025-10-01", to: "2026-09-30" });
          if (!empty) await read(sql, args).catch((e: Error) => Promise.reject(new Error(`${set.key} ${d.field} ${grain}: ${e.message}`)));
        }
        await expect(recordCompare(a, null, { preset: "previous", grain: "month", focus: null }, held, read)).resolves.toBeTruthy();
      }
    }
  });
});

describe("the windows", () => {
  const notice = fieldOf(recordSet("warn-notices")!, "notice_date")!;
  const fy = fieldOf(recordSet("visa-refusals")!, "fy")!;

  it("cut inside what the reader picked, and are empty when the two can't meet", () => {
    const picked = ask("warn-notices", { filters: { notice_date: ["2026-01-01..2026-06-30"] } });
    expect(narrowedTo(picked, notice, { from: "2026-04-01", to: "2026-09-30" })!.filters.notice_date).toEqual(["2026-04-01..2026-06-30"]);
    expect(narrowedTo(picked, notice, { from: "2026-07-01", to: "2026-09-30" })).toBeNull();
    expect(narrowedTo(ask("warn-notices"), notice, { from: "2026-04-01", to: null })!.filters.notice_date).toEqual(["2026-04-01.."]);
  });

  it("are fiscal years, October to September, for a list kept by year", () => {
    expect(narrowedTo(ask("visa-refusals"), fy, { from: "2023-10-01", to: "2025-09-30" })!.filters.fy).toEqual(["2024", "2025"]);
    expect(narrowedTo(ask("visa-refusals", { filters: { fy: ["2023"] } }), fy, { from: "2023-10-01", to: "2024-09-30" })).toBeNull();
  });
});

describe("bars", () => {
  it("count each month's rows and add its figures, the newest month still growing", async () => {
    const got = await recordSeries(ask("warn-notices"), null, "month", { since: "2025-03-01", asOf: "2026-12-11" }, read);
    const at = (label: string) => got.points.find((p) => p.label === label)!;
    expect(at("Nov 2026").figures).toMatchObject({ rows: 1, employees: 33 });
    expect(at("Nov 2026").current).toBe(false);
    expect(at("Dec 2026").figures).toMatchObject({ rows: 1, employees: 12 });
    expect(at("Dec 2026").current).toBe(true);
    // A month with nothing is a zero, not a gap.
    expect(at("Oct 2026").figures.rows).toBe(0);
    expect(got.points[0]!.label).toBe("Mar 2025");
  });

  it("never add a stock across periods", async () => {
    const got = await recordSeries(ask("uscis-form-quarters"), null, "fy", { since: "2025-10-01", asOf: "2026-06-30" }, read);
    expect(Object.keys(got.points[0]!.figures)).toContain("received");
    expect(Object.keys(got.points[0]!.figures)).not.toContain("pending");
    expect(got.points.at(-1)!.current).toBe(true);
  });

  it("read a list held to a few months at a time by its newest months, and say so", async () => {
    const got = await recordSeries(ask("niv-issued"), null, "month", { since: "2024-01-01", asOf: "2026-02-28" }, read);
    expect(got.note).toContain("12 months at a time");
    expect(got.points[0]!.period.start >= "2025-03-01").toBe(true);
    expect(got.points.at(-1)!.figures.issued).toBe(26000);
  });
});

describe("a comparison", () => {
  const held: Held = { since: "2025-03-01", asOf: "2026-12-11" };

  it("cuts a month still under way to the same day in the month before", async () => {
    const got = await recordCompare(ask("warn-notices"), null, { preset: "previous", grain: "month", focus: null }, held, read);
    expect(got.toDate).toBe(true);
    expect(got.base.period).toMatchObject({ start: "2026-12-01", end: "2026-12-11" });
    expect(got.against.period).toMatchObject({ start: "2026-11-01", end: "2026-11-11" });
    expect(got.base.figures.rows).toBe(1);
    expect(got.against.figures.rows).toBe(0);
  });

  it("takes a finished period whole, and says when the earlier one starts before the record", async () => {
    const got = await recordCompare(ask("warn-notices"), null, { preset: "last-year", grain: "month", focus: "2025-03-01" }, held, read);
    expect(got.toDate).toBe(false);
    expect(got.beforeData).toBe(true);
  });

  it("cuts data printed by month to whole months, never to a day inside one", async () => {
    // Data to Mar 31, 2026: the fiscal year so far is Oct to Mar, and last year's the same six months.
    const got = await recordCompare(ask("niv-issued"), null, { preset: "fy-to-date", grain: "month", focus: null }, { since: "2024-01-01", asOf: "2026-03-31" }, read);
    expect(got.against.period).toMatchObject({ start: "2024-10-01", end: "2025-03-31" });
  });

  it("refuses a comparison these dates don't take", async () => {
    await expect(recordCompare(ask("visa-refusals"), null, { preset: "last-30", grain: "fy", focus: null }, held, read)).rejects.toThrow("comparison these dates");
  });
});

describe("receipts in case search", () => {
  it("are dated by the month they were received, so bars and comparisons by it count whole months", () => {
    expect(finestOfSearch(["uscis_receipts"], "filed")).toBe("month");
    expect(finestOfSearch(["case_search", "uscis_receipts"], "filed")).toBe("month");
    // The day our sample first saw a decision is a day, and DOL's filing dates are days.
    expect(finestOfSearch(["uscis_receipts"], "decided")).toBe("day");
    expect(finestOfSearch(["case_search"], "filed")).toBe("day");
    expect(MONTH_PRESETS).not.toContain("last-30");
  });
});
