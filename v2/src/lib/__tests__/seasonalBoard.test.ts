import { describe, expect, it } from "vitest";

import { SEASONAL_FORMS } from "@/lib/seasonalForms";
import {
  fileCoverage,
  fileDecidedBars,
  FORM_ROLE,
  formOfCode,
  formStages,
  h2aShortFrom,
  programDays,
  programFiledBars,
  programFromParam,
  programMonths,
  seasonalDayOf,
  seasonalDays,
  seasonalFlow,
  seasonalOutcome,
  seasonalReading,
  seasonalReadingText,
  seasonalWaits,
  type FormDayRow,
  type SeasonalMoveRow,
} from "@/lib/seasonalBoard";

/** An instant in Eastern Standard Time (November and December 2026 are EST, UTC-5). */
const est = (day: string, hour: number, minute = 0) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!, hour + 5, minute);
};

const move = (t: number, code: string, from: string | null, to: string, n: number, filed: string | null = "2026-10-20"): SeasonalMoveRow => ({
  t,
  code,
  from,
  to,
  filed,
  n,
});

// The morning passes of the week to Dec 1 2026 as production read them: Saturday's holds Friday's work, Monday's the
// weekend's job orders, Tuesday's Monday's work.
const MOVES: SeasonalMoveRow[] = [
  move(est("2026-11-28", 5, 48), "P-400", "IN PROCESS", "DETERMINATION ISSUED", 167),
  move(est("2026-11-28", 5, 48), "H-400", "IN PROCESS", "FULL CERTIFICATION", 38),
  move(est("2026-11-28", 5, 48), "H-400", "FULL CERTIFICATION", "WITHDRAWN", 1),
  move(est("2026-11-30", 5, 49), "JO-A-", "AVAILABLE FOR 9142A LINKING", "APPROVED", 7),
  move(est("2026-12-01", 5, 48), "P-400", "IN PROCESS", "DETERMINATION ISSUED", 248),
  move(est("2026-12-01", 5, 48), "P-400", "RFI ISSUED", "DETERMINATION ISSUED", 7),
  move(est("2026-12-01", 5, 48), "H-400", "ACCEPTED - PENDING RECRUITMENT", "FULL CERTIFICATION", 15),
  move(est("2026-12-01", 5, 48), "H-300", "IN PROCESS", "FULL CERTIFICATION", 45, "2026-09-15"),
  move(est("2026-12-01", 5, 48), "H-300", "IN PROCESS", "FULL CERTIFICATION", 4, "2026-11-02"),
  move(est("2026-12-01", 5, 48), "C-500", "IN PROCESS", "DENIED", 11),
  move(est("2026-12-01", 5, 48), "P-500", "IN PROCESS", "WITHDRAWN", 9),
  move(est("2026-12-01", 5, 48), "JO-A-", "IN PROCESS", "APPROVED", 129),
];

describe("programs and forms", () => {
  it("reads the picker's choice from the address, all three for anything else", () => {
    expect(programFromParam("h-2b")).toBe("h-2b");
    expect(programFromParam(" CW-1 ")).toBe("cw-1");
    expect(programFromParam("h2b")).toBe("all");
    expect(programFromParam(null)).toBe("all");
  });

  it("gives every form DOL serves a role, and reads the job order's five-character code", () => {
    expect(Object.keys(SEASONAL_FORMS).filter((f) => !FORM_ROLE[f])).toEqual([]);
    expect(formOfCode("JO-A-")).toEqual({ form: "JO-A-300", visa: "H-2A", role: "jobOrder" });
    expect(formOfCode("P-400")).toEqual({ form: "P-400", visa: "H-2B", role: "wage" });
    expect(formOfCode("G-100")).toBeNull();
  });
});

describe("seasonalDayOf", () => {
  it("dates a morning pass the day before: DOL decided it during the working day", () => {
    expect(seasonalDayOf(est("2026-12-01", 5, 48))).toBe("2026-11-30");
    // Saturday's pass holds Friday's work, and a pass that ran late still does (Oct 10 2026 ran at 8:43 AM).
    expect(seasonalDayOf(est("2026-11-28", 8, 43))).toBe("2026-11-27");
    expect(seasonalDayOf(est("2026-11-28", 11, 59))).toBe("2026-11-27");
  });

  it("dates a move seen from noon on, a reader's own lookup, the day it was seen", () => {
    expect(seasonalDayOf(est("2026-11-19", 12, 0))).toBe("2026-11-19");
    expect(seasonalDayOf(est("2026-11-19", 16, 45))).toBe("2026-11-19");
  });
});

