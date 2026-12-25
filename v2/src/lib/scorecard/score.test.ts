import { describe, expect, it } from "vitest";

import {
  H2A_START_FIRST_RULE,
  byMonthAndLead,
  completeGrades,
  grade,
  headToHead,
  horizonOf,
  isGradedOutcome,
  leftLineAfter,
  pick,
  rngFor,
  seasonalModel,
  summarise,
  summariseCell,
  type PredictionRow,
  PACE_MODEL,
  storedModel,
  withoutPace,
} from "./score";

const row = (over: Partial<PredictionRow>): PredictionRow => ({
  source: "ours",
  program: "perm",
  model: "decision-pace",
  recordedOn: "2026-09-01",
  predicted: "2026-09-20",
  bandEarly: "2026-09-15",
  bandLate: "2026-09-30",
  decidedOn: null,
  outcome: null,
  ...over,
});

describe("grade", () => {
  it("is decided minus predicted: positive means DOL was later", () => {
    expect(grade(row({}), "2026-09-25").errorDays).toBe(5);
    expect(grade(row({}), "2026-09-10").errorDays).toBe(-10);
  });

  it("checks the band inclusively, and says null when there is none", () => {
    expect(grade(row({}), "2026-09-15").inBand).toBe(true);
    expect(grade(row({}), "2026-10-01").inBand).toBe(false);
    expect(grade(row({ bandEarly: null, bandLate: null }), "2026-09-20").inBand).toBeNull();
  });
});

describe("byMonthAndLead", () => {
  it("cuts our own dates by the month recorded and the distance ahead, newest month first", () => {
    const cuts = byMonthAndLead(
      [
        row({ decidedOn: "2026-09-25", outcome: "CERTIFIED" }),
        row({ recordedOn: "2026-10-02", predicted: "2026-12-20" }),
        row({ recordedOn: "2026-10-02", predicted: "2026-10-12", decidedOn: "2026-10-10", outcome: "CERTIFIED" }),
        row({ source: "rival-a" }),
        row({ program: "pwd" }),
      ],
      "2026-11-01",
      "perm",
    );
    expect(cuts.map((c) => [c.month, c.horizon, c.cell.recorded, c.cell.typicalMissDays])).toEqual([
      ["2026-10", "0-30", 1, 2],
      ["2026-10", "31-90", 1, null],
      ["2026-09", "0-30", 1, 5],
    ]);
  });
});

describe("horizonOf", () => {
  it("buckets by days from recording to the predicted date", () => {
    expect(horizonOf("2026-09-01", "2026-09-30")).toBe("0-30");
    expect(horizonOf("2026-09-01", "2026-11-15")).toBe("31-90");
    expect(horizonOf("2026-09-01", "2027-01-15")).toBe("91-180");
    expect(horizonOf("2026-09-01", "2027-06-01")).toBe("181+");
  });
});

describe("withdrawals are recorded, never graded", () => {
  it("does not treat a withdrawal as a decision", () => {
    expect(isGradedOutcome("WITHDRAWN")).toBe(false);
    expect(isGradedOutcome("CERTIFIED")).toBe(true);
    expect(isGradedOutcome("DENIED")).toBe(true);
    const c = summariseCell([row({ decidedOn: "2026-09-02", outcome: "WITHDRAWN" })], "2026-12-01");
    expect(c.graded).toBe(0);
    expect(c.settled).toBe(0);
  });
});

