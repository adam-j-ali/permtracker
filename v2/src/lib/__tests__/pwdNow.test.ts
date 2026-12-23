import { yearChangeSentence } from "@/lib/pwdNow";
import { describe, expect, it } from "vitest";
import { catchingUp, flowVerdict, monthSeries, outcomeMix, parsePwdQueueDoc, parseWaitTrend, speedVerdict, waitWindows, yearOnYear } from "../pwdNow";

// Shaped like the PWD sweep's document of Oct 31 2026: the newest days, their
// exits split by what DOL did, the filings each day, and the status mix.
const DOC = JSON.stringify({
  asOf: "2026-10-31",
  clock: "dol",
  byDay: [["2026-07-27", 336]],
  days: [
    { date: "2026-10-24", n: 1, issued: 1, withdrawn: 0, other: 0, rfi: 0 },
    { date: "2026-10-25", n: 0, issued: 0, withdrawn: 0, other: 0, rfi: 0 },
    { date: "2026-10-26", n: 730, issued: 723, withdrawn: 5, other: 2, rfi: 104 },
    { date: "2026-10-27", n: 750, issued: 741, withdrawn: 8, other: 1, rfi: 142 },
    { date: "2026-10-28", n: 845, issued: 836, withdrawn: 7, other: 2, rfi: 112 },
    { date: "2026-10-29", n: 423, issued: 418, withdrawn: 4, other: 1, rfi: 85 },
    { date: "2026-10-30", n: 760, issued: 751, withdrawn: 7, other: 2, rfi: 44 },
  ],
  filedByDay: [["2026-10-24", 56], ["2026-10-25", 19], ["2026-10-26", 568], ["2026-10-27", 662], ["2026-10-28", 582], ["2026-10-29", 491], ["2026-10-30", 663]],
  mix: { filedSince: "2026-04-14", byStatus: { "IN PROCESS": 46549, "DETERMINATION ISSUED": 28484, WITHDRAWN: 2188, "RFI ISSUED": 437, "RETURNED UNPROCESSED": 99, "PENDING REDETERMINATION": 31 } },
});

describe("parsePwdQueueDoc", () => {
  it("reads the days, the filings and the mix", () => {
    const d = parsePwdQueueDoc(DOC)!;
    expect(d.days).toHaveLength(7);
    expect(d.filedByDay[0]).toEqual(["2026-10-24", 56]);
    expect(d.mix!.byStatus["IN PROCESS"]).toBe(46549);
  });
  it("says nothing for a missing or broken document", () => {
    expect(parsePwdQueueDoc(null)).toBeNull();
    expect(parsePwdQueueDoc("{")).toBeNull();
    expect(parsePwdQueueDoc(JSON.stringify({ asOf: "2026-10-31", days: [] }))).toBeNull();
  });
});

describe("catchingUp", () => {
  it("takes the newest day DOL worked, and the newest seven days", () => {
    const f = catchingUp(parsePwdQueueDoc(DOC)!)!;
    expect(f.day).toEqual({ from: "2026-10-30", to: "2026-10-30", out: 760, issued: 751, withdrawn: 7, filed: 663 });
    expect(f.week.from).toBe("2026-10-24");
    expect(f.week.out).toBe(1 + 730 + 750 + 845 + 423 + 760);
    expect(f.week.filed).toBe(56 + 19 + 568 + 662 + 582 + 491 + 663);
  });
  it("leaves the split out when the older document didn't carry it", () => {
    const old = JSON.parse(DOC);
    old.days = old.days.map((d: { date: string; n: number }) => ({ date: d.date, n: d.n }));
    const f = catchingUp(parsePwdQueueDoc(JSON.stringify(old))!)!;
    expect(f.day.issued).toBeNull();
    expect(f.day.out).toBe(760);
  });
  it("says which way it's going", () => {
    expect(flowVerdict({ from: "", to: "", out: 760, issued: null, withdrawn: null, filed: 663 })).toEqual({
      tone: "good",
      text: "Gaining ground: 97 more left the line than joined it",
    });
    expect(flowVerdict({ from: "", to: "", out: 100, issued: null, withdrawn: null, filed: 150 }).tone).toBe("bad");
    expect(flowVerdict({ from: "", to: "", out: 5, issued: null, withdrawn: null, filed: 5 }).tone).toBe("flat");
  });
});

describe("outcomeMix", () => {
  it("groups the statuses and gives the shares of the requests that ended", () => {
    const m = outcomeMix(parsePwdQueueDoc(DOC)!)!;
    expect(m.waiting).toBe(46549 + 31);
    expect(m.rfi).toBe(437);
    expect(m.issued).toBe(28484);
    expect(m.withdrawn).toBe(2188);
    expect(m.other).toBe(99);
    expect(m.closed).toBe(28484 + 2188 + 99);
    expect(m.issuedShare).toBeCloseTo(28484 / 30771, 6);
  });
  it("is null without the mix", () => {
    const d = JSON.parse(DOC);
    delete d.mix;
    expect(outcomeMix(parsePwdQueueDoc(JSON.stringify(d))!)).toBeNull();
  });
});