describe("seasonalOutcome", () => {
  it("names a move out of DOL's line by what DOL did", () => {
    expect(seasonalOutcome("IN PROCESS", "FULL CERTIFICATION")).toBe("certified");
    expect(seasonalOutcome("ACCEPTED - PENDING RECRUITMENT", "PARTIAL CERTIFICATION")).toBe("certified");
    expect(seasonalOutcome("RFI ISSUED", "DETERMINATION ISSUED")).toBe("wage");
    expect(seasonalOutcome("PENDING CENTER DIRECTOR REVIEW", "CENTER DIRECTOR REVIEW MODIFIED DETERMINATION")).toBe("wage");
    expect(seasonalOutcome("IN PROCESS", "NOR ISSUED")).toBe("denied");
    expect(seasonalOutcome("PENDING APPEAL", "DENIED")).toBe("denied");
    expect(seasonalOutcome("IN PROCESS", "WITHDRAWN")).toBe("withdrawn");
    expect(seasonalOutcome("IN PROCESS", "RETURNED UNPROCESSED")).toBe("other");
  });

  it("counts no move that isn't one out of the line", () => {
    // A certification withdrawn after it was granted, or expiring, was decided before.
    expect(seasonalOutcome("FULL CERTIFICATION", "WITHDRAWN")).toBeNull();
    expect(seasonalOutcome("FULL CERTIFICATION", "FULL CERTIFICATION - EXPIRED")).toBeNull();
    // Still in the line, and a first sighting with nothing before it.
    expect(seasonalOutcome("IN PROCESS", "NOD ISSUED")).toBeNull();
    expect(seasonalOutcome(null, "FULL CERTIFICATION")).toBeNull();
  });
});

describe("seasonalDays", () => {
  it("folds a program's moves into days by the day DOL worked them, job orders never counted", () => {
    const days = seasonalDays(MOVES, "h-2b", "2026-11-30");
    expect(days.map((d) => d.date)).toEqual(["2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30"]);
    expect(days[0]).toEqual({ date: "2026-11-27", total: 205, certified: 38, wage: 167, denied: 0, withdrawn: 0, other: 0 });
    // The weekend: a zero, never a gap.
    expect(days[1]!.total).toBe(0);
    expect(days[3]).toEqual({ date: "2026-11-30", total: 270, certified: 15, wage: 255, denied: 0, withdrawn: 0, other: 0 });
  });

  it("counts all three together, and leaves out what the record runs short in", () => {
    const all = seasonalDays(MOVES, "all", null);
    expect(all.at(-1)).toMatchObject({ date: "2026-11-30", total: 339, certified: 64, wage: 255, denied: 11, withdrawn: 9 });
    const short = seasonalDays(MOVES, "h-2a", null, [{ code: "H-300", from: "2026-10" }]);
    // The 4 filed in November are left out; the 45 filed in September stay.
    expect(short.at(-1)).toMatchObject({ date: "2026-11-30", total: 45, certified: 45 });
  });
});

describe("seasonalReading", () => {
  const days = seasonalDays(MOVES, "h-2b", "2026-11-30");

  it("reads the newest working day the morning pass holds, with the working day before it", () => {
    const r = seasonalReading(days, est("2026-12-01", 5, 50), est("2026-12-01", 9));
    expect(r.last?.date).toBe("2026-11-30");
    expect(r.before?.date).toBe("2026-11-27");
    const text = seasonalReadingText(r);
    expect(text.label).toBe("Decided Nov 30");
    expect(text.value).toBe("270");
    expect(text.note).toBe("15 certified and 255 wage requests decided, read at 5:50 AM ET today.");
    expect(text.before).toBe("Friday, Nov 27: 205");
  });

  it("reads Friday on a Monday morning, the weekend's pass holding no working day", () => {
    const r = seasonalReading(days, est("2026-11-30", 5, 49), est("2026-11-30", 9));
    expect(r.last?.date).toBe("2026-11-27");
    expect(r.before).toBeNull();
  });

  it("says nothing was read when no pass is on record", () => {
    const r = seasonalReading(days, null, est("2026-12-01", 9));
    expect(r.last).toBeNull();
    expect(seasonalReadingText(r).value).toBe("Not read yet");
  });
});