describe("summariseCell", () => {
  it("reports the typical miss as the median absolute error, and the bias signed", () => {
    const rows = [
      row({ decidedOn: "2026-09-22", outcome: "CERTIFIED" }), // +2
      row({ decidedOn: "2026-09-30", outcome: "CERTIFIED" }), // +10
      row({ decidedOn: "2026-09-14", outcome: "DENIED" }), //   -6
    ];
    const c = summariseCell(rows, "2026-10-01");
    expect(c.graded).toBe(3);
    expect(c.typicalMissDays).toBe(6);
    expect(c.biasDays).toBe(2);
    expect(c.inBandShare).toBeCloseTo(2 / 3);
    expect(c.within14Share).toBe(1);
  });

  it("counts a still-pending case as a miss once its date is long past (no survivorship)", () => {
    const rows = [
      row({ predicted: "2026-08-01", decidedOn: "2026-08-05", outcome: "CERTIFIED" }),
      row({ predicted: "2026-08-01" }), // never decided
    ];
    const c = summariseCell(rows, "2026-10-01");
    expect(c.settled).toBe(2);
    expect(c.settledHitShare).toBe(0.5);
    // Graded-only error would say "perfect"; the settled figure says half.
    expect(c.typicalMissDays).toBe(4);
  });

  it("counts a case still pending past its date at the days it is already late", () => {
    // Predicted Sep 20, Sep 25 and Oct 5; on Oct 1 the first two are still
    // pending, so they are at least 11 and 6 days late. The third's date is
    // ahead, so it says nothing yet.
    const rows = [
      row({ predicted: "2026-09-20" }),
      row({ predicted: "2026-09-25" }),
      row({ predicted: "2026-10-05" }),
      row({ predicted: "2026-09-28", decidedOn: "2026-09-26", outcome: "CERTIFIED" }), // -2
    ];
    const c = summariseCell(rows, "2026-10-01");
    expect(c.overdue).toBe(2);
    expect(c.overdueDays).toBe(9); // median of 11 and 6, rounded
    // Decided-only, the method looks 2 days early. Counting what is already
    // late, it runs at least 6 days late: a floor that only rises.
    expect(c.biasDays).toBe(-2);
    expect(c.missAtLeastDays).toBe(6);
    expect(c.biasAtLeastDays).toBe(6);
    expect(c.missAtLeastDays!).toBeGreaterThanOrEqual(c.typicalMissDays!);
  });

  it("leaves withdrawals out of the overdue count", () => {
    const c = summariseCell([row({ predicted: "2026-09-01", decidedOn: "2026-09-03", outcome: "WITHDRAWN" })], "2026-10-01");
    expect(c.overdue).toBe(0);
    expect(c.missAtLeastDays).toBeNull();
  });

  it("does not settle a prediction whose date is recent", () => {
    const c = summariseCell([row({ predicted: "2026-09-25" })], "2026-10-01");
    expect(c.settled).toBe(0);
    expect(c.settledHitShare).toBeNull();
  });
});

describe("summarise", () => {
  it("splits by source, model and horizon, and keeps programs apart", () => {
    const rows = [
      row({ decidedOn: "2026-09-21", outcome: "CERTIFIED" }),
      row({ source: "rival-a", model: "rival", decidedOn: "2026-09-21", outcome: "CERTIFIED", predicted: "2026-09-10", bandEarly: null, bandLate: null }),
      row({ program: "pwd", model: "pwd-queue" }),
    ];
    const s = summarise(rows, "2026-10-01");
    expect(Object.keys(s.bySource).sort()).toEqual(["ours", "rival-a"]);
    expect(s.bySource.ours!.byModel["decision-pace"]!.graded).toBe(1);
    expect(s.bySource["rival-a"]!.all.biasDays).toBe(11);
    expect(s.bySource.ours!.byHorizon["0-30"]!.recorded).toBe(1);
    expect(s.since).toBe("2026-09-01");
    expect(summarise(rows, "2026-10-01", "pwd").bySource.ours!.all.recorded).toBe(1);
  });

  it("reads the current methods apart from the retired ones, without dropping a retired grade", () => {
    // A retired method's big miss beside the current method's small one: the
    // figure about today's dates must not carry the retired miss (Oct 15 2026).
    const rows = [
      row({ model: "decision-pace", predicted: "2026-09-20", decidedOn: "2026-09-18", outcome: "CERTIFIED" }),
      row({ model: "dol-average", predicted: "2026-09-30", decidedOn: "2026-09-10", outcome: "CERTIFIED" }),
    ];
    const s = summarise(rows, "2026-10-01", "perm", (m) => m !== "dol-average");
    const ours = s.bySource.ours!;
    expect(ours.all.graded).toBe(2);
    expect(ours.current!.graded).toBe(1);
    expect(ours.current!.typicalMissDays).toBe(2);
    expect(ours.currentByHorizon!["0-30"]!.graded).toBe(1);
    expect(ours.byModel["dol-average"]!.typicalMissDays).toBe(20);
    // Without the test, the summary says nothing about "current".
    expect(summarise(rows, "2026-10-01").bySource.ours!.current).toBeUndefined();
  });
});

describe("the sample", () => {
  it("is reproducible from its seed and draws without replacement", () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    const a = pick(items, 10, rngFor("2026-09-26"));
    const b = pick(items, 10, rngFor("2026-09-26"));
    const c = pick(items, 10, rngFor("2026-09-27"));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(new Set(a).size).toBe(10);
    expect(pick([1, 2], 5, rngFor("x"))).toHaveLength(2);
  });
});

