import { describe, expect, it } from "vitest";

import type { Growth, GrowthDay } from "@convex/lib/growthShape";
import { buckets, headline, spanChange } from "../growth";

/** A day with `n` sign-ups in each of the hours given. */
function day(date: string, hours: Record<number, number> = {}): GrowthDay {
  const byHour = Array.from({ length: 24 }, (_, h) => hours[h] ?? 0);
  const all = byHour.reduce((a, b) => a + b, 0);
  return {
    day: date,
    accounts: { all, practice: 0, waiting: 0, other: 0, unsaid: all, byHour },
    cases: { all: 0, people: 0, byHour: Array(24).fill(0) },
    alerts: { all: 0, asked: 0, stopped: 0, byKind: {}, byHour: Array(24).fill(0) },
    receipts: null,
    visits: null,
    people: null,
  };
}

/** Every day from the first to the last, with one sign-up at 9 AM and one at 8 PM, unless named. */
function rows(first: string, last: string, named: Record<string, Record<number, number>> = {}): GrowthDay[] {
  const out: GrowthDay[] = [];
  for (let t = Date.parse(`${first}T12:00:00Z`); ; t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    out.push(day(date, named[date] ?? { 9: 1, 20: 1 }));
    if (date === last) return out;
  }
}

/** 10:30 AM Eastern on Wednesday, December 23 2026. */
const NOW = Date.parse("2026-12-23T15:30:00Z");
const growth = (days: GrowthDay[]): Growth => ({ now: NOW, days, weeks: [] });

describe("the day against the day before", () => {
  it("counts both up to the current Eastern hour, never a morning against a whole day", () => {
    const g = growth(rows("2026-12-01", "2026-12-23", { "2026-12-23": { 8: 3, 10: 1 } }));
    const f = headline(g, "accounts");
    expect(f.today).toBe(4);
    // Yesterday: the 9 AM one counts, the 8 PM one doesn't yet.
    expect(f.day).toEqual({ now: 4, before: 1 });
  });

  it("has nothing to compare with when the rows don't reach back", () => {
    expect(headline(growth(rows("2026-12-23", "2026-12-23")), "accounts").day.before).toBeNull();
  });
});

describe("the week and the month so far", () => {
  const g = growth(rows("2026-11-01", "2026-12-23"));

  it("sets Monday to now against last Monday to the same point", () => {
    // Two whole days at 2 each and today's one by 10 AM, on both sides.
    expect(headline(g, "accounts").week).toEqual({ now: 5, before: 5 });
  });

  it("sets the 1st to now against last month's 1st to the same day and hour", () => {
    expect(headline(g, "accounts").month).toEqual({ now: 45, before: 45 });
  });

  it("counts the whole of a shorter month against its longer successor's last days", () => {
    const march = growth(rows("2027-02-01", "2027-03-31"));
    march.now = Date.parse("2027-03-31T14:30:00Z");
    // 30 whole days and one morning against all 28 of February.
    expect(headline(march, "accounts").month).toEqual({ now: 61, before: 56 });
  });
});

describe("the chart's marks", () => {
  const g = growth(rows("2026-12-01", "2026-12-23", { "2026-12-16": { 9: 5 } }));

  it("marks a day with the same weekday a week before", () => {
    expect(buckets(g, "accounts", "day", 7).map((b) => b.before)).toEqual([2, 2, 2, 2, 2, 2, 5]);
  });

  it("marks no week or month, whose neighbour is already the one before", () => {
    for (const grain of ["week", "month"] as const) expect(buckets(g, "accounts", grain, 30).every((b) => b.before === null)).toBe(true);
  });
});

describe("what's drawn against the same length of time before", () => {
  it("counts the running day and its counterpart up to the same hour", () => {
    const span = spanChange(growth(rows("2026-12-01", "2026-12-23")), "accounts", "day", 7);
    expect(span.total).toBe(14);
    expect(span.compared).toEqual({ now: 13, before: 13 });
  });

  it("says only the total when the rows don't reach the span before", () => {
    const span = spanChange(growth(rows("2026-12-10", "2026-12-23")), "accounts", "day", 30);
    expect(span.total).toBe(28);
    expect(span.compared).toBeNull();
  });

  it("compares nothing when a day of either span wasn't read", () => {
    const days = rows("2026-12-01", "2026-12-23").map((d) => ({ ...d, visits: { views: 10, lookups: 4, receiptLookups: 1, from: {} } }));
    const read = spanChange(growth(days), "views", "day", 7);
    expect(read).toMatchObject({ total: 60, toYesterday: true, compared: { now: 60, before: 60 } });

    for (const unread of ["2026-12-20", "2026-12-12"]) {
      const holed = days.map((d) => (d.day === unread ? { ...d, visits: null } : d));
      expect(spanChange(growth(holed), "views", "day", 7).compared, unread).toBeNull();
    }
  });
});