// Filing days by form, as production held them: H-2A applications and job orders before and after DOL began numbering
// each application with its job order's serial.
const filedRow = (d: string, code: string, n: number): FormDayRow => ({ d, code, n });
const FILED: FormDayRow[] = [
  filedRow("2026-08-10", "H-300", 948),
  filedRow("2026-08-10", "JO-A-", 46),
  filedRow("2026-09-10", "H-300", 1252),
  filedRow("2026-09-10", "JO-A-", 252),
  filedRow("2026-10-10", "H-300", 279),
  filedRow("2026-10-10", "JO-A-", 1406),
  filedRow("2026-11-10", "H-300", 146),
  filedRow("2026-11-10", "JO-A-", 3026),
  filedRow("2026-11-10", "H-400", 1061),
  filedRow("2026-11-10", "P-400", 2293),
];

describe("h2aShortFrom", () => {
  it("finds the first month job orders outnumber H-2A applications two to one", () => {
    expect(h2aShortFrom(FILED)).toBe("2026-10");
  });

  it("finds none in a record holding the applications, or in a month with few job orders", () => {
    expect(h2aShortFrom(FILED.filter((r) => r.d < "2026-10-01"))).toBeNull();
    expect(h2aShortFrom([filedRow("2026-11-10", "H-300", 10), filedRow("2026-11-10", "JO-A-", 60)])).toBeNull();
  });
});

describe("programDays and programMonths", () => {
  it("counts a program's forms in the roles asked for, and leaves out what runs short", () => {
    expect(programDays(FILED, "h-2b", ["wage"])).toEqual([["2026-11-10", 2293]]);
    expect(programDays(FILED, "h-2a", ["application"], [{ code: "H-300", from: "2026-10" }])).toEqual([
      ["2026-08-10", 948],
      ["2026-09-10", 1252],
    ]);
    const months = programMonths(FILED, [filedRow("2026-11-10", "H-400", 400)], "h-2b", ["application"]);
    expect(months).toEqual([{ month: "2026-11", total: 1061, pending: 400 }]);
  });
});

describe("programFiledBars", () => {
  it("draws the months H-2A runs short in as gaps, set against nothing", () => {
    const bars = programFiledBars(FILED, [], "h-2a", "month", "2026-12-02", "2026-08", "2026-10");
    expect(bars.map((b) => [b.label, b.total, !!b.gap])).toEqual([
      ["Aug 2026", 948, false],
      ["Sep 2026", 1252, false],
      ["Oct 2026", 0, true],
      ["Nov 2026", 0, true],
    ]);
    expect(bars[2]!.previous).toBeNull();
  });

  it("counts all three's months without the H-2A applications, and says so", () => {
    const bars = programFiledBars(FILED, [], "all", "month", "2026-12-02", "2026-08", "2026-10");
    const nov = bars.find((b) => b.key === "2026-11-01")!;
    expect(nov).toMatchObject({ total: 1061, uncounted: ["H-2A applications"], previous: null, lastYear: null });
    expect(nov.gap).toBeUndefined();
  });

  it("starts at the first month read, never trimming a quiet season as a sliver", () => {
    const quiet = [filedRow("2026-05-10", "H-400", 81), filedRow("2026-06-10", "H-400", 82), filedRow("2026-07-10", "H-400", 3007)];
    const bars = programFiledBars(quiet, [], "h-2b", "month", "2026-12-02", "2026-05", null);
    expect(bars.map((b) => b.label)).toEqual(["May 2026", "Jun 2026", "Jul 2026"]);
  });
});

describe("seasonalWaits and seasonalFlow", () => {
  it("dates each day's wait from the middle filing day, only from 50 decisions or more", () => {
    const rows = [
      move(est("2026-12-01", 5, 48), "P-400", "IN PROCESS", "DETERMINATION ISSUED", 60, "2026-10-29"),
      move(est("2026-12-01", 5, 48), "P-400", "IN PROCESS", "DETERMINATION ISSUED", 40, "2026-10-28"),
      move(est("2026-11-28", 5, 48), "P-500", "IN PROCESS", "DETERMINATION ISSUED", 12, "2026-10-01"),
    ];
    expect(seasonalWaits(rows, "h-2b", "wage")).toEqual([
      { date: "2026-11-30", n: 100, middle: "2026-10-29", from: "2026-10-28", to: "2026-10-29", days: 32 },
    ]);
    // Twelve CW-1 requests say nothing about a wait.
    expect(seasonalWaits(rows, "cw-1", "wage")).toEqual([]);
  });

  it("sets what left the line against what was filed, on the newest working day and the week", () => {
    const days = seasonalDays(MOVES, "h-2b", "2026-11-30");
    const flow = seasonalFlow(days, [["2026-11-27", 100], ["2026-11-30", 300]], "2026-11-30");
    expect(flow?.day).toEqual({ from: "2026-11-30", to: "2026-11-30", out: 270, issued: 270, withdrawn: 0, filed: 300 });
    expect(flow?.week).toMatchObject({ from: "2026-11-27", to: "2026-11-30", out: 475, filed: 400 });
  });
});