describe("headToHead", () => {
  const r = (over: Partial<PredictionRow> & { caseNumber: string }) => ({ ...row(over), caseNumber: over.caseNumber });

  it("compares a rival with ours only on the cases both predicted that day", () => {
    const rows = [
      r({ caseNumber: "G-1", predicted: "2026-09-10", decidedOn: "2026-09-12", outcome: "CERTIFIED" }), // ours off 2
      r({ caseNumber: "G-1", source: "rival-a", model: "rival", predicted: "2026-09-01", decidedOn: "2026-09-12", outcome: "CERTIFIED" }), // off 11
      r({ caseNumber: "G-2", source: "rival-a", model: "rival", predicted: "2026-09-12", decidedOn: "2026-09-12", outcome: "CERTIFIED" }), // no ours: not shared
    ];
    const h = headToHead(rows, "2026-10-01")["rival-a"]!;
    expect(h.shared).toBe(1);
    expect(h.decided).toBe(1);
    expect(h.oursTypicalDays).toBe(2);
    expect(h.rivalTypicalDays).toBe(11);
    expect(h.oursCloser).toBe(1);
    expect(h.rivalCloser).toBe(0);
  });

  it("sets a wage-request rival against our wage-request dates only, never a PERM one of the same number", () => {
    const rows = [
      r({ caseNumber: "P-1", program: "pwd", model: "pwd-workday", predicted: "2026-11-20", decidedOn: "2026-11-21", outcome: "DETERMINATION ISSUED" }), // off 1
      r({ caseNumber: "P-1", program: "pwd", source: "rival-d", model: "rival-pwd-range", predicted: "2026-11-28", decidedOn: "2026-11-21", outcome: "DETERMINATION ISSUED" }), // off 7
      r({ caseNumber: "P-1", predicted: "2026-12-30" }), // a PERM row under the same number: never its pair
    ];
    const h = headToHead(rows, "2026-12-01")["rival-d"]!;
    expect(h.shared).toBe(1);
    expect(h.oursTypicalDays).toBe(1);
    expect(h.rivalTypicalDays).toBe(7);
    expect(h.oursCloser).toBe(1);
  });

  it("counts one morning's decisions once, for the side closer on more of them", () => {
    const pair = (n: string, ours: string, rival: string, decidedOn: string) => [
      r({ caseNumber: n, predicted: ours, decidedOn, outcome: "CERTIFIED" }),
      r({ caseNumber: n, source: "rival-b", model: "rival", predicted: rival, decidedOn, outcome: "CERTIFIED" }),
    ];
    const rows = [
      ...pair("G-1", "2026-09-20", "2026-09-10", "2026-09-21"),
      ...pair("G-2", "2026-09-20", "2026-09-10", "2026-09-21"),
      ...pair("G-3", "2026-09-10", "2026-09-20", "2026-09-21"),
      ...pair("G-4", "2026-09-10", "2026-09-20", "2026-09-22"),
    ];
    const h = headToHead(rows, "2026-10-01")["rival-b"]!;
    expect([h.oursCloser, h.rivalCloser]).toEqual([2, 2]);
    expect([h.oursMornings, h.rivalMornings]).toEqual([1, 1]);
  });

  it("settles a case still waiting past both dates in favour of the later one", () => {
    const rows = [
      r({ caseNumber: "G-3", predicted: "2026-09-20" }),
      r({ caseNumber: "G-3", source: "rival-b", model: "rival", predicted: "2026-09-05" }),
    ];
    const h = headToHead(rows, "2026-10-01")["rival-b"]!;
    expect(h.settledWhileWaiting).toBe(1);
    expect(h.oursCloser).toBe(1);
    expect(h.decided).toBe(0);
  });

  it("settles a waiting case once today is past the midpoint of the two dates", () => {
    // Sep 5 and Oct 20 meet at Sep 27-28. DOL decides on Oct 1 or later, which
    // is nearer Oct 20 whatever day it is, so the later date has already won.
    const rows = [
      r({ caseNumber: "G-4", predicted: "2026-10-20" }),
      r({ caseNumber: "G-4", source: "rival-b", model: "rival", predicted: "2026-09-05" }),
    ];
    const h = headToHead(rows, "2026-10-01")["rival-b"]!;
    expect(h.shared).toBe(1);
    expect(h.settledWhileWaiting).toBe(1);
    expect(h.oursCloser).toBe(1);
  });

  it("settles a waiting case for the rival when the rival's date is the later one", () => {
    const rows = [
      r({ caseNumber: "G-5", predicted: "2026-09-05" }),
      r({ caseNumber: "G-5", source: "rival-b", model: "rival", predicted: "2026-10-20" }),
    ];
    const h = headToHead(rows, "2026-10-01")["rival-b"]!;
    expect(h.rivalCloser).toBe(1);
    expect(h.oursCloser).toBe(0);
  });

  it("calls the same date on a waiting case a tie once it has passed", () => {
    const rows = [
      r({ caseNumber: "G-6", predicted: "2026-09-20" }),
      r({ caseNumber: "G-6", source: "rival-b", model: "rival", predicted: "2026-09-20" }),
    ];
    const h = headToHead(rows, "2026-10-01")["rival-b"]!;
    expect(h.ties).toBe(1);
    expect(h.oursCloser + h.rivalCloser).toBe(0);
  });

  it("leaves a waiting case alone while the earlier date can still win", () => {
    // Sep 25 and Oct 20 meet at Oct 7-8: a decision on Oct 2 would favour Sep 25.
    const rows = [
      r({ caseNumber: "G-4", predicted: "2026-10-20" }),
      r({ caseNumber: "G-4", source: "rival-b", model: "rival", predicted: "2026-09-25" }),
    ];
    const h = headToHead(rows, "2026-10-01")["rival-b"]!;
    expect(h.oursCloser + h.rivalCloser + h.ties).toBe(0);
  });

  it("does not settle on the midpoint day itself, where a decision today would tie", () => {
    const rows = [
      r({ caseNumber: "G-9", predicted: "2026-10-11" }),
      r({ caseNumber: "G-9", source: "rival-b", model: "rival", predicted: "2026-09-21" }),
    ];
    const h = headToHead(rows, "2026-10-01")["rival-b"]!;
    expect(h.oursCloser + h.rivalCloser + h.ties).toBe(0);
  });

  it("splits the comparison by the kind of case our method dated", () => {
    const rows = [
      r({ caseNumber: "W-1", model: "decision-pace", predicted: "2026-09-10", decidedOn: "2026-09-11", outcome: "CERTIFIED" }),
      r({ caseNumber: "W-1", source: "rival-a", model: "rival", predicted: "2026-09-01", decidedOn: "2026-09-11", outcome: "CERTIFIED" }),
      r({ caseNumber: "P-1", model: "stragglers", predicted: "2026-09-20", decidedOn: "2026-09-08", outcome: "CERTIFIED" }),
      r({ caseNumber: "P-1", source: "rival-a", model: "rival", predicted: "2026-09-07", decidedOn: "2026-09-08", outcome: "CERTIFIED" }),
      r({ caseNumber: "P-2", model: "dol-average", predicted: "2026-09-30", decidedOn: "2026-09-02", outcome: "CERTIFIED" }),
      r({ caseNumber: "P-2", source: "rival-a", model: "rival", predicted: "2026-09-01", decidedOn: "2026-09-02", outcome: "CERTIFIED" }),
    ];
    const h = headToHead(rows, "2026-10-01")["rival-a"]!;
    expect(h.byKind?.working).toMatchObject({ shared: 1, oursCloser: 1, rivalCloser: 0 });
    expect(h.byKind?.passed).toMatchObject({ shared: 2, oursCloser: 0, rivalCloser: 2 });
    expect(h.oursCloser).toBe(1);
    expect(h.rivalCloser).toBe(2);
  });

  it("gives each side a floor on its miss, counting waiting cases at the days they are late", () => {
    const rows = [
      // decided: ours 2 off, rival 9 off
      r({ caseNumber: "F-1", predicted: "2026-09-10", decidedOn: "2026-09-12", outcome: "CERTIFIED" }),
      r({ caseNumber: "F-1", source: "rival-a", model: "rival", predicted: "2026-09-03", decidedOn: "2026-09-12", outcome: "CERTIFIED" }),
      // waiting: ours not due yet (0 so far), rival 20 days late by Oct 1
      r({ caseNumber: "F-2", predicted: "2026-10-05" }),
      r({ caseNumber: "F-2", source: "rival-a", model: "rival", predicted: "2026-09-11" }),
      // waiting, neither side due: says nothing yet
      r({ caseNumber: "F-3", predicted: "2026-10-09" }),
      r({ caseNumber: "F-3", source: "rival-a", model: "rival", predicted: "2026-10-08" }),
    ];
    const h = headToHead(rows, "2026-10-01")["rival-a"]!;
    expect(h.floorCases).toBe(2);
    expect(h.oursAtLeastDays).toBe(1); // median of 2 and 0
    expect(h.rivalAtLeastDays).toBe(15); // median of 9 and 20, rounded
  });

  it("counts the shared cases still waiting past each side's own date", () => {
    const rows = [
      r({ caseNumber: "G-6", predicted: "2026-10-20" }), // ours still ahead
      r({ caseNumber: "G-6", source: "rival-a", model: "rival", predicted: "2026-09-25" }), // theirs passed
      r({ caseNumber: "G-7", predicted: "2026-09-28" }),
      r({ caseNumber: "G-7", source: "rival-a", model: "rival", predicted: "2026-09-27" }), // both passed
      r({ caseNumber: "G-8", predicted: "2026-09-10", decidedOn: "2026-09-12", outcome: "CERTIFIED" }),
      r({ caseNumber: "G-8", source: "rival-a", model: "rival", predicted: "2026-09-01", decidedOn: "2026-09-12", outcome: "CERTIFIED" }), // decided: not waiting
    ];
    const h = headToHead(rows, "2026-10-01")["rival-a"]!;
    expect(h.rivalLateWaiting).toBe(2);
    expect(h.oursLateWaiting).toBe(1);
  });

  it("never grades a withdrawal", () => {
    const rows = [
      r({ caseNumber: "G-5", predicted: "2026-09-10", decidedOn: "2026-09-11", outcome: "WITHDRAWN" }),
      r({ caseNumber: "G-5", source: "rival-c", model: "rival-method", predicted: "2026-09-01", decidedOn: "2026-09-11", outcome: "WITHDRAWN" }),
    ];
    const h = headToHead(rows, "2026-10-01")["rival-c"]!;
    expect(h.shared).toBe(1);
    expect(h.decided + h.oursCloser + h.rivalCloser).toBe(0);
  });
});