describe("wait trends", () => {
  const TREND = JSON.stringify({
    asOf: "2026-10-31",
    filesThrough: "2026-06-30",
    months: [
      { m: "2025-06", n: 17707, p25: 100, p50: 118, p75: 140, from: "files" },
      { m: "2026-05", n: 11675, p25: 70, p50: 78, p75: 92, from: "files" },
      { m: "2026-06", n: 11996, p25: 72, p50: 84, p75: 99, from: "files" },
      { m: "bad", n: 1, p25: 1, p50: 1, p75: 1 },
      { m: "2026-10", n: 600, p25: 90, p50: 95, p75: 101, from: "sweep", partial: true },
    ],
  });
  it("reads the months in order and drops a malformed one", () => {
    const t = parseWaitTrend(TREND)!;
    expect(t.months.map((m) => m.m)).toEqual(["2025-06", "2026-05", "2026-06", "2026-10"]);
    expect(t.months[3]).toMatchObject({ from: "sweep", partial: true });
  });
  it("compares the newest whole month with the same month a year before", () => {
    const y = yearOnYear(parseWaitTrend(TREND)!)!;
    expect(y.now.m).toBe("2026-06");
    expect(y.then.m).toBe("2025-06");
  });
  it("answers whether it's getting faster, within 5% reading as the same", () => {
    const at = (p50: number, m: string) => ({ m, n: 1, p25: p50, p50, p75: p50, from: "files" as const });
    expect(speedVerdict(yearOnYear(parseWaitTrend(TREND)!)!)).toMatchObject({
      tone: "good",
      answer: "Yes: 34 days faster than a year ago.",
      short: "34 days faster than a year ago",
    });
    expect(speedVerdict({ now: at(130, "2026-06"), then: at(118, "2025-06") })).toMatchObject({
      tone: "bad",
      short: "12 days slower than a year ago",
    });
    expect(speedVerdict({ now: at(122, "2026-06"), then: at(118, "2025-06") }).tone).toBe("flat");
    expect(speedVerdict({ now: at(113, "2026-06"), then: at(118, "2025-06") }).tone).toBe("flat");
    expect(speedVerdict({ now: at(112, "2026-06"), then: at(118, "2025-06") }).tone).toBe("good");
  });
  it("needs two months", () => {
    expect(parseWaitTrend(JSON.stringify({ asOf: "x", filesThrough: "y", months: [{ m: "2026-01", n: 1, p25: 1, p50: 1, p75: 1 }] }))).toBeNull();
  });
  it("cuts a long trend into windows of three fiscal years, newest first, each short enough for a phone", () => {
    // October 2014 (FY2015) to October 2026: 145 months, one column each, would run off a 375px screen.
    const months = [];
    for (let i = 0; i < 145; i++) {
      const y = 2014 + Math.floor((9 + i) / 12);
      const m = String(((9 + i) % 12) + 1).padStart(2, "0");
      months.push({ m: `${y}-${m}`, n: 900, p25: 1, p50: 100 + i, p75: 1, from: "files" });
    }
    const t = parseWaitTrend(JSON.stringify({ asOf: "2026-11-21", filesThrough: "2026-06-30", months }))!;
    const w = waitWindows(monthSeries(t));
    expect(w.map((x) => x.label)).toEqual(["Since FY2024", "FY2021 to FY2023", "FY2018 to FY2020", "FY2015 to FY2017"]);
    expect(w.map((x) => x.id)).toEqual(["fy2024", "fy2021", "fy2018", "fy2015"]);
    // FY2027's one month joins the window before it, so the first view always holds over a year.
    expect(w[0]!.months[0]!.m).toBe("2023-10");
    expect(w[0]!.months.at(-1)!.m).toBe("2026-10");
    expect(w[3]!.months.map((m) => m.m).slice(0, 1)).toEqual(["2014-10"]);
    expect(w.reduce((s, x) => s + x.months.length, 0)).toBe(145);
    for (const x of w) expect(x.months.length).toBeLessThanOrEqual(47);
    expect(w.map((x) => x.newest)).toEqual([true, false, false, false]);
  });

  it("gives a newest window of a year or more its own tab", () => {
    const months = ["2023-10", "2024-06", "2025-09", "2025-10", "2026-06", "2026-10"].map((m) => ({
      m, n: 900, p25: 1, p50: 1, p75: 1, from: "files",
    }));
    const w = waitWindows(monthSeries(parseWaitTrend(JSON.stringify({ asOf: "x", filesThrough: "y", months }))!));
    expect(w.map((x) => x.label)).toEqual(["Since FY2024"]);
    const later = [...months, { m: "2027-10", n: 900, p25: 1, p50: 1, p75: 1, from: "files" }];
    const w2 = waitWindows(monthSeries(parseWaitTrend(JSON.stringify({ asOf: "x", filesThrough: "y", months: later }))!));
    expect(w2.map((x) => x.label)).toEqual(["Since FY2027", "FY2024 to FY2026"]);
  });

  it("draws a month with no reading as a gap, never a zero", () => {
    const s = monthSeries(parseWaitTrend(TREND)!);
    expect(s.map((m) => m.m)).toEqual([
      "2025-06", "2025-07", "2025-08", "2025-09", "2025-10", "2025-11", "2025-12",
      "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10",
    ]);
    expect(s.filter((m) => m.gap).length).toBe(17 - 4);
    expect(s[0]).toMatchObject({ m: "2025-06", p50: 118 });
  });
});

describe("the wait's change from a year before, in words", () => {
  const month = (m: string, p50: number) => ({ m, p50 }) as Parameters<typeof yearChangeSentence>[0]["now"];
  it("says longer when the wait rose, shorter when it fell, and about the same within 5%", () => {
    expect(yearChangeSentence({ then: month("2025-11", 400), now: month("2026-11", 480) })).toContain("80 days longer than a year before");
    expect(yearChangeSentence({ then: month("2025-11", 480), now: month("2026-11", 400) })).toContain("80 days shorter than a year before");
    expect(yearChangeSentence({ then: month("2025-11", 400), now: month("2026-11", 410) })).toContain("about the same as a year before");
  });
});
