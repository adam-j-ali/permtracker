import { describe, expect, it } from "vitest";

import { myTimeline } from "../timeline";

const TODAY = "2026-12-09";

describe("a person's own road, laid out by date", () => {
  it("draws each step from filed to decided, the open one up to today, and spans first date to today", () => {
    const t = myTimeline({ caseBasis: "employment", ebCategory: "EB-2", pwdFilingDate: "2025-10-06", pwdDeterminationDate: "2026-01-21", eta9089FilingDate: "2026-04-14" }, TODAY);
    expect(t.from).toBe("2025-10-01");
    expect(t.months[0]).toBe("2025-10");
    expect(t.months.at(-1)).toBe("2027-02");
    const pwd = t.rows.find((r) => r.key === "pwd")!;
    expect(pwd.bar).toEqual({ start: "2025-10-06", end: "2026-01-21", open: false });
    const perm = t.rows.find((r) => r.key === "perm")!;
    expect(perm.bar).toEqual({ start: "2026-04-14", end: TODAY, open: true });
    expect(t.rows.find((r) => r.key === "petition")!.bar).toBeNull();
  });

  it("never runs a finished step's bar to today when its closing day isn't saved; its filing shows as a date", () => {
    // PERM filed, no certification saved, and the I-140 already under way: PERM is done, not 200-odd days "so far".
    const t = myTimeline({ caseBasis: "employment", ebCategory: "EB-3", eta9089FilingDate: "2026-05-28", i140FilingDate: "2026-11-02" }, TODAY);
    const perm = t.rows.find((r) => r.key === "perm")!;
    expect(perm.state).toBe("done");
    expect(perm.bar).toBeNull();
    expect(perm.marks.map((m) => m.date)).toContain("2026-05-28");
  });

  it("ends an asylum claim on the day it was decided, by the office or a judge, and runs on after a referral or a remand", () => {
    const asylum = (more: Record<string, string>) => {
      const t = myTimeline({ caseBasis: "asylum", i589FilingDate: "2024-03-01", ...more }, TODAY);
      return t.rows.find((r) => r.key === "asylum")!;
    };
    const absentia = { asylumJudgeDecisionDate: "2026-11-10", judgeOutcome: "absentia" };
    expect(asylum({ asylumDecisionDate: "2025-05-01" }).bar).toEqual({ start: "2024-03-01", end: "2025-05-01", open: false });
    expect(asylum(absentia)).toMatchObject({ state: "stopped", bar: { end: "2026-11-10", open: false } });
    const referred = asylum({ asylumDecisionDate: "2025-05-01", asylumOfficeOutcome: "referred" });
    expect(referred.bar).toEqual({ start: "2024-03-01", end: TODAY, open: true });
    expect(referred.marks).toEqual([{ label: "Referred to a judge", date: "2025-05-01" }]);
    expect(asylum({ ...absentia, asylumRemandDate: "2026-12-01" }).bar).toEqual({ start: "2024-03-01", end: TODAY, open: true });
  });

  it("marks appointments on their step and lists every dated event in order", () => {
    const t = myTimeline(
      { caseBasis: "employment", ebCategory: "EB-3-professional", greenCardPath: "adjustment", i140ApprovalDate: "2026-05-01", i485FilingDate: "2026-06-01", i485BiometricsDate: "2026-07-10", i485InterviewDate: "2027-01-15" },
      TODAY,
    );
    const i485 = t.rows.find((r) => r.key === "adjustment")!;
    expect(i485.marks.map((m) => m.label)).toEqual(["Fingerprints", "Interview"]);
    expect(t.events.map((e) => e.date)).toEqual(["2026-05-01", "2026-06-01", "2026-07-10", "2027-01-15"]);
    // An appointment ahead of today stretches the span to show it.
    expect(t.months.at(-1)! >= "2027-01").toBe(true);
    expect(t.events.find((e) => e.date === "2027-01-15")).toMatchObject({ ahead: true });
  });

  it("has nothing to draw with no dates, and says so through an empty event list", () => {
    const t = myTimeline({ caseBasis: "employment", ebCategory: "EB-2" }, TODAY);
    expect(t.events).toEqual([]);
    expect(t.rows.every((r) => r.bar === null)).toBe(true);
  });

  it("marks each notice from the person's own USCIS account on its form's step, beside the dates, labelled as theirs", () => {
    const t = myTimeline(
      {
        caseBasis: "employment",
        ebCategory: "EB-2",
        greenCardPath: "adjustment",
        i140ApprovalDate: "2026-05-01",
        i485FilingDate: "2026-06-01",
        accountNotices: [
          { on: "2026-06-19", title: "Appointment Scheduled", form: "I-485" },
          { on: "2026-08-01", title: "I-765 C09 Standalone Approval", form: "I-765" },
          { on: "2026-04-02", title: "Approval Notice", form: "I-140" },
          { on: "2026-09-09", title: "Something Else", form: "N-400" },
        ],
      },
      TODAY,
    );
    expect(t.rows.find((r) => r.key === "adjustment")!.marks.map((m) => m.label)).toEqual([
      "Appointment Scheduled (from your USCIS account)",
      "I-765 C09 Standalone Approval (from your USCIS account)",
    ]);
    // With no filing day there's no bar, so the approval day the bar would have ended on shows as a date of its own.
    expect(t.rows.find((r) => r.key === "petition")!.marks.map((m) => m.label)).toEqual(["Approval Notice (from your USCIS account)", "Approved"]);
    expect(t.events.map((e) => e.date)).toEqual(["2026-04-02", "2026-05-01", "2026-06-01", "2026-06-19", "2026-08-01"]);
    // Shown as USCIS wrote them ("USCIS", "I-765"), where a typed step's label is lowered into its sentence.
    expect(t.events.filter((e) => e.fromAccount).map((e) => e.date)).toEqual(["2026-04-02", "2026-06-19", "2026-08-01"]);
    // A notice is a day past, never an appointment ahead, and never moves where the bars run.
    expect(t.events.every((e) => !e.ahead)).toBe(true);
    expect(t.rows.find((r) => r.key === "adjustment")!.bar).toEqual({ start: "2026-06-01", end: TODAY, open: true });
  });
});