describe("dates made without the measured pace", () => {
  const rows = [
    row({ model: PACE_MODEL, predicted: "2026-09-20", decidedOn: "2026-09-21", outcome: "CERTIFIED" }),
    row({ model: storedModel("queue-advance"), predicted: "2026-09-10", decidedOn: "2026-09-21", outcome: "CERTIFIED" }),
    row({ model: storedModel("dol-average"), predicted: "2026-09-30" }),
  ];

  it("have a cell of their own and stay in the total", () => {
    const ours = summarise(rows, "2026-10-01", "perm", () => true).bySource.ours!;
    expect(ours.withoutPace).toMatchObject({ recorded: 2, graded: 1, typicalMissDays: 11 });
    expect(ours.current!.recorded).toBe(3);
  });

  it("have no cell when every date used the pace", () => {
    expect(summarise(rows.slice(0, 1), "2026-10-01").bySource.ours!.withoutPace).toBeUndefined();
  });

  it("are never the RFI clock's, the stragglers' or a retired method's", () => {
    expect(["rfi-clock", "stragglers", "dol-average", "decision-pace", PACE_MODEL].filter(withoutPace)).toEqual([]);
  });
});

describe("storedModel", () => {
  it("stores the main method's current dates under their own name, and every other method as it is", () => {
    expect(storedModel("decision-pace")).toBe(PACE_MODEL);
    // Each retired version keeps its own name, so the new rule's grades start clean.
    expect(PACE_MODEL).not.toBe("decision-pace");
    expect(PACE_MODEL).not.toBe("decision-pace-calendar");
    // DOL's average is retired as a method; today it only stands in for a missing pace, so it can't share the old name.
    expect(storedModel("dol-average")).toBe("dol-average-without-pace");
    expect(storedModel("rfi-clock")).toBe("rfi-clock");
    expect(storedModel("stragglers")).toBe("stragglers");
  });
});

