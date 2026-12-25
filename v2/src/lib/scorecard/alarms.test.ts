import { describe, expect, it } from "vitest";

import { scorecardAlarms } from "./alarms";
import type { PredictionRow } from "./score";

const row = (over: Partial<PredictionRow>): PredictionRow => ({
  source: "ours",
  program: "perm",
  model: "decision-pace",
  recordedOn: "2026-10-06",
  predicted: "2026-10-20",
  bandEarly: null,
  bandLate: null,
  decidedOn: null,
  outcome: null,
  ...over,
});

const TODAY = "2026-10-07";

describe("scorecardAlarms", () => {
  it("is quiet on a healthy record, however quiet the day", () => {
    const rows = [
      row({ recordedOn: "2026-10-07" }),
      ...Array.from({ length: 30 }, (_, i) =>
        row({ recordedOn: "2026-09-01", predicted: "2026-09-30", decidedOn: `2026-10-0${1 + (i % 6)}`, outcome: "CERTIFIED" }),
      ),
    ];
    expect(scorecardAlarms(rows, TODAY)).toEqual([]);
  });

  it("says when recording stopped", () => {
    const got = scorecardAlarms([row({ recordedOn: "2026-10-01" })], TODAY);
    expect(got).toEqual([
      "PERM decision dates: nothing recorded since 2026-10-01. The daily scorecard run may be failing.",
    ]);
  });

  it("raises nothing for a bulletin State hasn't published yet", () => {
    // December 2026's bulletin still "Coming Soon" on Nov 20, November's graded Oct 22. Nobody here can act on State
    // being late, and a stopped bulletin read has its own alarm (the browser timer's heartbeat), so a late bulletin
    // is a plain line in the morning report's data section, never an alarm.
    const open = row({ program: "bulletin", model: "archive-capture-days", recordedOn: "2026-11-08", predicted: "2026-11-12", decidedOn: null, outcome: null });
    const graded = row({ program: "bulletin", model: "archive-capture-days", recordedOn: "2026-10-11", predicted: "2026-10-14", decidedOn: "2026-10-22", outcome: "PUBLISHED" });
    expect(scorecardAlarms([open, graded], "2026-11-20")).toEqual([]);
    expect(scorecardAlarms([open, graded], "2026-12-05")).toEqual([]);
  });

  it("waits out the visa bulletin's monthly quiet, then says a whole window went unrecorded", () => {
    // Recorded only in the run-up to each bulletin (Oct 8 to 11 for November 2026).
    // Graded when November's bulletin appeared (Oct 22), so only the recording gap is under test here.
    const bulletin = row({ program: "bulletin", model: "archive-capture-days", recordedOn: "2026-10-11", predicted: "2026-10-14", decidedOn: "2026-10-22", outcome: "PUBLISHED" });
    expect(scorecardAlarms([bulletin], "2026-10-15")).toEqual([]);
    expect(scorecardAlarms([bulletin], "2026-11-10")).toEqual([]);
    expect(scorecardAlarms([bulletin], "2026-11-25").join(" ")).toContain("Visa bulletin release days: nothing recorded since 2026-10-11");
  });

  it("says when grades stopped while dates were due", () => {
    const rows = [
      row({ recordedOn: "2026-10-07" }),
      ...Array.from({ length: 12 }, () => row({ program: "pwd", recordedOn: "2026-10-07", predicted: "2026-09-15" })),
    ];
    const got = scorecardAlarms(rows, TODAY);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatch(/^Wage-request dates: no case graded yet, though 12 predicted dates passed/);
  });

  it("stays quiet when fewer dates are due than the floor", () => {
    const rows = Array.from({ length: 5 }, () => row({ recordedOn: "2026-10-07", predicted: "2026-09-15" }));
    expect(scorecardAlarms(rows, TODAY)).toEqual([]);
  });

  it("says when the recent miss is over twice the record's and a week worse", () => {
    const steady = Array.from({ length: 30 }, () =>
      row({ recordedOn: "2026-10-07", predicted: "2026-08-01", decidedOn: "2026-08-04", outcome: "CERTIFIED" }),
    );
    const bad = Array.from({ length: 12 }, () =>
      row({ recordedOn: "2026-10-07", predicted: "2026-09-10", decidedOn: "2026-10-01", outcome: "CERTIFIED" }),
    );
    const got = scorecardAlarms([...steady, ...bad], TODAY);
    expect(got).toEqual([
      "PERM decision dates: the last 14 days' typical miss is 21 days on 12 cases, against 3 over the whole record.",
    ]);
  });

  it("grades H-2A, H-2B and CW-1 on certifications only, so a rejection is not a grade", () => {
    const rows = Array.from({ length: 12 }, () =>
      row({ program: "seasonal", recordedOn: "2026-10-07", predicted: "2026-09-15", decidedOn: "2026-09-20", outcome: "NOR ISSUED" }),
    );
    expect(scorecardAlarms(rows, TODAY)[0]).toMatch(/^H-2A, H-2B and CW-1 dates: no case graded yet/);
  });

  const h2a = (recordedOn: string, missDays: number, decided = true, model = "H-2A-filed") =>
    row({
      program: "seasonal", model, recordedOn, predicted: "2026-09-10",
      decidedOn: decided ? `2026-09-${10 + missDays}` : null, outcome: decided ? "CERTIFICATION" : null,
    });
  const many = (n: number, of: () => PredictionRow) => Array.from({ length: n }, of);
  const later = many(1, () => h2a("2026-10-06", 0, false));

  it("doesn't judge H-2A on DOL's fastest cases while the rest are undecided", () => {
    const early = [...many(40, () => h2a("2026-08-01", 1)), ...many(12, () => h2a("2026-09-28", 20)), ...many(30, () => h2a("2026-09-28", 0, false))];
    expect(scorecardAlarms([...early, ...later], TODAY)).toEqual([]);
  });

  it("waits when the whole is nearly decided but its newest fortnight isn't", () => {
    const rows = [...many(200, () => h2a("2026-08-01", 1)), ...many(12, () => h2a("2026-09-28", 20)), ...many(5, () => h2a("2026-09-28", 0, false))];
    expect(scorecardAlarms([...rows, ...later], TODAY)).toEqual([]);
  });

  it("says when a method's newest finished recordings missed by far more, and never of the retired rule", () => {
    const rows = (model?: string) => [...many(40, () => h2a("2026-08-01", 1, true, model)), ...many(12, () => h2a("2026-09-28", 20, true, model))];
    expect(scorecardAlarms([...rows(), h2a("2026-10-06", 20)], TODAY)).toEqual([
      "H-2A-filed dates: those recorded in the 14 days to 2026-10-06 missed by 20 days on 13 cases, against 1 over every finished recording.",
    ]);
    expect(scorecardAlarms([...rows("H-2A-start-first-rule"), h2a("2026-10-06", 20)], TODAY)).toEqual([]);
  });

  it("says when a weekly backtest went stale, and not before", () => {
    const at = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
    expect(
      scorecardAlarms([], TODAY, [
        { label: "The weekly PERM backtest", computedAt: at("2026-09-25") },
        { label: "The weekly H-2A, H-2B and CW-1 backtest", computedAt: at("2026-10-05") },
        { label: "The weekly wage-request backtest", computedAt: null },
      ]),
    ).toEqual(["The weekly PERM backtest last ran 12 days ago, but it runs weekly."]);
  });

  it("holds a nightly test to its own clock", () => {
    const at = (d: string) => Date.parse(`${d}T12:00:00Z`);
    const nightly = (d: string) => [{ label: "The nightly PERM backtest", computedAt: at(d), everyDays: 1 }];
    expect(scorecardAlarms([], "2026-10-08", nightly("2026-10-05"))).toEqual([]);
    expect(scorecardAlarms([], "2026-10-08", nightly("2026-10-04"))).toEqual([
      "The nightly PERM backtest last ran 4 days ago, but it runs every night.",
    ]);
  });
});
