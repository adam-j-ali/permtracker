import { describe, expect, it } from "vitest";

import { decidedBars } from "@/lib/boardMonths";
import {
  lcaDayOf,
  lcaDays,
  lcaFlow,
  lcaOutcome,
  lcaReadAt,
  lcaToday,
  lcaTodayText,
  lcaWaits,
  wholeMonthDays,
  workdayRunning,
  workdaysAfter,
} from "@/lib/lcaBoard";
import { lineFromDays } from "@/lib/pwdLine";

/** An instant in Eastern Standard Time (November and December 2026 are EST, UTC-5). */
const est = (day: string, hour: number, minute = 0) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!, hour + 5, minute);
};

// Our check's moves out of IN PROCESS, as read on production for the week to Dec 1 2026: one pass a morning.
const MOVES = [
  { t: est("2026-11-25", 5, 48), to: "CERTIFIED", n: 1576 },
  { t: est("2026-11-25", 5, 48), to: "DENIED", n: 3 },
  { t: est("2026-11-25", 5, 48), to: "WITHDRAWN", n: 16 },
  // Thanksgiving morning: no batch, only the day before's withdrawals and denials.
  { t: est("2026-11-26", 5, 48), to: "DENIED", n: 6 },
  { t: est("2026-11-26", 5, 48), to: "WITHDRAWN", n: 18 },
  { t: est("2026-11-27", 5, 48), to: "CERTIFIED", n: 1422 },
  { t: est("2026-11-27", 5, 48), to: "WITHDRAWN", n: 3 },
  { t: est("2026-11-28", 5, 47), to: "DENIED", n: 2 },
  // Monday's batch, read before 7 AM: Monday's own, never Sunday's.
  { t: est("2026-11-30", 0, 30), to: "CERTIFIED", n: 3 },
  { t: est("2026-11-30", 5, 47), to: "CERTIFIED", n: 1432 },
  { t: est("2026-12-01", 5, 47), to: "CERTIFIED", n: 1343 },
  { t: est("2026-12-01", 5, 47), to: "DENIED", n: 1 },
  { t: est("2026-12-01", 5, 47), to: "WITHDRAWN", n: 11 },
];