describe("normal processing and exceptions, scored apart", () => {
  const at = (iso: string) => Date.parse(iso);
  const decided = row({ decidedOn: "2026-10-20", outcome: "CERTIFIED" });

  it("reads a case as an exception only when it left the line after its date was written and by its decision", () => {
    expect(leftLineAfter(decided, [at("2026-09-15T09:00:00Z")])).toBe(true);
    expect(leftLineAfter(decided, [at("2026-08-30T09:00:00Z")])).toBe(false);
    // The run writes at 12:00 UTC: that morning's sweep was already in the date, that evening's wasn't.
    expect(leftLineAfter(decided, [at("2026-09-01T09:00:00Z")])).toBe(false);
    expect(leftLineAfter(decided, [at("2026-09-01T22:00:00Z")])).toBe(true);
    // An appeal opened after the denial that graded it is no part of the wait.
    expect(leftLineAfter(decided, [at("2026-11-02T15:00:00Z")])).toBe(false);
    expect(leftLineAfter(row({}), [at("2026-11-02T15:00:00Z")])).toBe(true);
    expect(leftLineAfter(row({}), undefined)).toBe(false);
  });

  it("splits the current methods' rows in three that add up, a date made at an RFI apart from one the RFI broke", () => {
    const rows = [
      row({ decidedOn: "2026-09-22", outcome: "CERTIFIED", leftLine: false }),
      row({ decidedOn: "2026-12-20", outcome: "CERTIFIED", leftLine: true }),
      row({ model: "rfi-clock", leftLine: false }),
      row({ model: "retired", leftLine: false }),
    ];
    const ours = summarise(rows, "2026-12-23", "perm", (m) => m !== "retired").bySource.ours!;
    expect(ours.normal).toMatchObject({ recorded: 1, graded: 1, typicalMissDays: 2 });
    expect(ours.exceptions).toMatchObject({ recorded: 1, graded: 1, typicalMissDays: 91 });
    expect(ours.atRfi).toMatchObject({ recorded: 1, graded: 0, overdue: 1 });
    expect(ours.normal!.recorded + ours.exceptions!.recorded + ours.atRfi!.recorded).toBe(ours.current!.recorded);
    expect(ours.current!.graded).toBe(2);
  });

  it("splits nothing when the status record wasn't read", () => {
    const ours = summarise([row({})], "2026-12-23", "perm", () => true).bySource.ours!;
    expect(ours.normal).toBeUndefined();
    expect(ours.exceptions).toBeUndefined();
  });
});

