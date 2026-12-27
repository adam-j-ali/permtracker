import { describe, expect, it } from "vitest";

import { myTimeline, timelinePath, visaTimeline } from "../timeline";

const TODAY = "2026-12-13";

const I485 = {
  caseBasis: "employment",
  ebCategory: "EB-2",
  greenCardPath: "adjustment",
  pwdFilingDate: "2024-02-05",
  pwdDeterminationDate: "2024-07-30",
  eta9089FilingDate: "2024-08-20",
  eta9089CertificationDate: "2025-09-12",
  i140FilingDate: "2025-10-01",
  i140ApprovalDate: "2026-01-14",
  i485FilingDate: "2026-06-03",
  i485BiometricsDate: "2026-07-09",
  eadApprovalDate: "2026-10-02",
  i485InterviewDate: "2027-01-21",
};

describe("the timeline as a path", () => {
  it("gives each step its span in days and the wait before it", () => {
    // Act
    const p = timelinePath(myTimeline(I485, TODAY), TODAY);
    const by = Object.fromEntries(p.steps.map((s) => [s.key, s]));
    // Assert: the wage request ran 176 days; PERM was filed 21 days after it was determined.
    expect(by.pwd!.span).toMatchObject({ start: "2024-02-05", end: "2024-07-30", days: 176, open: false, derived: false });
    expect(by.pwd!.gap).toBeNull();
    expect(by.perm!.gap).toBe(21);
    expect(by.perm!.span?.days).toBe(388);
    expect(by.petition!.gap).toBe(19);
    // The open I-485 runs to today, with the interview still ahead among its dates.
    expect(by.adjustment!.span).toMatchObject({ start: "2026-06-03", end: TODAY, open: true, days: 193 });
    expect(by.adjustment!.events.map((e) => [e.label, e.ahead])).toEqual([
      ["Filed", false],
      ["Fingerprints", false],
      ["Work permit approved", false],
      ["Interview", true],
    ]);
    expect(by.card!.span).toBeNull();
  });

  it("reads the wait in line from the dates around it, and counts no second wait after it", () => {
    // The bulletin read the date as current: the wait ended when the I-485 went in.
    const p = timelinePath(myTimeline({ ...I485, visaCurrent: true }, TODAY), TODAY);
    const line = p.steps.find((s) => s.key === "line")!;
    expect(line.span).toMatchObject({ start: "2026-01-14", end: "2026-06-03", days: 140, open: false, derived: true });
    expect(line.events).toEqual([]);
    expect(p.steps.find((s) => s.key === "adjustment")!.gap).toBeNull();
    // Unread, the wait runs on beside the I-485 to today, and still counts no second wait before it.
    const unread = timelinePath(myTimeline(I485, TODAY), TODAY);
    expect(unread.steps.find((s) => s.key === "line")!.span).toMatchObject({ start: "2026-01-14", end: TODAY, open: true, derived: true });
    expect(unread.steps.find((s) => s.key === "adjustment")!.gap).toBeNull();
  });

  it("runs the wait in line to today while the person is in it", () => {
    const t = myTimeline({ caseBasis: "employment", ebCategory: "EB-2", eta9089CertificationDate: "2026-08-19", i140FilingDate: "2026-08-28", i140ApprovalDate: "2026-09-11" }, TODAY);
    const line = timelinePath(t, TODAY).steps.find((s) => s.key === "line")!;
    expect(line.state).toBe("now");
    expect(line.span).toMatchObject({ start: "2026-09-11", end: TODAY, days: 93, open: true, derived: true });
  });

  it("says each event on its own: with its step, a notice as USCIS wrote it, an initialism kept", () => {
    const t = myTimeline(
      {
        ...I485,
        accountNotices: [{ on: "2026-06-19", title: "Appointment Scheduled", form: "I-485" }],
      },
      TODAY,
    );
    const i485 = timelinePath(t, TODAY).steps.find((s) => s.key === "adjustment")!;
    expect(i485.events.map((e) => e.phrase)).toEqual([
      "I-485: filed",
      "Appointment Scheduled (from your USCIS account)",
      "I-485: fingerprints",
      "I-485: work permit approved",
      "I-485: interview",
    ]);
    const consular = myTimeline({ caseBasis: "employment", ebCategory: "EB-2", greenCardPath: "consular", nvcReceivedDate: "2026-02-01" }, TODAY);
    expect(timelinePath(consular, TODAY).steps.find((s) => s.key === "consulate")!.events[0]!.phrase).toBe("Consular processing: NVC case created");
  });

  it("draws the H-1B the same way, the six-year limit kept as a date ahead on its step", () => {
    const t = visaTimeline(
      { lcaFilingDate: "2026-01-02", lcaCertificationDate: "2026-01-09", h1bFilingDate: "2026-03-01", h1bApprovalDate: "2026-05-01", h1bStartDate: "2026-10-01", h1bEndDate: "2029-09-30" },
      TODAY,
      "2032-09-30",
    );
    const p = timelinePath(t, TODAY);
    expect(p.steps.map((s) => s.title)).toEqual(["LCA", "I-129 petition", "In H-1B status"]);
    expect(p.steps[1]!.gap).toBe(51);
    const status = p.steps[2]!;
    expect(status.events.map((e) => [e.phrase, e.ahead])).toEqual([
      ["H-1B status started", false],
      ["H-1B status ends", true],
      ["Six-year limit", true],
    ]);
  });

  it("ticks each January 1 inside the span", () => {
    const p = timelinePath(myTimeline(I485, TODAY), TODAY);
    expect(p.from).toBe("2024-02-01");
    expect(p.years).toEqual(["2025-01-01", "2026-01-01", "2027-01-01"]);
  });

  it("stretches the scale to a later day it must show, and never shrinks it", () => {
    const t = myTimeline(I485, TODAY);
    const p = timelinePath(t, TODAY, { until: "2028-07-15" });
    expect(p.to).toBe("2028-08-31");
    expect(p.years.at(-1)).toBe("2028-01-01");
    expect(timelinePath(t, TODAY, { until: "2025-01-01" }).to).toBe(t.to);
  });
});