describe("lcaDayOf and lcaDays", () => {
  it("dates a morning batch by the Eastern day it was read, so a Monday batch is Monday's", () => {
    expect(lcaDayOf(est("2026-11-30", 5, 47))).toBe("2026-11-30");
    const days = lcaDays(MOVES, "2026-12-01");
    const monday = days.find((d) => d.date === "2026-11-30")!;
    expect(monday).toEqual({ date: "2026-11-30", total: 1435, certified: 1435, denied: 0, withdrawn: 0 });
    expect(days.find((d) => d.date === "2026-11-29")).toEqual({ date: "2026-11-29", total: 0, certified: 0, denied: 0, withdrawn: 0 });
  });

  it("counts each outcome apart and fills every day from the first move to the newest day read", () => {
    const days = lcaDays(MOVES, "2026-12-02");
    expect(days.map((d) => d.date)).toEqual([
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
    expect(days[0]).toEqual({ date: "2026-11-25", total: 1595, certified: 1576, denied: 3, withdrawn: 16 });
    expect(days.at(-1)!.total).toBe(0);
  });

  it("reads a status DOL prints for a certification later withdrawn as a withdrawal, and ignores the rest", () => {
    expect(lcaOutcome("Certified - Withdrawn")).toBe("withdrawn");
    expect(lcaOutcome(" certified ")).toBe("certified");
    expect(lcaOutcome("IN PROCESS")).toBeNull();
    expect(lcaDays([{ t: est("2026-11-25", 6), to: "IN PROCESS", n: 9 }], null)).toEqual([]);
  });
});

describe("wholeMonthDays", () => {
  it("starts at the first whole month, leaving out the month the check started partway through", () => {
    const days = lcaDays([{ t: est("2026-09-02", 15), to: "CERTIFIED", n: 5 }], "2026-10-03");
    expect(wholeMonthDays(days)[0]!.date).toBe("2026-10-01");
    expect(wholeMonthDays(lcaDays([{ t: est("2026-10-01", 6), to: "CERTIFIED", n: 5 }], "2026-10-02"))[0]!.date).toBe("2026-10-01");
  });

  it("feeds the decided bars a record that starts whole, so no month is drawn short", () => {
    const days = lcaDays(
      [
        { t: est("2026-09-02", 6), to: "CERTIFIED", n: 100 },
        { t: est("2026-10-15", 6), to: "CERTIFIED", n: 200 },
        { t: est("2026-11-16", 6), to: "CERTIFIED", n: 300 },
      ],
      "2026-12-01",
    );
    const bars = decidedBars(wholeMonthDays(days), "month", "2026-12-01");
    expect(bars.map((b) => b.label)).toEqual(["Oct 2026", "Nov 2026", "Dec 2026"]);
    expect(bars[1]).toMatchObject({ total: 300, certified: 300, previous: { total: 200 } });
  });
});

describe("lcaToday", () => {
  const days = lcaDays(MOVES, "2026-12-01");

  it("reads today's morning batch once the pass has run, with the last working day beside it", () => {
    const r = lcaToday(days, est("2026-12-01", 5, 50), est("2026-12-01", 9));
    expect(r.today).toMatchObject({ date: "2026-12-01", total: 1355, certified: 1343 });
    expect(r.last).toMatchObject({ date: "2026-11-30", total: 1435 });
    expect(lcaTodayText(r)).toEqual({
      label: "Decided today",
      value: "1,355",
      note: "1,343 certified, in DOL's morning batch, read at 5:50 AM ET.",
      last: "Monday, Nov 30: 1,435",
    });
  });

  it("says nothing for today before the morning pass, rather than a zero, and gives the last whole day", () => {
    const r = lcaToday(days, est("2026-12-01", 5, 50), est("2026-12-02", 1));
    expect(r.day).toBe("2026-12-02");
    expect(r.today).toBeNull();
    expect(r.last).toMatchObject({ date: "2026-12-01", total: 1355 });
    const text = lcaTodayText(r);
    expect(text.label).toBe("Decided Dec 1");
    expect(text.value).toBe("1,355");
    expect(text.note).toContain("Today's morning batch hasn't been read yet.");
  });

  it("skips a holiday for the last working day, and holds nothing older in its place", () => {
    const friday = lcaToday(days, est("2026-11-27", 5, 50), est("2026-11-27", 9));
    expect(friday.last).toMatchObject({ date: "2026-11-25" });
    expect(lcaToday(days, null, est("2026-12-09", 9)).last).toBeNull();
  });

  it("leads with the last day DOL issued any on a Saturday, never a zero", () => {
    const eve = lcaDays([{ t: est("2026-12-24", 5, 47), to: "CERTIFIED", n: 1518 }], "2026-12-26");
    expect(lcaTodayText(lcaToday(eve, est("2026-12-26", 6), est("2026-12-26", 9)))).toMatchObject({
      label: "Decided Dec 24",
      value: "1,518",
      note: "1,518 certified, Thursday, Dec 24. DOL is closed today, Saturday.",
    });
  });

  it("keeps a day closed by executive order: DOL certifies LCAs through it (1,515 on Dec 24 2026)", () => {
    const eve = lcaDays([{ t: est("2026-12-23", 5, 47), to: "CERTIFIED", n: 1587 }, { t: est("2026-12-24", 5, 47), to: "CERTIFIED", n: 1515 }], "2026-12-24");
    expect(lcaToday(eve, est("2026-12-24", 5, 50), est("2026-12-25", 9)).last).toMatchObject({ date: "2026-12-24", certified: 1515 });
  });
});

describe("lcaReadAt", () => {
  it("is the newest of the check's pass and any move it saw later that day, so a count is never older than its moves", () => {
    // Arrange: Wed Dec 2 2026, the morning pass finished 5:52 AM; three certifications were seen at 9:15 AM.
    const pass = est("2026-12-02", 5, 52);
    const moves = [
      { t: est("2026-12-02", 5, 48), to: "WITHDRAWN", n: 15 },
      { t: est("2026-12-02", 9, 15), to: "CERTIFIED", n: 3 },
      { t: est("2026-12-01", 16, 5), to: "WITHDRAWN", n: 2 },
    ];

    // Act, Assert
    expect(lcaReadAt(pass, moves)).toBe(est("2026-12-02", 9, 15));
    // Moves no later than the pass leave it as it is; an earlier day's late move doesn't move today's read.
    expect(lcaReadAt(pass, moves.slice(0, 1))).toBe(pass);
    expect(lcaReadAt(est("2026-12-01", 5, 50), moves.slice(2))).toBe(est("2026-12-01", 16, 5));
    // No pass on record: none.
    expect(lcaReadAt(null, moves)).toBeNull();
  });
});

describe("lcaWaits and workdaysAfter", () => {
  it("counts DOL working days, weekends and federal holidays left out", () => {
    // Nov 23 to Dec 1: Nov 24, 25, 27, 30 and Dec 1 (Thanksgiving, Nov 26, and the weekend out).
    expect(workdaysAfter("2026-11-23", "2026-12-01")).toBe(5);
    expect(workdaysAfter("2026-12-01", "2026-12-01")).toBe(0);
  });

  it("gives each day's middle filing day and its wait, and leaves out a day too small to say", () => {
    const waits = lcaWaits([
      { t: est("2026-12-01", 5, 47), f: "2026-11-23", n: 1212 },
      { t: est("2026-12-01", 5, 47), f: "2026-11-24", n: 131 },
      { t: est("2026-12-01", 0, 30), f: "2026-11-23", n: 1 },
      { t: est("2026-11-28", 5, 47), f: "2026-11-20", n: 2 },
    ]);
    expect(waits).toEqual([{ date: "2026-12-01", n: 1344, middle: "2026-11-23", from: "2026-11-23", to: "2026-11-23", workdays: 5 }]);
  });
});

describe("lcaFlow", () => {
  it("sets the newest whole days' moves against the filings of those days, today left out", () => {
    const days = lcaDays(MOVES, "2026-12-01");
    const filed: [string, number][] = [
      ["2026-11-30", 1170],
      ["2026-12-01", 1811],
    ];
    const flow = lcaFlow(days, filed, "2026-12-01")!;
    expect(flow.day).toMatchObject({ from: "2026-11-30", to: "2026-11-30", out: 1435, filed: 1170 });
    expect(flow.week.from).toBe("2026-11-25");
    expect(flow.week.to).toBe("2026-11-30");
    expect(flow.week.out).toBe(1595 + 24 + 1425 + 2 + 0 + 1435);
  });

  it("says nothing when no whole day had a certification", () => {
    expect(lcaFlow(lcaDays(MOVES.slice(-3), "2026-12-01"), [], "2026-12-01")).toBeNull();
  });
});

describe("lineFromDays on LCAs", () => {
  it("finds the filing day DOL is deciding from the two day counts", () => {
    // Dec 2 2026, 1 AM: every LCA filed Nov 23 decided, 1,401 of Nov 24's 1,571 still in process.
    const line = lineFromDays(
      [
        ["2026-11-22", 67],
        ["2026-11-23", 1269],
        ["2026-11-24", 1571],
        ["2026-11-25", 1662],
      ],
      [
        ["2026-11-24", 1401],
        ["2026-11-25", 1639],
      ],
      "2026-12-01",
    )!;
    expect(line.day).toBe("2026-11-24");
    expect(line.filed).toBe(1571);
    expect(line.decidedShare).toBeCloseTo(170 / 1571, 5);
    expect(line.before).toEqual({ day: "2026-11-23", decidedShare: 1 });
    expect(line.waitDays).toBe(7);
  });
});

describe("workdayRunning", () => {
  // Every working day of October and November 2026 with LCAs, and Dec 1's batch.
  const moves: { t: number; to: string; n: number }[] = [];
  for (let d = Date.UTC(2026, 9, 1); d <= Date.UTC(2026, 11, 1); d += 86_400_000) {
    const day = new Date(d).toISOString().slice(0, 10);
    const weekday = new Date(d).getUTCDay();
    if (weekday !== 0 && weekday !== 6) moves.push({ t: est(day, 5, 48), to: "CERTIFIED", n: day === "2026-12-01" ? 1356 : 1400 });
  }
  const days = wholeMonthDays(lcaDays(moves, "2026-12-01"));

  it("sets a running month against the other month's first working days, never its first calendar days", () => {
    const bars = workdayRunning(decidedBars(days, "month", "2026-12-01"), days, "month");
    const dec = bars.find((b) => b.key === "2026-12-01")!;
    // Tue Dec 1 is one working day; November's first is Mon Nov 2 (Nov 1 was a Sunday).
    expect(dec.previous).toEqual({ label: "Nov 1 to Nov 2, 2026", total: 1400 });
    // The record doesn't reach December 2025.
    expect(dec.lastYear).toBeNull();
  });

  it("leaves a whole period's comparison as the shared rule made it", () => {
    const shared = decidedBars(days, "month", "2026-12-01");
    const nov = workdayRunning(shared, days, "month").find((b) => b.key === "2026-11-01")!;
    expect(nov.previous).toEqual(shared.find((b) => b.key === "2026-11-01")!.previous);
    expect(nov.previous).not.toBeNull();
  });
});