describe("the decided lens from DOL's files", () => {
  it("reads what each loaded file covers: its fiscal year to the end of its quarter", () => {
    expect(fileCoverage({ "CW_Disclosure_Data_FY2025_Q3.xlsx": 2574, "CW-1_Disclosure_Data_FY2026_Q4.xlsx": 2372 })).toEqual([
      { start: "2024-10-01", end: "2025-06-30" },
      { start: "2025-10-01", end: "2026-09-30" },
    ]);
    expect(fileCoverage({ "H-2B_Disclosure_Data_FY2027_Q1.xlsx": 1 })).toEqual([{ start: "2026-10-01", end: "2026-12-31" }]);
  });

  // Two years of weekday decisions for a visa, with the October 2025 shutdown's real zeros and nothing past `skip`.
  const weekdays = (from: string, to: string, n: number, skip?: { from: string; to: string }) => {
    const out = [];
    for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86_400_000) {
      const date = new Date(t).toISOString().slice(0, 10);
      const dow = new Date(t).getUTCDay();
      if (dow === 0 || dow === 6 || date.startsWith("2025-10")) continue;
      if (skip && date >= skip.from && date <= skip.to) continue;
      out.push({ date, total: n, certified: n, denied: 0, withdrawn: 0 });
    }
    return out;
  };
  const files = { "X_FY2025_Q4.xlsx": 1, "X_FY2026_Q4.xlsx": 1 };
  const cw1 = {
    visa: "CW-1" as const,
    days: weekdays("2024-10-01", "2026-09-30", 10, { from: "2025-07-01", to: "2025-09-30" }),
    files: { "CW_Disclosure_Data_FY2025_Q3.xlsx": 1, "CW-1_Disclosure_Data_FY2026_Q4.xlsx": 1 },
  };
  const h2b = { visa: "H-2B" as const, days: weekdays("2024-10-01", "2026-09-30", 20), files };

  it("draws the months a visa's files don't cover as gaps, never as nothing decided", () => {
    const bars = fileDecidedBars([cw1], "month");
    const aug = bars.find((b) => b.key === "2025-08-01")!;
    expect(aug).toMatchObject({ gap: true, total: 0, previous: null, lastYear: null });
    // The year after sets itself against nothing the files don't hold.
    expect(bars.find((b) => b.key === "2026-08-01")!.lastYear).toBeNull();
    // The shutdown is a real zero: DOL's files cover it.
    expect(bars.find((b) => b.key === "2025-10-01")).toMatchObject({ total: 0 });
    expect(bars.find((b) => b.key === "2025-10-01")!.gap).toBeUndefined();
  });

  it("sums the visas, naming the one a period lacks, and sets whole periods a year apart", () => {
    const bars = fileDecidedBars([h2b, cw1], "month");
    const aug = bars.find((b) => b.key === "2025-08-01")!;
    expect(aug.uncounted).toEqual(["CW-1 decisions, Aug 2025"]);
    expect(aug.gap).toBeUndefined();
    expect(aug.total).toBe(21 * 20);
    expect(aug.previous).toBeNull();
    const jun = bars.find((b) => b.key === "2026-06-01")!;
    expect(jun.lastYear).toEqual({ label: "Jun 2025", total: 21 * 30 });
    expect(bars.at(-1)!.key).toBe("2026-09-01");
  });
});

describe("a form's waiting filings, stage by stage", () => {
  it("counts each stage from the board's first year and keeps older filings apart, adding up to the whole", () => {
    const got = formStages({ "2023": { "IN PROCESS": 2744 }, "2026": { "NOD ISSUED": 2 }, "2027": { "IN PROCESS": 268, "NOD ISSUED": 60 }, none: { "IN PROCESS": 1 } }, 2025);
    expect(got).toEqual({ stages: [{ status: "IN PROCESS", n: 268 }, { status: "NOD ISSUED", n: 62 }], older: 2745 });
    expect(formStages(undefined, 2025)).toBeNull();
  });
});