describe("completeGrades: an H-2A, H-2B or CW-1 method is read once its slow cases are decided too", () => {
  const row = (recordedOn: string, decidedOn: string | null, outcome: string | null = decidedOn && "FULL CERTIFICATION"): PredictionRow => ({
    source: "ours", program: "seasonal", model: "H-2A-filed", recordedOn, predicted: "2026-11-10", bandEarly: "2026-11-05", bandLate: "2026-11-15", decidedOn, outcome,
  });
  const many = (n: number, r: PredictionRow) => Array.from({ length: n }, () => r);

  it("stops at the last day with at most one in twenty undecided, whole days only", () => {
    const first = [...many(19, row("2026-10-08", "2026-11-12")), row("2026-10-08", null)];
    const quick = [...many(10, row("2026-10-20", "2026-10-25")), ...many(10, row("2026-10-20", null))];
    expect(completeGrades([...quick, ...first])).toEqual({ through: "2026-10-08", recorded: 20, graded: 19, typicalMissDays: 2, inBandShare: 1 });
    expect(completeGrades([...first, row("2026-10-08", null)])).toEqual({ through: null, recorded: 0, graded: 0, typicalMissDays: null, inBandShare: null });
  });

  it("counts a withdrawal or a denial as finished, and grades neither", () => {
    expect(completeGrades([row("2026-10-08", "2026-10-12", "WITHDRAWN"), row("2026-10-08", "2026-10-12", "DENIED"), row("2026-10-08", "2026-10-30")]))
      .toMatchObject({ recorded: 3, graded: 1, inBandShare: 0 });
  });

  it("is on the seasonal methods alone", () => {
    const rows = [row("2026-10-08", "2026-11-12")];
    expect(summarise(rows, "2026-12-01", "seasonal").bySource.ours!.byModel["H-2A-filed"]!.complete?.graded).toBe(1);
    expect(summarise(rows.map((r) => ({ ...r, program: "pwd" as const })), "2026-12-01", "pwd").bySource.ours!.byModel["H-2A-filed"]!.complete).toBeUndefined();
  });
});

describe("seasonalModel", () => {
  it("keeps the first H-2A rule's dates apart to its last day, October 15, 2026", () => {
    expect(seasonalModel("H-2A-start", "2026-10-15")).toBe(H2A_START_FIRST_RULE);
    expect(seasonalModel("H-2A-start", "2026-10-16")).toBe("H-2A-start");
    expect(seasonalModel("H-2A-filed", "2026-10-08")).toBe("H-2A-filed");
  });
});
