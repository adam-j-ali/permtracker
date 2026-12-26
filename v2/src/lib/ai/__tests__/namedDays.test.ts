import { describe, expect, it } from "vitest";

import { withDaysSaid } from "../namedDays";

const queue = {
  perm: { pending: 10, decidedByDay: [{ date: "2026-12-23", total: 381 }, { date: "2026-12-22", total: 617 }] },
  prevailingWage: { asOf: "2026-11-30" },
};
const days = (now: string) => {
  const perm = withDaysSaid(queue, Date.parse(now)).perm as { pending: number; decidedByDay: { day: string; total: number }[] };
  return { pending: perm.pending, days: perm.decidedByDay.map((d) => [d.day, d.total]) };
};

describe("each day's decisions say their day in words", () => {
  it("the newest row is yesterday's when DOL has decided nothing yet today", () => {
    expect(days("2026-12-24T11:56:00Z")).toEqual({
      pending: 10,
      days: [["yesterday (Wednesday, Dec 23)", 381], ["Tuesday, Dec 22", 617]],
    });
  });

  it("goes by the Eastern day: 8 PM on the 23rd is still the 23rd", () => {
    expect(days("2026-12-24T01:00:00Z").days[0]).toEqual(["today so far (Wednesday, Dec 23)", 381]);
  });

  it("says DOL is closed on a weekend, and never calls a few decisions the day so far", () => {
    const on = (date: string, total: number) => withDaysSaid({ perm: { decidedByDay: [{ date, total }] } }, Date.parse("2026-12-19T15:00:00Z")).perm;
    expect(on("2026-12-18", 600)).toEqual({ today: "DOL is closed today, Saturday.", decidedByDay: [{ day: "yesterday (Friday, Dec 18)", date: "2026-12-18", total: 600 }] });
    expect(on("2026-12-19", 3)).toEqual({
      today: "DOL is closed today, Saturday. 3 still came out.",
      decidedByDay: [{ day: "today (Saturday, Dec 19), a day DOL is closed", date: "2026-12-19", total: 3 }],
    });
    expect(withDaysSaid(queue, Date.parse("2026-12-23T15:00:00Z")).perm).not.toHaveProperty("today");
  });

  it("a count that couldn't be read is passed on as it came", () => {
    const unread = { perm: { pending: null, decidedByDay: null } };
    expect(withDaysSaid(unread, 0)).toBe(unread);
  });
});
